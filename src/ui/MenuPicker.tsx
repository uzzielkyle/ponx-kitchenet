import { ScrollView } from 'react-native';
import { Choices } from './bits';
import { useMenuPick } from '../state/menuPick';
import type { Menu } from '../db/repos/menus';
import { shortDate } from '../domain/money.ts';

export function MenuPicker({ menus, current }: { menus: Menu[]; current?: Menu }) {
	const set = useMenuPick((s) => s.set);
	if (menus.length < 2) return null;
	return (
		<ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="py-1">
			<Choices value={current?.id ?? ''} onChange={set} options={menus.slice(0, 8).map((m) => ({ value: m.id, label: shortDate(m.delivery_date) }))} />
		</ScrollView>
	);
}
