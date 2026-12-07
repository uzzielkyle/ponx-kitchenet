import { create } from 'zustand';
import type { Menu } from '../db/repos/menus';
import { todayManila } from '../domain/dates.ts';

/** Which menu the Orders/Kulang screens show. Defaults to the next delivery date (or the latest). */
export const useMenuPick = create<{ menuId: string | null; set: (id: string) => void }>((set) => ({ menuId: null, set: (menuId) => set({ menuId }) }));

export function defaultMenu(menus: Menu[]): Menu | undefined {
	const today = todayManila();
	const upcoming = menus.filter((m) => m.delivery_date >= today).sort((a, b) => a.delivery_date.localeCompare(b.delivery_date));
	return upcoming[0] ?? menus[0];
}

export function usePickedMenu(menus: Menu[]): Menu | undefined {
	const id = useMenuPick((s) => s.menuId);
	return menus.find((m) => m.id === id) ?? defaultMenu(menus);
}
