import { and, eq, inArray, isNull } from 'drizzle-orm';
import { db } from '../client';
import { corrections, customers, delivery_events, devices, dishes, menu_items, order_lines, orders, payments, shift_closes } from '../schema';
import { mergeCustomers, methodLabel, payMethodsQuery } from './payments';
import { stampNew, stampUpdate, nowIso } from './stamp';
import { getSetting } from './settings';
import { findOrCreateCustomer } from './customers';
import { orderLinesWithNames } from './orders';
import { peso } from '../../domain/money.ts';

export type AuditTable = 'orders' | 'payments' | 'delivery_events' | 'order_lines';
/** One thing a Field phone did that Mom accepts (counts) or rejects (void correction). `dupe`: another Field phone did the same order. */
export interface AuditItem { table: AuditTable; id: string; label: string; food: string; dupe: string | null }

export interface ShiftSummary {
	items: { menuItemId: string; name: string; sold: number }[];
	salesValue: number;
	byMethod: Record<string, number>;
	collected: number;
	pending: AuditItem[];
}

/** Stored in shift_closes.summary_json so the accept can be undone and rejects restored. */
interface CloseRecord { accepted: { table: AuditTable; id: string }[]; rejected: (AuditItem & { correctionId: string })[] }

const voidedIds = (table: AuditTable) => new Set(db.select({ id: corrections.target_id }).from(corrections)
	.where(and(eq(corrections.kind, 'void'), eq(corrections.target_table, table), isNull(corrections.deleted_at))).all().map((c) => c.id));

