import { and, asc, desc, eq, isNull, notInArray } from 'drizzle-orm';
import { db, type Tx } from '../client';
import { corrections, customers } from '../schema';
import { stampNew, stampUpdate } from './stamp';
import { getSetting } from './settings';
import { normalizeName } from '../../domain/names.ts';
import { addCorrection } from './payments';

export type Customer = typeof customers.$inferSelect;

/** Live (not merged, not deleted) customers for autocomplete. */
export const customersQuery = () =>
	db.select().from(customers).where(and(isNull(customers.deleted_at), isNull(customers.merged_into_id), notInArray(customers.id, mergedAway()))).orderBy(asc(customers.name));

/** Field-made names Main merged by correction (it cannot edit their rows). */
const mergedAway = () => db.select({ id: corrections.target_id }).from(corrections).where(and(eq(corrections.kind, 'merge'), isNull(corrections.deleted_at)));

function mergeTarget(tx: Tx, c: Customer): string | null {
	if (c.merged_into_id) return c.merged_into_id;
	return tx.select().from(corrections).where(and(eq(corrections.target_id, c.id), eq(corrections.kind, 'merge'), isNull(corrections.deleted_at))).get()?.into_id ?? null;
}

/** Exact normalized match (following merges), else a new customer. */
export function findOrCreateCustomer(tx: Tx, name: string): string {
	const n = normalizeName(name);
	if (!n) throw new Error('Customer name is required');
	let c = tx.select().from(customers).where(and(eq(customers.name_normalized, n), isNull(customers.deleted_at))).get();
	for (let hops = 0, to = c && mergeTarget(tx, c); to && hops < 10; hops++, to = c && mergeTarget(tx, c)) c = tx.select().from(customers).where(eq(customers.id, to)).get();
	if (c) return c.id;
	const s = stampNew(tx);
	tx.insert(customers).values({ ...s, name: name.trim().replace(/\s+/g, ' '), name_normalized: n }).run();
	return s.id;
}

/** Optional address and phone. Only the device that created the customer may edit it. */
export function setCustomerContact(id: string, address: string, phone: string): void {
	db.transaction((tx) => {
		const c = tx.select().from(customers).where(eq(customers.id, id)).get();
		if (!c) throw new Error('Customer not found');
		if (c.origin_device_id !== getSetting('device_id', tx)) throw new Error('This name came from a Field phone. Accept or merge it in Audit first.');
		tx.update(customers).set({ address: address.trim() || null, phone: phone.trim() || null, ...stampUpdate(tx) }).where(eq(customers.id, id)).run();
	});
}

/** New customer from the Customers page. Refuses a name that already exists (case/spacing-insensitive). */
export function addCustomer(name: string, address: string, phone: string): string {
	return db.transaction((tx) => {
		const n = normalizeName(name);
		if (!n) throw new Error('Customer name is required');
		if (tx.select().from(customers).where(and(eq(customers.name_normalized, n), isNull(customers.deleted_at))).get()) throw new Error(`${name.trim()} is already a customer`);
		const s = stampNew(tx);
		tx.insert(customers).values({ ...s, name: name.trim().replace(/\s+/g, ' '), name_normalized: n, address: address.trim() || null, phone: phone.trim() || null }).run();
		return s.id;
	});
}

/** The customer's live opening balance (utang +, credit −), if any. */
export function openingOf(customerId: string) {
	return db.select().from(corrections)
		.where(and(eq(corrections.target_id, customerId), eq(corrections.kind, 'opening'), isNull(corrections.deleted_at), notInArray(corrections.id, voidedCorrections())))
		.orderBy(desc(corrections.seq)).get() ?? null;
}
const voidedCorrections = () => db.select({ id: corrections.target_id }).from(corrections).where(and(eq(corrections.kind, 'void'), eq(corrections.target_table, 'corrections'), isNull(corrections.deleted_at)));

/** Sets (or replaces, or with 0 clears) the opening balance. The old one is voided, never edited (instructions §4). */
export function setOpeningBalance(customerId: string, amount: number, asOf: string, note: string): void {
	if (!Number.isInteger(amount)) throw new Error('Enter an amount');
	const old = openingOf(customerId);
	if (old && old.amount === amount && old.effective_at === asOf && (old.reason ?? '') === note.trim()) return;
	if (old) addCorrection({ target_table: 'corrections', target_id: old.id, kind: 'void', reason: 'Opening balance changed' });
	if (amount !== 0) addCorrection({ target_table: 'customers', target_id: customerId, kind: 'opening', amount, effective_at: asOf, reason: note.trim() || null });
}
