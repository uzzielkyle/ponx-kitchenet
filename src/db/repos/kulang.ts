import { and, eq } from 'drizzle-orm';
import { db, type Tx } from '../client';
import { corrections, order_lines, orders } from '../schema';
import { kulangOpen } from '../../domain/ledger/index.ts';

type DB = typeof db;

/** True if the order's kulang is not settled yet (see kulangOpen). */
export function orderKulangOpen(tx: DB | Tx, orderId: string): boolean {
	const o = tx.select().from(orders).where(eq(orders.id, orderId)).get();
	if (!o) return false;
	const lines = tx.select().from(order_lines).where(eq(order_lines.order_id, orderId)).all().filter((l) => !l.deleted_at);
	const voided = new Set(tx.select().from(corrections).where(and(eq(corrections.kind, 'void'), eq(corrections.target_table, 'order_lines'))).all().map((c) => c.target_id));
	return kulangOpen(lines, o.origin_device_id, voided);
}

/** Blocks delivery and order-linked bayad until the kulang is settled (decided 2026-12-08). */
export function assertKulangSettled(tx: DB | Tx, orderId: string, what: string): void {
	if (orderKulangOpen(tx, orderId)) throw new Error(`Settle the kulang first (Replace, Reduce or Remove) before ${what}.`);
}

/** For screens: does this order still have kulang to settle? */
export const hasOpenKulang = (orderId: string) => orderKulangOpen(db, orderId);
