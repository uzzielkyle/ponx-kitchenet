import { asc, desc, eq, isNull } from 'drizzle-orm';
import { db } from '../client';
import { corrections, customers, pay_methods, payments } from '../schema';
import { stampNew, stampUpdate, formatNumber } from './stamp';
import { getSetting, takeCounter } from './settings';
import { findOrCreateCustomer } from './customers';
import { assertKulangSettled } from './kulang';

export type Payment = typeof payments.$inferSelect;
export type Method = string; // pay_methods.code
export type PayMethod = typeof pay_methods.$inferSelect;

/** Mom's payment methods (archived ones too, so old bayad keep their label). Main-owned, synced to Field phones. */
export const payMethodsQuery = () => db.select().from(pay_methods).where(isNull(pay_methods.deleted_at)).orderBy(asc(pay_methods.sort_order));

const LEGACY: Record<string, string> = { cash: 'Cash', gcash: 'GCash', maya: 'Maya', other: 'Other', credit: 'Credit' };
export const methodLabel = (code: string, list: PayMethod[]) => list.find((m) => m.code === code)?.label ?? LEGACY[code] ?? code;

/** Main: Cash and GCash to start with (first run, or phones set up before methods were editable). */
export function ensurePayMethods(): void {
	if (db.select().from(pay_methods).get()) return;
	db.transaction((tx) => [['cash', 'Cash'], ['gcash', 'GCash']].forEach(([code, label], i) =>
		tx.insert(pay_methods).values({ ...stampNew(tx), code: code!, label: label!, sort_order: i }).run()));
}

export function addPayMethod(label: string): void {
	const l = label.trim().replace(/\s+/g, ' ');
	if (!l) throw new Error('Enter a name, e.g. Maya or BDO');
	const all = payMethodsQuery().all();
	const same = all.find((m) => m.label.toLowerCase() === l.toLowerCase());
	db.transaction((tx) => {
		if (same) { tx.update(pay_methods).set({ archived: false, ...stampUpdate(tx) }).where(eq(pay_methods.id, same.id)).run(); return; }
		const s = stampNew(tx);
		tx.insert(pay_methods).values({ ...s, code: s.id, label: l, sort_order: all.length }).run();
	});
}

/** Hidden from pickers; old bayad keep the label. */
export function archivePayMethod(id: string): void {
	db.transaction((tx) => tx.update(pay_methods).set({ archived: true, ...stampUpdate(tx) }).where(eq(pay_methods.id, id)).run());
}

export const paymentsQuery = () =>
	db.select({ payment: payments, customer: customers.name }).from(payments)
		.leftJoin(customers, eq(customers.id, payments.customer_id))
		.where(isNull(payments.deleted_at)).orderBy(desc(payments.paid_at));

export const correctionsQuery = () => db.select().from(corrections).where(isNull(corrections.deleted_at));

export interface PaymentInput { customerName: string; amount: number; method: Method; reference: string; paidAt: string; orderId: string | null }

export function recordPayment(input: PaymentInput): string {
	return recordPayments([input])[0]!;
}

/** Split bayad (decided 2026-12-08): one row per method, all saved or none. Zero-amount lines are skipped. */
export function recordPayments(inputs: PaymentInput[]): string[] {
	const parts = inputs.filter((i) => i.amount !== 0);
	if (!parts.length) throw new Error('Enter the amount paid');
	for (const i of parts) {
		if (!Number.isInteger(i.amount) || i.amount <= 0) throw new Error('Amount must be more than zero');
		if (i.method === 'credit' && !i.orderId) throw new Error('Choose which order the credit pays');
	}
	return db.transaction((tx) => parts.map((input) => {
		if (input.orderId) assertKulangSettled(tx, input.orderId, 'recording a bayad on this order');
		const s = stampNew(tx);
		tx.insert(payments).values({
			...s, number: formatNumber(getSetting('device_prefix', tx) ?? 'M', takeCounter('next_payment_no', tx)),
			customer_id: findOrCreateCustomer(tx, input.customerName), order_id: input.orderId, amount: input.amount,
			method: input.method, reference: input.reference.trim() || null, paid_at: input.paidAt,
		}).run();
		return s.id;
	}));
}

