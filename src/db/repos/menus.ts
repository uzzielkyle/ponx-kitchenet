import { and, asc, desc, eq, isNull, ne } from 'drizzle-orm';
import { db, type DB, type Tx } from '../client';
import { categories, corrections, delivery_events, dishes, menu_items, menus, orders } from '../schema';
import { activeMenu, menuDeleteBlock, todayManila } from '../../domain/dates.ts';
import { stampNew, stampUpdate, nowIso } from './stamp';
import { MAX_HIGHLIGHTS, type Aspect, type LayoutItem } from '../../domain/layout/index.ts';

export type Menu = typeof menus.$inferSelect;
export type MenuItem = typeof menu_items.$inferSelect;

export const menusQuery = () =>
	db.select().from(menus).where(isNull(menus.deleted_at)).orderBy(desc(menus.delivery_date));

/** End day: a closed menu takes no new orders, order edits, or item/price changes (bayad and Field syncs still land). */
export function assertOpen(tx: DB | Tx, menuId: string): void {
	if (tx.select().from(menus).where(eq(menus.id, menuId)).get()?.status === 'closed') throw new Error('This day is closed (End day). Reopen it in Day summary to change it.');
}
const assertItemOpen = (tx: DB | Tx, itemId: string) => {
	const it = tx.select().from(menu_items).where(eq(menu_items.id, itemId)).get();
	if (it) assertOpen(tx, it.menu_id);
};

/** Only the active menu takes new orders and prepared counts (today's unless ended, else the next upcoming). */
export function assertActive(tx: DB | Tx, menuId: string): void {
	const active = activeMenu(tx.select().from(menus).where(isNull(menus.deleted_at)).all(), todayManila());
	if (active?.id !== menuId) throw new Error(active ? `Only the active menu (${active.delivery_date}) takes new orders and prepared counts.` : 'No active menu. Make a menu for today or a coming day.');
}

/** Pre-orders of a menu still neither delivered (by Mom or a Field phone) nor cancelled. Walk-ins are handed over on the spot. */
export function openPreorders(tx: DB | Tx, menuId: string) {
	const voided = new Set(tx.select().from(corrections).where(and(eq(corrections.kind, 'void'), eq(corrections.target_table, 'delivery_events'))).all().map((c) => c.target_id));
	const marked = new Set(tx.select().from(delivery_events).all().filter((e) => !voided.has(e.id)).map((e) => e.order_id));
	return tx.select().from(orders).where(and(eq(orders.menu_id, menuId), eq(orders.source, 'online'), isNull(orders.deleted_at))).all()
		.filter((o) => o.status !== 'cancelled' && o.status !== 'delivered' && !marked.has(o.id));
}

/** End day (decided 2026-12-08): every pre-order must be delivered or cancelled first; unpaid ones are utang. */
export function closeMenu(id: string): void {
	const open = openPreorders(db, id);
	if (open.length) throw new Error(`${open.length} order(s) not delivered or cancelled yet: ${open.map((o) => o.number).join(', ')}.`);
	updateMenu(id, { status: 'closed' });
}

/** Reopen after End day: back to "Prepared count set" if counts exist, else "Posted". */
export function reopenMenu(id: string): void {
	const cooked = db.select().from(menu_items).where(and(eq(menu_items.menu_id, id), isNull(menu_items.deleted_at))).all().some((i) => i.capacity !== null);
	updateMenu(id, { status: cooked ? 'capacity_set' : 'posted' });
}

export function getMenu(id: string): Menu | undefined {
	return db.select().from(menus).where(eq(menus.id, id)).get();
}

/** Menu items joined with their dish and category, in display order. */
export const menuItemsQuery = (menuId: string) =>
	db.select({
		id: menu_items.id, price: menu_items.price, is_highlight: menu_items.is_highlight, capacity: menu_items.capacity,
		sort_order: menu_items.sort_order, dish_id: dishes.id, name: dishes.name, photo_path: dishes.photo_path,
		is_best_seller: dishes.is_best_seller, default_price: dishes.default_price,
		category_id: categories.id, category_name: categories.name, category_order: categories.sort_order,
		tier: categories.tier, show_in_collage: categories.show_in_collage, is_addon: categories.is_addon,
	})
		.from(menu_items)
		.innerJoin(dishes, eq(dishes.id, menu_items.dish_id))
		.innerJoin(categories, eq(categories.id, dishes.category_id))
		.where(and(eq(menu_items.menu_id, menuId), isNull(menu_items.deleted_at)))
		.orderBy(asc(categories.sort_order), asc(menu_items.sort_order));

export type MenuRow = Awaited<ReturnType<ReturnType<typeof menuItemsQuery>['all']>>[number];

export function toLayoutItems(rows: MenuRow[]): LayoutItem[] {
	return rows.map((r) => ({
		id: r.id, name: r.name, price: r.price, categoryId: r.category_id, categoryName: r.category_name,
		categoryOrder: r.category_order, tier: r.tier, isHighlight: r.is_highlight, isBestSeller: r.is_best_seller,
		showInCollage: r.show_in_collage, hasPhoto: !!r.photo_path,
	}));
}

