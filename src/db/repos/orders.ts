import { and, asc, eq, inArray, isNull, ne } from 'drizzle-orm';
import { db, type Tx } from '../client';
import { customers, dishes, menu_items, menus, order_lines, orders } from '../schema';
import { stampNew, stampUpdate, formatNumber } from './stamp';
import { getSetting, takeCounter } from './settings';
import { findOrCreateCustomer } from './customers';
import { assertActive, assertOpen } from './menus';
import { assertKulangSettled } from './kulang';
import { allocate, type CapItem, type CapLine } from '../../domain/capacity/index.ts';

export type Order = typeof orders.$inferSelect;
export type OrderLine = typeof order_lines.$inferSelect;

export interface OrderInput {
	menuId: string;
	customerName: string;
	receivedAt: string;
	note: string;
	assignedFieldId: string | null;
	lines: { menuItemId: string; qty: number }[];
}

/** Online orders of a menu with their lines and customer, for lists and the kulang queue. */
export const orderRowsQuery = (menuId: string) =>
	db.select({ order: orders, line: order_lines, customer: customers.name })
		.from(orders)
		.leftJoin(order_lines, and(eq(order_lines.order_id, orders.id), isNull(order_lines.deleted_at)))
		.leftJoin(customers, eq(customers.id, orders.customer_id))
		.where(and(eq(orders.menu_id, menuId), isNull(orders.deleted_at)))
		.orderBy(asc(orders.received_at), asc(orders.id));

export type OrderRow = Awaited<ReturnType<ReturnType<typeof orderRowsQuery>['all']>>[number];
export interface OrderView { order: Order; customer: string; lines: OrderLine[] }

export function groupOrders(rows: OrderRow[]): OrderView[] {
	const map = new Map<string, OrderView>();
	for (const r of rows) {
		let v = map.get(r.order.id);
		if (!v) map.set(r.order.id, (v = { order: r.order, customer: r.customer ?? 'Walk-in', lines: [] }));
		if (r.line) v.lines.push(r.line);
	}
	return [...map.values()];
}

function validate(input: OrderInput) {
	if (!input.customerName.trim()) throw new Error('Enter the customer name');
	if (!input.lines.some((l) => l.qty > 0)) throw new Error('Add at least one item');
	if (input.lines.some((l) => !Number.isInteger(l.qty) || l.qty < 0)) throw new Error('Quantities must be whole numbers');
}

/** `anyMenu`: demo data only (it seeds yesterday's orders); the app takes new orders on the active menu only. */
export function createOrder(input: OrderInput, anyMenu = false): string {
	validate(input);
	const id = db.transaction((tx) => {
		assertOpen(tx, input.menuId);
		if (!anyMenu) assertActive(tx, input.menuId);
		const prefix = getSetting('device_prefix', tx) ?? 'M';
		const s = stampNew(tx);
		tx.insert(orders).values({
			...s, number: formatNumber(prefix, takeCounter('next_order_no', tx)), menu_id: input.menuId,
			customer_id: findOrCreateCustomer(tx, input.customerName), source: 'online', received_at: input.receivedAt,
			note: input.note.trim() || null, assigned_field_id: input.assignedFieldId, status: 'open',
		}).run();
		writeLines(tx, s.id, input.lines);
		return s.id;
	});
	runAllocation(input.menuId);
	return id;
}

export function updateOrder(id: string, input: OrderInput): void {
	validate(input);
	db.transaction((tx) => {
		assertOpen(tx, input.menuId);
		tx.update(orders).set({
			customer_id: findOrCreateCustomer(tx, input.customerName), received_at: input.receivedAt,
			note: input.note.trim() || null, assigned_field_id: input.assignedFieldId, ...stampUpdate(tx),
		}).where(eq(orders.id, id)).run();
		writeLines(tx, id, input.lines);
	});
	runAllocation(input.menuId);
}