/** What one Field phone did for one menu that Main has received and not yet accepted or rejected. Payments and delivery marks: any menu. */
export function shiftSummary(fieldId: string, menuId: string): ShiftSummary {
	const items = db.select({ id: menu_items.id, name: dishes.name }).from(menu_items)
		.innerJoin(dishes, eq(dishes.id, menu_items.dish_id))
		.where(and(eq(menu_items.menu_id, menuId), isNull(menu_items.deleted_at))).all();
	const vo = voidedIds('orders'), vp = voidedIds('payments'), ve = voidedIds('delivery_events'), vl = voidedIds('order_lines');
	const names = new Map(db.select().from(customers).all().map((c) => [c.id, c.name]));
	const labels = new Map(db.select().from(devices).all().map((d) => [d.id, d.label]));
	const me = getSetting('device_id');
	const walkins = db.select().from(orders).where(and(eq(orders.origin_device_id, fieldId), eq(orders.menu_id, menuId), eq(orders.source, 'walkin'), isNull(orders.deleted_at))).all()
		.filter((o) => o.status !== 'cancelled' && !o.audited_at && !vo.has(o.id));
	const lines = walkins.length ? db.select().from(order_lines).where(and(inArray(order_lines.order_id, walkins.map((o) => o.id)), isNull(order_lines.deleted_at))).all() : [];
	const allPays = db.select().from(payments).where(isNull(payments.deleted_at)).all().filter((p) => !vp.has(p.id));
	const pays = allPays.filter((p) => p.origin_device_id === fieldId && !p.audited_at);
	const allEvents = db.select().from(delivery_events).where(isNull(delivery_events.deleted_at)).all().filter((e) => !ve.has(e.id));
	const events = allEvents.filter((e) => e.field_id === fieldId && !e.audited_at);
	const orderNo = new Map(db.select({ id: orders.id, number: orders.number, customer: orders.customer_id, origin: orders.origin_device_id, updated: orders.updated_at }).from(orders).all().map((o) => [o.id, o]));
	// +/− lines a Field phone added to Main's pre-orders (replace / remove / add at the door).
	const allChanges = db.select().from(order_lines).where(isNull(order_lines.deleted_at)).all()
		.filter((l) => !vl.has(l.id) && orderNo.get(l.order_id)?.origin === me && l.origin_device_id !== me);
	const changes = allChanges.filter((l) => l.origin_device_id === fieldId && !l.audited_at);
	const mainLines = changes.length ? db.select().from(order_lines).where(eq(order_lines.origin_device_id, me ?? '')).all() : [];
	const dishOf = new Map(db.select({ id: menu_items.id, name: dishes.name }).from(menu_items).innerJoin(dishes, eq(dishes.id, menu_items.dish_id)).all().map((d) => [d.id, d.name]));
	// Both kept, Mom picks (decided 2026-12-08): flag when Mom or another Field phone also changed that order.
	const changeConflict = (l: typeof changes[number]) => {
		const momToo = [orderNo.get(l.order_id)?.updated ?? '', ...mainLines.filter((m) => m.order_id === l.order_id).map((m) => m.updated_at)].some((t) => t > l.updated_at);
		const others = other(allChanges.map((x) => ({ order: x.order_id, by: x.origin_device_id })), l.order_id);
		return [momToo ? 'Mom also changed this order' : '', others ? `${others} also changed it` : ''].filter(Boolean).join('; ') || null;
	};
	// Same order collected/delivered by another Field phone (Main's own rows are not duplicates).
	const other = (rows: { order: string | null; by: string }[], orderId: string | null) => {
		const by = rows.filter((r) => r.order && r.order === orderId && r.by !== fieldId && labels.has(r.by) && r.by !== me).map((r) => labels.get(r.by)!);
		return by.length ? [...new Set(by)].join(', ') : null;
	};
	// The food of the order each item is about (bayad with no order: old utang, no food).
	const food = (orderId: string | null) => (orderId ? orderLinesWithNames(orderId).map((l) => `${l.line.filled_qty ?? l.line.qty} × ${l.name}`).join(', ') : '');
	const total = (orderId: string) => lines.filter((l) => l.order_id === orderId).reduce((t, l) => t + (l.filled_qty ?? l.qty) * l.unit_price, 0);
	const soldBy = new Map<string, number>();
	for (const l of lines) soldBy.set(l.menu_item_id, (soldBy.get(l.menu_item_id) ?? 0) + (l.filled_qty ?? l.qty));
	const byMethod: Record<string, number> = {};
	const money = pays.filter((p) => p.method !== 'credit'); // credit used is not money the Field phone holds
	for (const p of money) byMethod[p.method] = (byMethod[p.method] ?? 0) + p.amount;
	const methods = payMethodsQuery().all();
	const method = (m: string) => methodLabel(m, methods);
	return {
		items: items.map((i) => ({ menuItemId: i.id, name: i.name, sold: soldBy.get(i.id) ?? 0 })),
		salesValue: lines.reduce((t, l) => t + (l.filled_qty ?? l.qty) * l.unit_price, 0),
		byMethod,
		collected: money.reduce((t, p) => t + p.amount, 0),
		pending: [
			...walkins.map((o): AuditItem => ({ table: 'orders', id: o.id, label: `Sale ${o.number} · ${names.get(o.customer_id ?? '') ?? 'Walk-in'} · ${peso(total(o.id))}`, food: food(o.id), dupe: null })),
			...pays.map((p): AuditItem => ({
				table: 'payments', id: p.id, label: `Bayad ${p.number} · ${names.get(p.customer_id) ?? '?'} · ${peso(p.amount)} ${method(p.method)}${p.order_id ? ` for ${orderNo.get(p.order_id)?.number ?? '?'}` : ''}`,
				food: food(p.order_id),
				dupe: other(allPays.map((x) => ({ order: x.order_id, by: x.origin_device_id })), p.order_id),
			})),
			...changes.map((l): AuditItem => {
				const o = orderNo.get(l.order_id);
				return { table: 'order_lines', id: l.id, label: `Change ${o?.number ?? '?'} · ${names.get(o?.customer ?? '') ?? '?'} · ${l.qty > 0 ? '+' : ''}${l.qty} × ${dishOf.get(l.menu_item_id) ?? '?'} (${peso(l.qty * l.unit_price)})`, food: food(l.order_id), dupe: changeConflict(l) };
			}),
			...events.map((e): AuditItem => {
				const o = orderNo.get(e.order_id);
				return { table: 'delivery_events', id: e.id, label: `Delivered ${o?.number ?? '?'} · ${names.get(o?.customer ?? '') ?? '?'}`, food: food(e.order_id), dupe: other(allEvents.map((x) => ({ order: x.order_id, by: x.field_id })), e.order_id) };
			}),
		],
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
		tx.insert(customers).values({ ...s, name: c.name, name_normalized: c.name_normalized, address: c.address, phone: c.phone }).run();
		return s.id;
	});
	mergeCustomers(fieldCustomerId, id);
}

