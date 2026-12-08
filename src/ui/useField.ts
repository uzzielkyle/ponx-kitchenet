import { useMemo } from 'react';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { getSetting, settingQuery, setSetting } from '../db/repos/settings';
import { todayManila } from '../domain/dates.ts';
import { fieldItemsQuery, fieldMenusQuery, myPaymentsQuery, soldLinesQuery } from '../db/repos/field';
import { usePickedMenu } from '../state/menuPick';

/** Field phone: its ids, the picked menu, its allocation and what it already sold from it. */
export function useField(todayOnly = false) {
	const fieldId = getSetting('device_id') ?? '';
	const mainId = getSetting('main_id') ?? '';
	const { data: menus } = useLiveQuery(fieldMenusQuery());
	const picked = usePickedMenu(menus);
	// Sell/deliver/collect work on today's menu only, until End shift; the next menu unlocks.
	const today = menus.find((m) => m.delivery_date === todayManila());
	const menu = todayOnly ? today : picked;
	const { data: items } = useLiveQuery(fieldItemsQuery(menu?.id ?? '', fieldId), [menu?.id]);
	const { data: sold } = useLiveQuery(soldLinesQuery(fieldId));
	const { data: pays } = useLiveQuery(myPaymentsQuery(fieldId));
	const { data: ended } = useLiveQuery(settingQuery('shift_ended_menu'));
	return useMemo(() => {
		const soldBy = new Map<string, number>();
		for (const s of sold) if (s.order.menu_id === menu?.id) soldBy.set(s.line.menu_item_id, (soldBy.get(s.line.menu_item_id) ?? 0) + (s.line.filled_qty ?? s.line.qty));
		const rows = items.map((i) => ({ ...i, alloc: i.alloc ?? 0, sold: soldBy.get(i.id) ?? 0, left: Math.max(0, (i.alloc ?? 0) - (soldBy.get(i.id) ?? 0)) }));
		const locked = !!today && ended[0]?.value === today.id;
		return { fieldId, mainId, menus, menu, rows, sold, pays, today, locked };
	}, [fieldId, mainId, menus, menu, today, items, sold, pays, ended]);
}

/** End shift: locks today's menu on this phone. Sync stays open. */
export const endShift = (menuId: string) => setSetting('shift_ended_menu', menuId);