/** Upserts one line per menu item; qty 0 soft-deletes. Unit price is fixed when the line is first added. */
function writeLines(tx: Tx, orderId: string, lines: OrderInput['lines']) {
	// Only Main's own lines: a Field phone's +/− change lines on this order stay as they are.
	const existing = tx.select().from(order_lines).where(and(eq(order_lines.order_id, orderId), eq(order_lines.origin_device_id, getSetting('device_id', tx) ?? ''), isNull(order_lines.deleted_at))).all();
	for (const l of lines) {
		const cur = existing.find((e) => e.menu_item_id === l.menuItemId && !e.resolution);
		if (cur) {
			if (l.qty === 0) tx.update(order_lines).set({ deleted_at: new Date().toISOString(), ...stampUpdate(tx) }).where(eq(order_lines.id, cur.id)).run();
			else if (l.qty !== cur.qty) tx.update(order_lines).set({ qty: l.qty, ...stampUpdate(tx) }).where(eq(order_lines.id, cur.id)).run();
			continue;
		}
		if (l.qty === 0 || existing.some((e) => e.menu_item_id === l.menuItemId)) continue;
		const item = tx.select().from(menu_items).where(eq(menu_items.id, l.menuItemId)).get();
		if (!item) throw new Error('Menu item not found');
		tx.insert(order_lines).values({ ...stampNew(tx), order_id: orderId, menu_item_id: l.menuItemId, qty: l.qty, unit_price: item.price }).run();
	}
}

export function setOrderStatus(id: string, status: Order['status']): void {
	const o = db.transaction((tx) => {
		if (status === 'delivered') assertKulangSettled(tx, id, 'marking it delivered');
		tx.update(orders).set({ status, ...stampUpdate(tx) }).where(eq(orders.id, id)).run();
		return tx.select().from(orders).where(eq(orders.id, id)).get();
	});
	if (o) runAllocation(o.menu_id);
}

/** Mom's own line on her order (not a Field phone's +/− change line). Prepared count and kulang use only these. */
export const isOwnLine = (r: { line: OrderLine | null; order: Order }) => !!r.line && r.line.origin_device_id === r.order.origin_device_id;

/** Recomputes filled_qty for every online line of a menu (FCFS, keeping resolutions). Writes only changes. */
export function runAllocation(menuId: string): void {
	db.transaction((tx) => {
		const items = tx.select().from(menu_items).where(and(eq(menu_items.menu_id, menuId), isNull(menu_items.deleted_at))).all();
		const capItems: CapItem[] = items.map((i) => ({ id: i.id, capacity: i.capacity, allocated: 0 /* no servings held back for Field phones */ }));
		const rows = tx.select({ line: order_lines, order: orders }).from(order_lines)
			.innerJoin(orders, eq(orders.id, order_lines.order_id))
			.where(and(eq(orders.menu_id, menuId), eq(orders.source, 'online'), ne(orders.status, 'cancelled'), isNull(orders.deleted_at), isNull(order_lines.deleted_at)))
			.all().filter(isOwnLine);
		const byId = new Map(rows.map((r) => [r.line.id, r.line]));
		const replacements = new Set(rows.map((r) => r.line.replaced_by_line_id).filter((x): x is string => !!x));
		const capLines: CapLine[] = rows.map(({ line, order }) => ({
			id: line.id, orderId: order.id, receivedAt: order.received_at, menuItemId: line.menu_item_id, qty: line.qty, resolution: line.resolution,
			replacedQty: line.replaced_by_line_id ? byId.get(line.replaced_by_line_id)?.qty ?? 0 : undefined,
			isReplacement: replacements.has(line.id),
		}));
		const filled = allocate(capItems, capLines);
		for (const l of rows.map((r) => r.line)) {
			const f = filled.get(l.id) ?? null;
			if (f !== l.filled_qty) tx.update(order_lines).set({ filled_qty: f, ...stampUpdate(tx) }).where(eq(order_lines.id, l.id)).run();
		}
		// Cancelled orders charge nothing.
		const cancelled = tx.select({ line: order_lines, order: orders }).from(order_lines).innerJoin(orders, eq(orders.id, order_lines.order_id))
			.where(and(eq(orders.menu_id, menuId), eq(orders.source, 'online'), eq(orders.status, 'cancelled'))).all().filter(isOwnLine);
		for (const { line } of cancelled) if (line.filled_qty !== 0) tx.update(order_lines).set({ filled_qty: 0, ...stampUpdate(tx) }).where(eq(order_lines.id, line.id)).run();
	});
}

