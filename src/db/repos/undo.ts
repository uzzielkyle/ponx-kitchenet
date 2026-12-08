import { and, eq, inArray, isNull } from 'drizzle-orm';
import { db } from '../client';
import { delivery_events, order_lines, orders, payments } from '../schema';
import { getSetting } from './settings';
import { nowIso, stampUpdate } from './stamp';

/**
 * Undo for accidental taps (decided 2026-12-08): this phone's own order, its lines and this phone's bayad on it are deleted
 * as if never made. The deletion syncs like any edit. Another phone's rows are never touched (they use corrections).
 */
export function discardOrder(orderId: string): void {
	db.transaction((tx) => {
		const me = getSetting('device_id', tx);
		const o = tx.select().from(orders).where(eq(orders.id, orderId)).get();
		if (!o || o.deleted_at) return;
		if (o.origin_device_id !== me) throw new Error('Only the phone that made this order can undo it');
		const gone = () => ({ deleted_at: nowIso(), ...stampUpdate(tx) });
		for (const l of tx.select().from(order_lines).where(and(eq(order_lines.order_id, orderId), isNull(order_lines.deleted_at))).all())
			if (l.origin_device_id === me) tx.update(order_lines).set(gone()).where(eq(order_lines.id, l.id)).run();
		for (const p of tx.select().from(payments).where(and(eq(payments.order_id, orderId), isNull(payments.deleted_at))).all())
			if (p.origin_device_id === me) tx.update(payments).set(gone()).where(eq(payments.id, p.id)).run();
		tx.update(orders).set(gone()).where(eq(orders.id, orderId)).run();
	});
}

/** Undo a bayad this phone just saved (all lines of a split). */
export function discardPayments(ids: string[]): void {
	db.transaction((tx) => {
		const me = getSetting('device_id', tx);
		for (const p of tx.select().from(payments).where(and(inArray(payments.id, ids), isNull(payments.deleted_at))).all()) {
			if (p.origin_device_id !== me) throw new Error('Only the phone that saved this bayad can undo it');
			tx.update(payments).set({ deleted_at: nowIso(), ...stampUpdate(tx) }).where(eq(payments.id, p.id)).run();
		}
	});
}

/** Field: take back this phone's own "delivered" mark (the order is open again). */
export function discardDelivery(eventId: string): void {
	db.transaction((tx) => {
		const e = tx.select().from(delivery_events).where(eq(delivery_events.id, eventId)).get();
		if (!e || e.deleted_at) return;
		if (e.origin_device_id !== getSetting('device_id', tx)) throw new Error('Only the phone that marked it can undo it');
		tx.update(delivery_events).set({ deleted_at: nowIso(), ...stampUpdate(tx) }).where(eq(delivery_events.id, eventId)).run();
	});
}
