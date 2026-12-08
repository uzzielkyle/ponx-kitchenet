import { desc, eq, isNull } from 'drizzle-orm';
import { db } from '../client';
import { corrections, customers, payments } from '../schema';
import { stampNew, stampUpdate, formatNumber } from './stamp';
import { getSetting, takeCounter } from './settings';
import { findOrCreateCustomer } from './customers';

export type Payment = typeof payments.$inferSelect;
export type Method = Payment['method'];
export const METHODS: { value: Method; label: string }[] = [
	{ value: 'cash', label: 'Cash' }, { value: 'gcash', label: 'GCash' }, { value: 'maya', label: 'Maya' }, { value: 'other', label: 'Other' },
];

export const paymentsQuery = () =>
	db.select({ payment: payments, customer: customers.name }).from(payments)
		.leftJoin(customers, eq(customers.id, payments.customer_id))
		.where(isNull(payments.deleted_at)).orderBy(desc(payments.paid_at));

export const correctionsQuery = () => db.select().from(corrections).where(isNull(corrections.deleted_at));

export interface PaymentInput { customerName: string; amount: number; method: Method; reference: string; paidAt: string; orderId: string | null }

export function recordPayment(input: PaymentInput): string {
	if (!Number.isInteger(input.amount) || input.amount <= 0) throw new Error('Amount must be more than zero');
	return db.transaction((tx) => {
		const s = stampNew(tx);
		tx.insert(payments).values({
			...s, number: formatNumber(getSetting('device_prefix', tx) ?? 'M', takeCounter('next_payment_no', tx)),
			customer_id: findOrCreateCustomer(tx, input.customerName), order_id: input.orderId, amount: input.amount,
			method: input.method, reference: input.reference.trim() || null, paid_at: input.paidAt,
		}).run();
		return s.id;
	});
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