export type KulangAction = { kind: 'removed' | 'reduced' } | { kind: 'replaced'; altMenuItemId: string };

/** Records her decision on a short line, then re-runs FCFS. */
export function resolveLine(lineId: string, action: KulangAction): void {
	const menuId = db.transaction((tx) => {
		const line = tx.select().from(order_lines).where(eq(order_lines.id, lineId)).get();
		const order = line && tx.select().from(orders).where(eq(orders.id, line.order_id)).get();
		if (!line || !order) throw new Error('Order line not found');
		if (action.kind === 'replaced') {
			const alt = tx.select().from(menu_items).where(eq(menu_items.id, action.altMenuItemId)).get();
			if (!alt) throw new Error('Replacement not found');
			const short = line.qty - (line.filled_qty ?? 0);
			if (short <= 0) throw new Error('Nothing to replace');
			const r = stampNew(tx);
			tx.insert(order_lines).values({ ...r, order_id: line.order_id, menu_item_id: alt.id, qty: short, unit_price: alt.price }).run();
			tx.update(order_lines).set({ resolution: 'replaced', replaced_by_line_id: r.id, ...stampUpdate(tx) }).where(eq(order_lines.id, lineId)).run();
		} else {
			tx.update(order_lines).set({ resolution: action.kind, ...stampUpdate(tx) }).where(eq(order_lines.id, lineId)).run();
		}
		return order.menu_id;
	});
	runAllocation(menuId);
}

/** Undo a decision: clears the resolution and drops any replacement line. */
export function clearResolution(lineId: string): void {
	const menuId = db.transaction((tx) => {
		const line = tx.select().from(order_lines).where(eq(order_lines.id, lineId)).get();
		if (!line) return null;
		if (line.replaced_by_line_id) tx.update(order_lines).set({ deleted_at: new Date().toISOString(), ...stampUpdate(tx) }).where(eq(order_lines.id, line.replaced_by_line_id)).run();
		tx.update(order_lines).set({ resolution: null, replaced_by_line_id: null, ...stampUpdate(tx) }).where(eq(order_lines.id, lineId)).run();
		return tx.select().from(orders).where(eq(orders.id, line.order_id)).get()?.menu_id ?? null;
	});
	if (menuId) runAllocation(menuId);
}

/** Lines of one order with dish names, for slips. */
export function orderLinesWithNames(orderId: string) {
	return db.select({ line: order_lines, name: dishes.name }).from(order_lines)
		.innerJoin(menu_items, eq(menu_items.id, order_lines.menu_item_id))
		.innerJoin(dishes, eq(dishes.id, menu_items.dish_id))
		.where(and(eq(order_lines.order_id, orderId), isNull(order_lines.deleted_at))).all();
}

/** Order lines with dish names and menu dates, for picking which order a bayad pays. */
export const orderItemsQuery = (orderIds: string[]) =>
	db.select({ orderId: orders.id, date: menus.delivery_date, name: dishes.name, qty: order_lines.qty, filled: order_lines.filled_qty, resolution: order_lines.resolution })
		.from(orders)
		.innerJoin(menus, eq(menus.id, orders.menu_id))
		.innerJoin(order_lines, and(eq(order_lines.order_id, orders.id), isNull(order_lines.deleted_at)))
		.innerJoin(menu_items, eq(menu_items.id, order_lines.menu_item_id))
		.innerJoin(dishes, eq(dishes.id, menu_items.dish_id))
		.where(inArray(orders.id, orderIds));