export function createMenu(deliveryDate: string, aspect: Aspect, copyFromId?: string): string {
	return db.transaction((tx) => {
		// One menu per delivery date (decided 2026-12-08).
		if (tx.select().from(menus).where(and(eq(menus.delivery_date, deliveryDate), isNull(menus.deleted_at))).get()) throw new Error(`There is already a menu for ${deliveryDate}. Open that one instead.`);
		const m = stampNew(tx);
		tx.insert(menus).values({ ...m, delivery_date: deliveryDate, aspect, status: 'draft', show_price: true }).run();
		if (copyFromId) {
			const src = tx.select().from(menu_items).where(and(eq(menu_items.menu_id, copyFromId), isNull(menu_items.deleted_at))).all();
			for (const it of src) {
				tx.insert(menu_items).values({
					...stampNew(tx), menu_id: m.id, dish_id: it.dish_id, price: it.price,
					is_highlight: it.is_highlight, capacity: null, sort_order: it.sort_order,
				}).run();
			}
		}
		return m.id;
	});
}

export function updateMenu(id: string, patch: Partial<Pick<Menu, 'aspect' | 'status' | 'show_price' | 'delivery_date' | 'title' | 'tagline' | 'style' | 'theme' | 'pattern' | 'group_by_category' | 'show_section_titles' | 'show_header'>>): void {
	db.transaction((tx) => tx.update(menus).set({ ...patch, ...stampUpdate(tx) }).where(eq(menus.id, id)).run());
}

export const menuOrderCount = (id: string) => db.select().from(orders).where(and(eq(orders.menu_id, id), isNull(orders.deleted_at), ne(orders.status, 'cancelled'))).all().length;

/** Deletes a menu if the rule allows it; a future menu's pre-orders are cancelled with it. */
export function deleteMenu(id: string): void {
	db.transaction((tx) => {
		const m = tx.select().from(menus).where(eq(menus.id, id)).get();
		if (!m) return;
		const open = tx.select().from(orders).where(and(eq(orders.menu_id, id), isNull(orders.deleted_at), ne(orders.status, 'cancelled'))).all();
		const why = menuDeleteBlock(m, todayManila(), open.length);
		if (why) throw new Error(why);
		for (const o of open) tx.update(orders).set({ status: 'cancelled', ...stampUpdate(tx) }).where(eq(orders.id, o.id)).run();
		tx.update(menus).set({ deleted_at: nowIso(), ...stampUpdate(tx) }).where(eq(menus.id, id)).run();
	});
}

/** Adds a dish at its default price; re-adding a dish already on the menu is a no-op. */
export function addDishToMenu(menuId: string, dishId: string): void {
	db.transaction((tx) => {
		assertOpen(tx, menuId);
		const live = tx.select().from(menu_items).where(and(eq(menu_items.menu_id, menuId), isNull(menu_items.deleted_at))).all();
		if (live.some((i) => i.dish_id === dishId)) return;
		const dish = tx.select().from(dishes).where(eq(dishes.id, dishId)).get();
		if (!dish) throw new Error('Dish not found');
		tx.insert(menu_items).values({
			...stampNew(tx), menu_id: menuId, dish_id: dishId, price: dish.default_price,
			is_highlight: false, capacity: null, sort_order: live.length,
		}).run();
	});
}

export function removeMenuItem(itemId: string): void {
	db.transaction((tx) => { assertItemOpen(tx, itemId); tx.update(menu_items).set({ deleted_at: nowIso(), ...stampUpdate(tx) }).where(eq(menu_items.id, itemId)).run(); });
}

export function restoreMenuItem(itemId: string): void {
	db.transaction((tx) => { assertItemOpen(tx, itemId); tx.update(menu_items).set({ deleted_at: null, ...stampUpdate(tx) }).where(eq(menu_items.id, itemId)).run(); });
}

export function setItemPrice(itemId: string, price: number): void {
	if (!Number.isInteger(price) || price < 0) throw new Error('Price must be zero or more');
	db.transaction((tx) => { assertItemOpen(tx, itemId); tx.update(menu_items).set({ price, ...stampUpdate(tx) }).where(eq(menu_items.id, itemId)).run(); });
}

/** Toggles Highlight; refuses a 4th (instructions §5.2: max 3). */
export function toggleHighlight(itemId: string): void {
	db.transaction((tx) => {
		const it = tx.select().from(menu_items).where(eq(menu_items.id, itemId)).get();
		if (!it) return;
		assertOpen(tx, it.menu_id);
		if (!it.is_highlight) {
			const count = tx.select().from(menu_items)
				.where(and(eq(menu_items.menu_id, it.menu_id), eq(menu_items.is_highlight, true), isNull(menu_items.deleted_at))).all().length;
			if (count >= MAX_HIGHLIGHTS) throw new Error(`Up to ${MAX_HIGHLIGHTS} highlights only`);
		}
		tx.update(menu_items).set({ is_highlight: !it.is_highlight, ...stampUpdate(tx) }).where(eq(menu_items.id, itemId)).run();
	});
}

/** A dish's price on each menu it was on, newest first (each menu keeps its own copy, so this is the price log). */
export const dishPriceHistoryQuery = (dishId: string) =>
	db.select({ date: menus.delivery_date, price: menu_items.price }).from(menu_items)
		.innerJoin(menus, eq(menus.id, menu_items.menu_id))
		.where(and(eq(menu_items.dish_id, dishId), isNull(menu_items.deleted_at), isNull(menus.deleted_at)))
		.orderBy(desc(menus.delivery_date));

/** Keeps only the menus where the price changed from the one before (input newest first). */
export function priceChanges<T extends { price: number }>(rows: T[]): T[] {
	return rows.filter((r, i) => i === rows.length - 1 || rows[i + 1]!.price !== r.price);
}
