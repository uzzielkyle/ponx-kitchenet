import { and, eq, inArray, isNull } from 'drizzle-orm';
import { db, type Tx } from '../client';
import { corrections, delivery_events, order_lines, orders, payments } from '../schema';
import { getSetting } from './settings';
import { nowIso, stampNew, stampUpdate } from './stamp';

/**
 * Undo (decided 2026-12-08): this phone's own rows are deleted as if never made (the deletion syncs like any edit).
 * Main may also undo a Field phone's row: Main never changes Field rows, so it writes a void correction instead.
 */
function ownOrVoid(tx: Tx, table: 'orders' | 'payments' | 'delivery_events', origin: string, id: string, del: () => void) {
	if (origin === getSetting('device_id', tx)) return del();
	if (getSetting('role', tx) !== 'main') throw new Error('Only the phone that recorded it can undo it');
	tx.insert(corrections).values({ ...stampNew(tx), target_table: table, target_id: id, kind: 'void', amount: null, into_id: null, effective_at: null, reason: 'Undone on Main' }).run();
}

/** A sale or order with its lines and the same phone's bayad on it. */
export function discardOrder(orderId: string): void {
	db.transaction((tx) => {
		const o = tx.select().from(orders).where(eq(orders.id, orderId)).get();
		if (!o || o.deleted_at) return;
		const pays = tx.select().from(payments).where(and(eq(payments.order_id, orderId), eq(payments.origin_device_id, o.origin_device_id), isNull(payments.deleted_at))).all();
		for (const p of pays) ownOrVoid(tx, 'payments', p.origin_device_id, p.id, () => tx.update(payments).set({ deleted_at: nowIso(), ...stampUpdate(tx) }).where(eq(payments.id, p.id)).run());
		ownOrVoid(tx, 'orders', o.origin_device_id, orderId, () => {
			for (const l of tx.select().from(order_lines).where(and(eq(order_lines.order_id, orderId), eq(order_lines.origin_device_id, o.origin_device_id), isNull(order_lines.deleted_at))).all())
				tx.update(order_lines).set({ deleted_at: nowIso(), ...stampUpdate(tx) }).where(eq(order_lines.id, l.id)).run();
			tx.update(orders).set({ deleted_at: nowIso(), ...stampUpdate(tx) }).where(eq(orders.id, orderId)).run();
		});
	});
}

/** Bayad (all lines of a split). */
export function discardPayments(ids: string[]): void {
	db.transaction((tx) => {
		for (const p of tx.select().from(payments).where(and(inArray(payments.id, ids), isNull(payments.deleted_at))).all())
			ownOrVoid(tx, 'payments', p.origin_device_id, p.id, () => tx.update(payments).set({ deleted_at: nowIso(), ...stampUpdate(tx) }).where(eq(payments.id, p.id)).run());
	});
}

/** A "delivered" mark (the order is open again). */
export function discardDelivery(eventId: string): void {
	db.transaction((tx) => {
		const e = tx.select().from(delivery_events).where(eq(delivery_events.id, eventId)).get();
		if (!e || e.deleted_at) return;
		ownOrVoid(tx, 'delivery_events', e.origin_device_id, eventId, () => tx.update(delivery_events).set({ deleted_at: nowIso(), ...stampUpdate(tx) }).where(eq(delivery_events.id, eventId)).run());
	});
}