export const mergeInto = mergeCustomers;

/** A rejected Field name: its sales and bayad stay, under Walk-in. */
export function nameToWalkin(fieldCustomerId: string): void {
	mergeCustomers(fieldCustomerId, db.transaction((tx) => findOrCreateCustomer(tx, 'Walk-in')));
}

const tables = { orders, payments, delivery_events, order_lines } as const;
const setAudited = (tx: Parameters<Parameters<typeof db.transaction>[0]>[0], table: AuditTable, ids: string[], at: string | null) => {
	if (!ids.length) return;
	const t = tables[table];
	tx.update(t).set({ audited_at: at }).where(inArray(t.id, ids)).run();
};

/**
 * Accept: rows in `keep` count (audited_at, Main-local); every other pending row is rejected with a void correction (synced).
 * Names in `adopt` become Main customers; names in `walkin` are rejected and go under Walk-in. One shift close records the rows so they can be undone.
 */
export function acceptShift(fieldId: string, menuId: string, keep: Set<string>, adopt: string[], walkin: string[]): void {
	const s = shiftSummary(fieldId, menuId);
	const at = nowIso();
	db.transaction((tx) => {
		const rec: CloseRecord = { accepted: [], rejected: [] };
		for (const it of s.pending) {
			if (keep.has(it.id)) { rec.accepted.push({ table: it.table, id: it.id }); continue; }
			const c = stampNew(tx);
			tx.insert(corrections).values({ ...c, target_table: it.table, target_id: it.id, kind: 'void', amount: null, into_id: null, effective_at: null, reason: 'Rejected in audit' }).run();
			rec.rejected.push({ ...it, correctionId: c.id });
		}
		for (const t of Object.keys(tables) as AuditTable[]) setAudited(tx, t, rec.accepted.filter((a) => a.table === t).map((a) => a.id), at);
		const { pending: _p, ...totals } = s;
		tx.insert(shift_closes).values({ ...stampNew(tx), field_id: fieldId, menu_id: menuId, summary_json: JSON.stringify({ ...totals, ...rec }), accepted_at: at }).run();
	});
	for (const id of adopt) adoptCustomer(id);
	for (const id of walkin) nameToWalkin(id);
}

const recordOf = (json: string): CloseRecord => {
	const r = JSON.parse(json) as Partial<CloseRecord>;
	return { accepted: r.accepted ?? [], rejected: r.rejected ?? [] };
};

/** Rejected items of a close that are still rejected (not restored). */
export function rejectedOf(summaryJson: string) {
	const live = new Set(db.select({ id: corrections.id }).from(corrections).where(isNull(corrections.deleted_at)).all().map((c) => c.id));
	return recordOf(summaryJson).rejected.filter((r) => live.has(r.correctionId));
}

/** Restore one rejected item: its void goes away and it counts as accepted. */
export function restoreRejected(correctionId: string, table: AuditTable, id: string): void {
	db.transaction((tx) => {
		tx.update(corrections).set({ deleted_at: nowIso(), ...stampUpdate(tx) }).where(eq(corrections.id, correctionId)).run();
		setAudited(tx, table, [id], nowIso());
	});
}

/** Undo accept: everything in that close goes back to pending (voids removed, audited_at cleared). Adopted names stay. */
export function undoAccept(closeId: string): void {
	const close = db.select().from(shift_closes).where(eq(shift_closes.id, closeId)).get();
	if (!close) throw new Error('Not found');
	const rec = recordOf(close.summary_json);
	db.transaction((tx) => {
		const ids = rec.rejected.map((r) => r.correctionId);
		// One row per update: each synced change needs its own seq.
		for (const id of ids) tx.update(corrections).set({ deleted_at: nowIso(), ...stampUpdate(tx) }).where(and(eq(corrections.id, id), isNull(corrections.deleted_at))).run();
		const all = [...rec.accepted, ...rec.rejected];
		for (const t of Object.keys(tables) as AuditTable[]) setAudited(tx, t, all.filter((a) => a.table === t).map((a) => a.id), null);
		tx.update(shift_closes).set({ deleted_at: nowIso(), ...stampUpdate(tx) }).where(eq(shift_closes.id, closeId)).run();
	});
}

export const shiftClosesQuery = () => db.select().from(shift_closes).where(isNull(shift_closes.deleted_at));
