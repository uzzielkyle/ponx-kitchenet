import { and, eq, isNull } from 'drizzle-orm';
import { db } from '../client';
import { allocations, devices, menu_items, menus } from '../schema';
import { stampNew, stampUpdate, nowIso } from './stamp';
import { runAllocation } from './orders';

/** Paired, not revoked Field phones (allocation targets). */
export const fieldDevicesQuery = () =>
	db.select().from(devices).where(and(eq(devices.role, 'field'), isNull(devices.revoked_at)));

export const allocationsQuery = () => db.select().from(allocations).where(isNull(allocations.deleted_at));

export interface CookedInput { menuItemId: string; capacity: number | null; allocations: Record<string, number> }

/** Saves cooked counts and per-Field allocations together, marks the menu capacity_set, re-runs FCFS. */
export function saveCooked(menuId: string, rows: CookedInput[]): void {
	for (const r of rows) {
		if (r.capacity !== null && (!Number.isInteger(r.capacity) || r.capacity < 0)) throw new Error('Cooked counts must be whole numbers');
		const alloc = Object.values(r.allocations).reduce((s, q) => s + q, 0);
		if (Object.values(r.allocations).some((q) => !Number.isInteger(q) || q < 0)) throw new Error('Allocations must be whole numbers');
		if (r.capacity !== null && alloc > r.capacity) throw new Error('Field allocations are more than the cooked count');
	}
	db.transaction((tx) => {
		for (const r of rows) {
			const item = tx.select().from(menu_items).where(eq(menu_items.id, r.menuItemId)).get();
			if (item && item.capacity !== r.capacity) tx.update(menu_items).set({ capacity: r.capacity, ...stampUpdate(tx) }).where(eq(menu_items.id, r.menuItemId)).run();
			const existing = tx.select().from(allocations).where(and(eq(allocations.menu_item_id, r.menuItemId), isNull(allocations.deleted_at))).all();
			for (const [fieldId, qty] of Object.entries(r.allocations)) {
				const cur = existing.find((a) => a.field_id === fieldId);
				if (cur && qty === 0) tx.update(allocations).set({ deleted_at: nowIso(), ...stampUpdate(tx) }).where(eq(allocations.id, cur.id)).run();
				else if (cur && cur.qty !== qty) tx.update(allocations).set({ qty, ...stampUpdate(tx) }).where(eq(allocations.id, cur.id)).run();
				else if (!cur && qty > 0) tx.insert(allocations).values({ ...stampNew(tx), menu_item_id: r.menuItemId, field_id: fieldId, qty }).run();
			}
		}
		const menu = tx.select().from(menus).where(eq(menus.id, menuId)).get();
		if (menu && (menu.status === 'draft' || menu.status === 'posted') && rows.some((r) => r.capacity !== null)) {
			tx.update(menus).set({ status: 'capacity_set', ...stampUpdate(tx) }).where(eq(menus.id, menuId)).run();
		}
	});
	runAllocation(menuId);
}
