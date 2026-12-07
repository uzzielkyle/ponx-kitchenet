import { useMemo } from 'react';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { getSetting } from '../db/repos/settings';
import { fieldItemsQuery, fieldMenusQuery, myPaymentsQuery, soldLinesQuery } from '../db/repos/field';
import { usePickedMenu } from '../state/menuPick';

/** Field phone: its ids, the picked menu, its allocation and what it already sold from it. */
export function useField() {
	const fieldId = getSetting('device_id') ?? '';
	const mainId = getSetting('main_id') ?? '';
	const { data: menus } = useLiveQuery(fieldMenusQuery());
	const menu = usePickedMenu(menus);
	const { data: items } = useLiveQuery(fieldItemsQuery(menu?.id ?? '', fieldId), [menu?.id]);
	const { data: sold } = useLiveQuery(soldLinesQuery(fieldId));
	const { data: pays } = useLiveQuery(myPaymentsQuery(fieldId));
	return useMemo(() => {
		const soldBy = new Map<string, number>();
		for (const s of sold) if (s.order.menu_id === menu?.id) soldBy.set(s.line.menu_item_id, (soldBy.get(s.line.menu_item_id) ?? 0) + (s.line.filled_qty ?? s.line.qty));
		const rows = items.map((i) => ({ ...i, alloc: i.alloc ?? 0, sold: soldBy.get(i.id) ?? 0, left: Math.max(0, (i.alloc ?? 0) - (soldBy.get(i.id) ?? 0)) }));
		return { fieldId, mainId, menus, menu, rows, sold, pays };
	}, [fieldId, mainId, menus, menu, items, sold, pays]);
}
