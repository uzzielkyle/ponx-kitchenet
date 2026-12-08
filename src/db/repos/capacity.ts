import { and, eq, isNull } from 'drizzle-orm';
import { db } from '../client';
import { devices, menu_items, menus } from '../schema';
import { stampUpdate } from './stamp';
import { assertActive, assertOpen } from './menus';
import { runAllocation } from './orders';

/** Paired, not revoked Field phones. */
export const fieldDevicesQuery = () =>
	db.select().from(devices).where(and(eq(devices.role, 'field'), isNull(devices.revoked_at)));

export interface PreparedInput { menuItemId: string; capacity: number | null }

/** Saves prepared counts (any time until End day), marks the menu capacity_set, re-runs FCFS for pre-orders. */
export function savePrepared(menuId: string, rows: PreparedInput[]): void {
	for (const r of rows) if (r.capacity !== null && (!Number.isInteger(r.capacity) || r.capacity < 0)) throw new Error('Prepared counts must be whole numbers');
	db.transaction((tx) => {
		assertOpen(tx, menuId);
		assertActive(tx, menuId);
		for (const r of rows) {
			const item = tx.select().from(menu_items).where(eq(menu_items.id, r.menuItemId)).get();
			if (item && item.capacity !== r.capacity) tx.update(menu_items).set({ capacity: r.capacity, ...stampUpdate(tx) }).where(eq(menu_items.id, r.menuItemId)).run();
		}
		const menu = tx.select().from(menus).where(eq(menus.id, menuId)).get();
		if (menu && (menu.status === 'draft' || menu.status === 'posted') && rows.some((r) => r.capacity !== null)) {
			tx.update(menus).set({ status: 'capacity_set', ...stampUpdate(tx) }).where(eq(menus.id, menuId)).run();
		}
	});
	runAllocation(menuId);
}
