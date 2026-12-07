import { and, eq, inArray, isNull } from 'drizzle-orm';
import { db } from '../client';
import { allocations, corrections, customers, delivery_events, dishes, menu_items, order_lines, orders, payments, shift_closes } from '../schema';
import { mergeCustomers, METHODS, type Method } from './payments';
import { stampNew, nowIso } from './stamp';

export interface ShiftSummary {
	items: { menuItemId: string; name: string; allocated: number; sold: number; unsold: number }[];
	salesValue: number;
	byMethod: Record<Method, number>;
	collected: number;
	deliveries: number;
	orderIds: string[];
	paymentIds: string[];
}

/** What one Field phone did for one menu, from rows Main has received. `pendingOnly` skips already-accepted rows. */
export function shiftSummary(fieldId: string, menuId: string, pendingOnly = true): ShiftSummary {
	const items = db.select({ id: menu_items.id, name: dishes.name, qty: allocations.qty }).from(menu_items)
		.innerJoin(dishes, eq(dishes.id, menu_items.dish_id))
		.leftJoin(allocations, and(eq(allocations.menu_item_id, menu_items.id), eq(allocations.field_id, fieldId), isNull(allocations.deleted_at)))
		.where(and(eq(menu_items.menu_id, menuId), isNull(menu_items.deleted_at))).all();
	const walkins = db.select().from(orders).where(and(eq(orders.origin_device_id, fieldId), eq(orders.menu_id, menuId), eq(orders.source, 'walkin'), isNull(orders.deleted_at))).all()
		.filter((o) => o.status !== 'cancelled' && (!pendingOnly || !o.audited_at));
	const lines = walkins.length ? db.select().from(order_lines).where(and(inArray(order_lines.order_id, walkins.map((o) => o.id)), isNull(order_lines.deleted_at))).all() : [];
	const pays = db.select().from(payments).where(and(eq(payments.origin_device_id, fieldId), isNull(payments.deleted_at))).all().filter((p) => !pendingOnly || !p.audited_at);
	const soldBy = new Map<string, number>();
	for (const l of lines) soldBy.set(l.menu_item_id, (soldBy.get(l.menu_item_id) ?? 0) + (l.filled_qty ?? l.qty));
	const byMethod = Object.fromEntries(METHODS.map((m) => [m.value, 0])) as Record<Method, number>;
	for (const p of pays) byMethod[p.method] += p.amount;
	return {
		items: items.map((i) => ({ menuItemId: i.id, name: i.name, allocated: i.qty ?? 0, sold: soldBy.get(i.id) ?? 0, unsold: Math.max(0, (i.qty ?? 0) - (soldBy.get(i.id) ?? 0)) })),
		salesValue: lines.reduce((t, l) => t + (l.filled_qty ?? l.qty) * l.unit_price, 0),
		byMethod,
		collected: pays.reduce((t, p) => t + p.amount, 0),
		deliveries: db.select().from(delivery_events).where(eq(delivery_events.field_id, fieldId)).all().length,
		orderIds: walkins.map((o) => o.id),
		paymentIds: pays.map((p) => p.id),
	};
}

/** Customer names a Field phone created that Main has not yet merged or adopted. */
export function newNamesFrom(fieldId: string) {
	const merged = new Set(db.select({ id: corrections.target_id }).from(corrections).where(and(eq(corrections.kind, 'merge'), isNull(corrections.deleted_at))).all().map((c) => c.id));
	return db.select().from(customers).where(and(eq(customers.origin_device_id, fieldId), isNull(customers.deleted_at))).all().filter((c) => !merged.has(c.id) && c.name !== 'Walk-in');
}

/** Main takes over a Field-made name: a Main-owned customer plus a merge correction pointing to it. */
export function adoptCustomer(fieldCustomerId: string): void {
	const c = db.select().from(customers).where(eq(customers.id, fieldCustomerId)).get();
	if (!c) throw new Error('Customer not found');
	const id = db.transaction((tx) => {
		const s = stampNew(tx);
		tx.insert(customers).values({ ...s, name: c.name, name_normalized: c.name_normalized }).run();
		return s.id;
	});
	mergeCustomers(fieldCustomerId, id);
}

export const mergeInto = mergeCustomers;

/** Accept: marks the rows audited (Main-local) and writes the shift close (synced, Main-owned). */
export function acceptShift(fieldId: string, menuId: string): void {
	const s = shiftSummary(fieldId, menuId);
	const at = nowIso();
	db.transaction((tx) => {
		if (s.orderIds.length) tx.update(orders).set({ audited_at: at }).where(inArray(orders.id, s.orderIds)).run();
		if (s.paymentIds.length) tx.update(payments).set({ audited_at: at }).where(inArray(payments.id, s.paymentIds)).run();
		tx.insert(shift_closes).values({ ...stampNew(tx), field_id: fieldId, menu_id: menuId, summary_json: JSON.stringify(s), accepted_at: at }).run();
	});
}

export const shiftClosesQuery = () => db.select().from(shift_closes).where(isNull(shift_closes.deleted_at));