/** Corrections are new rows (instructions §4): the original stays for the audit trail. */
export function addCorrection(c: { target_table: string; target_id: string; kind: 'void' | 'adjust' | 'merge' | 'opening'; amount?: number | null; into_id?: string | null; effective_at?: string | null; reason?: string | null }): string {
	return db.transaction((tx) => {
		const s = stampNew(tx);
		tx.insert(corrections).values({ ...s, amount: null, into_id: null, effective_at: null, reason: null, ...c }).run();
		return s.id;
	});
}

export function undoCorrection(id: string): void {
	db.transaction((tx) => tx.update(corrections).set({ deleted_at: new Date().toISOString(), ...stampUpdate(tx) }).where(eq(corrections.id, id)).run());
}

export const voidPayment = (paymentId: string, reason: string) => addCorrection({ target_table: 'payments', target_id: paymentId, kind: 'void', reason });
export const adjustBalance = (customerId: string, amount: number, reason: string) => {
	if (!Number.isInteger(amount) || amount === 0) throw new Error('Enter an amount');
	if (!reason.trim()) throw new Error('Say why (e.g. discount, rounding)');
	return addCorrection({ target_table: 'customers', target_id: customerId, kind: 'adjust', amount, reason: reason.trim() });
};

/** Merge duplicate names. Own rows get merged_into_id; other devices' rows get a merge correction. */
export function mergeCustomers(fromId: string, intoId: string): void {
	if (fromId === intoId) return;
	db.transaction((tx) => {
		const from = tx.select().from(customers).where(eq(customers.id, fromId)).get();
		if (!from) throw new Error('Customer not found');
		const me = getSetting('device_id', tx);
		if (from.origin_device_id === me) {
			tx.update(customers).set({ merged_into_id: intoId, ...stampUpdate(tx) }).where(eq(customers.id, fromId)).run();
		} else {
			tx.insert(corrections).values({ ...stampNew(tx), target_table: 'customers', target_id: fromId, kind: 'merge', amount: null, into_id: intoId, reason: 'Merged duplicate name' }).run();
		}
	});
}

/**
 * Edit a bayad (decided 2026-12-08): amount, method, customer. Its own phone changes it in place; Main fixing a Field
 * phone's bayad voids it (correction) and records its own corrected bayad for the same order and time.
 */
export function editPayment(id: string, v: { amount: number; method: Method; customerName: string }): void {
	if (!Number.isInteger(v.amount) || v.amount <= 0) throw new Error('Amount must be more than zero');
	if (!v.customerName.trim()) throw new Error('Enter the customer name');
	db.transaction((tx) => {
		const p = tx.select().from(payments).where(eq(payments.id, id)).get();
		if (!p || p.deleted_at) throw new Error('This bayad is gone');
		if (v.method === 'credit' && !p.order_id) throw new Error('Credit can only pay an order');
		const customerId = findOrCreateCustomer(tx, v.customerName);
		if (p.origin_device_id === getSetting('device_id', tx)) {
			tx.update(payments).set({ amount: v.amount, method: v.method, customer_id: customerId, ...stampUpdate(tx) }).where(eq(payments.id, id)).run();
			return;
		}
		if (getSetting('role', tx) !== 'main') throw new Error('Only the phone that saved this bayad can edit it');
		tx.insert(corrections).values({ ...stampNew(tx), target_table: 'payments', target_id: id, kind: 'void', amount: null, into_id: null, effective_at: null, reason: 'Edited on Main' }).run();
		tx.insert(payments).values({
			...stampNew(tx), number: formatNumber(getSetting('device_prefix', tx) ?? 'M', takeCounter('next_payment_no', tx)), customer_id: customerId,
			order_id: p.order_id, amount: v.amount, method: v.method, reference: p.reference, paid_at: p.paid_at,
		}).run();
	});
}
