import { and, desc, eq, gte, isNull, ne, notInArray } from 'drizzle-orm';
import { db } from '../client';
import { categories, corrections, customers, delivery_events, dishes, menu_items, menus, order_lines, orders, payments } from '../schema';
import { stampNew, formatNumber } from './stamp';
import { getSetting, takeCounter } from './settings';
import { findOrCreateCustomer } from './customers';
import { assertKulangSettled } from './kulang';
import type { Method } from './payments';
import { addDays, todayManila } from '../../domain/dates.ts';
import { orderDeltas } from '../../domain/ledger/index.ts';

/** Field: menus it holds, newest first (only current ones are synced here). */
export const fieldMenusQuery = () =>
	db.select().from(menus).where(and(isNull(menus.deleted_at), gte(menus.delivery_date, addDays(todayManila(), -1)))).orderBy(desc(menus.delivery_date));

/** Items of a menu. */
export const fieldItemsQuery = (menuId: string) =>
	db.select({ id: menu_items.id, price: menu_items.price, name: dishes.name, is_best_seller: dishes.is_best_seller, category: categories.name })
		.from(menu_items)
		.innerJoin(dishes, eq(dishes.id, menu_items.dish_id))
		.leftJoin(categories, eq(categories.id, dishes.category_id))
		.where(and(eq(menu_items.menu_id, menuId), isNull(menu_items.deleted_at)))
		.orderBy(categories.sort_order, menu_items.sort_order);

/** This phone's own walk-in lines (sold servings). */
export const soldLinesQuery = (fieldId: string) =>
	db.select({ line: order_lines, order: orders, customer: customers.name }).from(order_lines)
		.innerJoin(orders, eq(orders.id, order_lines.order_id))
		.leftJoin(customers, eq(customers.id, orders.customer_id))
		.where(and(eq(orders.origin_device_id, fieldId), eq(orders.source, 'walkin'), ne(orders.status, 'cancelled'), isNull(order_lines.deleted_at)));

export const myPaymentsQuery = (fieldId: string) =>
	db.select({ payment: payments, customer: customers.name }).from(payments).leftJoin(customers, eq(customers.id, payments.customer_id))
		.where(and(eq(payments.origin_device_id, fieldId), isNull(payments.deleted_at))).orderBy(desc(payments.paid_at));

/** Main online orders on this phone (read-only copies; every Field phone gets all) with lines and customer. */
export const deliveriesQuery = (mainId: string) =>
	db.select({ order: orders, line: order_lines, customer: customers.name, address: customers.address, phone: customers.phone, item: dishes.name }).from(orders)
		.leftJoin(order_lines, and(eq(order_lines.order_id, orders.id), isNull(order_lines.deleted_at)))
		.leftJoin(menu_items, eq(menu_items.id, order_lines.menu_item_id))
		.leftJoin(dishes, eq(dishes.id, menu_items.dish_id))
		.leftJoin(customers, eq(customers.id, orders.customer_id))
		.where(and(eq(orders.origin_device_id, mainId), eq(orders.source, 'online'), ne(orders.status, 'cancelled'), isNull(orders.deleted_at)))
		.orderBy(orders.received_at);

/** Delivery marks, minus the ones Main rejected in Audit (void correction). */
export const deliveryEventsQuery = () => db.select().from(delivery_events).where(and(isNull(delivery_events.deleted_at), notInArray(delivery_events.id,
	db.select({ id: corrections.target_id }).from(corrections).where(and(eq(corrections.kind, 'void'), eq(corrections.target_table, 'delivery_events'), isNull(corrections.deleted_at))))));

export type PayMode = 'paid' | 'partial' | 'utang';
export interface SaleInput {
	menuId: string;
	cart: { menuItemId: string; qty: number; price: number }[];
	name: string;
	mode: PayMode;
	method: Method;
	paid: number; // centavos, for partial
	reference: string;
}

