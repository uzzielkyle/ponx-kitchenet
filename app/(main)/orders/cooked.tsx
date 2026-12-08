import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { Screen } from '@/ui/Screen';
import { Txt } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Card, Field, SectionTitle } from '@/ui/bits';
import { menuItemsQuery } from '@/db/repos/menus';
import { isOwnLine, orderRowsQuery } from '@/db/repos/orders';
import { savePrepared } from '@/db/repos/capacity';
import { allocate, demand, itemStats, type CapLine } from '@/domain/capacity';
import { notify } from '@/platform/dialog';
import { useSnack } from '@/ui/snackbar';

const int = (s: string | undefined) => (s === undefined || s.trim() === '' ? null : /^\d+$/.test(s.trim()) ? Number(s) : NaN);

/** Prepared count: how many servings of each dish were actually prepared (semi-inventory). Pre-orders fill first come, first served. */
export default function Prepared() {
	const { menuId } = useLocalSearchParams<{ menuId: string }>();
	const { data: items } = useLiveQuery(menuItemsQuery(menuId), [menuId]);
	const { data: rows } = useLiveQuery(orderRowsQuery(menuId), [menuId]);
	const [typed, setTyped] = useState<Record<string, string>>({});
	const show = useSnack((s) => s.show);

	const lines: CapLine[] = useMemo(() => rows.filter((r) => isOwnLine(r) && r.order.source === 'online' && r.order.status !== 'cancelled').map((r) => ({
		id: r.line!.id, orderId: r.order.id, receivedAt: r.order.received_at, menuItemId: r.line!.menu_item_id, qty: r.line!.qty, resolution: r.line!.resolution,
	})), [rows]);
	const want = demand(lines);
	const preparedOf = (i: (typeof items)[number]) => typed[i.id] ?? String(i.capacity ?? want.get(i.id) ?? 0);

	// Live preview with what is typed now.
	const capItems = items.map((i) => ({ id: i.id, capacity: int(preparedOf(i)) ?? null, allocated: 0 }));
	const stats = itemStats(capItems, lines, allocate(capItems, lines));

	const save = () => {
		try {
			savePrepared(menuId, items.map((i) => {
				const c = int(preparedOf(i));
				if (Number.isNaN(c)) throw new Error(`Prepared count for ${i.name} must be a whole number`);
				return { menuItemId: i.id, capacity: c };
			}));
			show('Prepared counts saved');
			router.back();
		} catch (e) { notify((e as Error).message); }
	};

	return (
		<Screen title="Prepared count" footer={<Button label="Save prepared counts" onPress={save} />}>
			<Txt className="text-muted">Orders so far is your guide for how much to prepare. After preparing, enter what was actually prepared; change it any time (another batch) until End day. Pre-orders are filled first come, first served; walk-ins sell from what is left.</Txt>
			<SectionTitle>Orders so far</SectionTitle>
			<Card className="gap-1">
				{items.map((i) => (
					<View key={i.id} className="flex-row justify-between">
						<Txt className="flex-1" numberOfLines={1}>{i.name}</Txt>
						<Txt className="font-semibold" style={{ fontVariant: ['tabular-nums'] }}>{want.get(i.id) ?? 0}</Txt>
					</View>
				))}
			</Card>
			<SectionTitle>Prepared</SectionTitle>
			{items.map((i) => {
				const st = stats.get(i.id)!;
				return (
					<Card key={i.id} className="gap-2">
						<Txt variant="heading">{i.name}</Txt>
						<Field label="Prepared" value={preparedOf(i)} onChangeText={(t) => setTyped({ ...typed, [i.id]: t })} keyboardType="number-pad" />
						<View className="flex-row flex-wrap gap-x-4 gap-y-1">
							{([['Ordered', st.ordered], ['Filled', st.filled], ['Left for walk-ins', st.remaining ?? '–']] as const).map(([k, val]) => (
								<Txt key={k} variant="caption" className={k === 'Filled' && st.filled < st.ordered ? 'text-warning-ink' : 'text-muted'}>{k} {val}</Txt>
							))}
						</View>
					</Card>
				);
			})}
		</Screen>
	);
}
