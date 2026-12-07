import { and, asc, eq, isNull } from 'drizzle-orm';
import { db, type Tx } from '../client';
import { customers } from '../schema';
import { stampNew } from './stamp';
import { normalizeName } from '../../domain/names.ts';

export type Customer = typeof customers.$inferSelect;

/** Live (not merged, not deleted) customers for autocomplete. */
export const customersQuery = () =>
	db.select().from(customers).where(and(isNull(customers.deleted_at), isNull(customers.merged_into_id))).orderBy(asc(customers.name));

/** Exact normalized match (following merges), else a new customer. */
export function findOrCreateCustomer(tx: Tx, name: string): string {
	const n = normalizeName(name);
	if (!n) throw new Error('Customer name is required');
	let c = tx.select().from(customers).where(and(eq(customers.name_normalized, n), isNull(customers.deleted_at))).get();
	for (let hops = 0; c?.merged_into_id && hops < 10; hops++) c = tx.select().from(customers).where(eq(customers.id, c.merged_into_id)).get();
	if (c) return c.id;
	const s = stampNew(tx);
	tx.insert(customers).values({ ...s, name: name.trim().replace(/\s+/g, ' '), name_normalized: n }).run();
	return s.id;
}