/** Walk-in sale: order + lines (+ payment), one transaction. No serving limit: Main compares with what it gave at audit. */
export function recordSale(s: SaleInput): { orderId: string; number: string } {
	const lines = s.cart.filter((c) => c.qty > 0);
	if (!lines.length) throw new Error('Cart is empty');
	const total = lines.reduce((t, l) => t + l.qty * l.price, 0);
	const name = s.name.trim();
	if (s.mode !== 'paid' && !name) throw new Error('Enter the customer name for partial or utang');
	const paid = s.mode === 'paid' ? total : s.mode === 'partial' ? s.paid : 0;
	if (s.mode === 'partial' && (!Number.isInteger(paid) || paid <= 0 || paid >= total)) throw new Error('Partial amount must be more than 0 and less than the total');
	return db.transaction((tx) => {
		const prefix = getSetting('device_prefix', tx) ?? 'F';
		const fieldId = getSetting('device_id', tx) ?? '';
		const customerId = findOrCreateCustomer(tx, name || 'Walk-in');
		const o = stampNew(tx);
		const number = formatNumber(prefix, takeCounter('next_order_no', tx));
		const now = new Date().toISOString();
		tx.insert(orders).values({ ...o, number, menu_id: s.menuId, customer_id: customerId, source: 'walkin', received_at: now, note: null, assigned_field_id: fieldId, status: 'delivered' }).run();
		for (const l of lines) tx.insert(order_lines).values({ ...stampNew(tx), order_id: o.id, menu_item_id: l.menuItemId, qty: l.qty, unit_price: l.price, filled_qty: l.qty }).run();
		if (paid > 0) {
			tx.insert(payments).values({
				...stampNew(tx), number: formatNumber(prefix, takeCounter('next_payment_no', tx)), customer_id: customerId, order_id: o.id,
				amount: paid, method: s.method, reference: s.reference.trim() || null, paid_at: now,
			}).run();
		}
		return { orderId: o.id, number };
	});
}

export function markDelivered(orderId: string): void {
	db.transaction((tx) => {
		if (tx.select().from(delivery_events).where(eq(delivery_events.order_id, orderId)).get()) return;
		assertKulangSettled(tx, orderId, 'marking it delivered (use Change order)');
		tx.insert(delivery_events).values({ ...stampNew(tx), order_id: orderId, field_id: getSetting('device_id', tx) ?? '', kind: 'delivered', at: new Date().toISOString() }).run();
	});
}

export function collect(customerId: string, orderId: string | null, amount: number, method: Method, reference: string): string {
	return collectMany(customerId, orderId, [{ method, amount }], reference)[0]!;
}

/** Split collect: one bayad per method, all saved or none (decided 2026-12-08). Zero lines are skipped. */
export function collectMany(customerId: string, orderId: string | null, lines: { method: Method; amount: number }[], reference: string): string[] {
	const parts = lines.filter((l) => l.amount !== 0);
	if (!parts.length) throw new Error('Enter the amount collected');
	for (const l of parts) {
		if (!Number.isInteger(l.amount) || l.amount <= 0) throw new Error('Enter the amount collected');
		if (l.method === 'credit' && !orderId) throw new Error('Credit pays a specific order');
	}
	return db.transaction((tx) => {
		if (orderId) assertKulangSettled(tx, orderId, 'collecting on this order (use Change order)');
		const at = new Date().toISOString();
		return parts.map((l) => {
			const s = stampNew(tx);
			tx.insert(payments).values({
				...s, number: formatNumber(getSetting('device_prefix', tx) ?? 'F', takeCounter('next_payment_no', tx)), customer_id: customerId,
				order_id: orderId, amount: l.amount, method: l.method, reference: l.method === 'cash' || l.method === 'credit' ? null : reference.trim() || null, paid_at: at,
			}).run();
			return s.id;
		});
	});
}

/**
 * Field changes one of Main's pre-orders (replace / remove / add, also after delivery): `served` is the new count per menu item.
 * Writes this phone's own +/− lines (Main's rows stay untouched); they count at once and Main can reject them in Audit.
 */
export function changeOrder(orderId: string, served: Record<string, number>): void {
	if (Object.values(served).some((q) => !Number.isInteger(q) || q < 0)) throw new Error('Counts must be whole numbers');
	db.transaction((tx) => {
		const lines = tx.select().from(order_lines).where(and(eq(order_lines.order_id, orderId), isNull(order_lines.deleted_at))).all()
			.map((l) => ({ menuItemId: l.menu_item_id, served: l.filled_qty ?? l.qty, unitPrice: l.unit_price }));
		for (const d of orderDeltas(lines, served, (id) => tx.select().from(menu_items).where(eq(menu_items.id, id)).get()?.price)) {
			tx.insert(order_lines).values({ ...stampNew(tx), order_id: orderId, menu_item_id: d.menuItemId, qty: d.qty, unit_price: d.unitPrice, filled_qty: d.qty }).run();
		}
	});
}

/** One customer's orders this phone knows (Main's pre-orders it received, its own walk-ins), with lines. */
export const customerOrderRowsQuery = (customerId: string) =>
	db.select({ order: orders, line: order_lines }).from(orders)
		.leftJoin(order_lines, and(eq(order_lines.order_id, orders.id), isNull(order_lines.deleted_at)))
		.where(and(eq(orders.customer_id, customerId), isNull(orders.deleted_at)))
		.orderBy(desc(orders.received_at));

/** Every order + line on this phone (a Field phone holds only a few days), for balances. */
export const allOrderRowsQuery = () =>
	db.select({ order: orders, line: order_lines }).from(orders)
		.leftJoin(order_lines, and(eq(order_lines.order_id, orders.id), isNull(order_lines.deleted_at)))
		.where(isNull(orders.deleted_at));
