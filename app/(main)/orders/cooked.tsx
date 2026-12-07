import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { Screen } from '@/ui/Screen';
import { Txt } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Card, Field, SectionTitle } from '@/ui/bits';
import { menuItemsQuery } from '@/db/repos/menus';
import { orderRowsQuery } from '@/db/repos/orders';
import { allocationsQuery, fieldDevicesQuery, saveCooked } from '@/db/repos/capacity';
import { allocate, demand, itemStats, type CapLine } from '@/domain/capacity';
import { notify } from '@/platform/dialog';
import { useSnack } from '@/ui/snackbar';

const int = (s: string | undefined) => (s === undefined || s.trim() === '' ? null : /^\d+$/.test(s.trim()) ? Number(s) : NaN);

export default function Cooked() {
	const { menuId } = useLocalSearchParams<{ menuId: string }>();
	const { data: items } = useLiveQuery(menuItemsQuery(menuId), [menuId]);
	const { data: rows } = useLiveQuery(orderRowsQuery(menuId), [menuId]);
	const { data: fields } = useLiveQuery(fieldDevicesQuery());
	const { data: allocs } = useLiveQuery(allocationsQuery());
	const [cooked, setCooked] = useState<Record<string, string>>({});
	const [alloc, setAlloc] = useState<Record<string, string>>({});
	const show = useSnack((s) => s.show);

	const lines: CapLine[] = useMemo(() => rows.filter((r) => r.line && r.order.source === 'online' && r.order.status !== 'cancelled').map((r) => ({
		id: r.line!.id, orderId: r.order.id, receivedAt: r.order.received_at, menuItemId: r.line!.menu_item_id, qty: r.line!.qty, resolution: r.line!.resolution,
	})), [rows]);
	const want = demand(lines);
	const aKey = (itemId: string, fieldId: string) => `${itemId}:${fieldId}`;
	const savedAlloc = (itemId: string, fieldId: string) => allocs.find((a) => a.menu_item_id === itemId && a.field_id === fieldId)?.qty ?? 0;
	const cookedOf = (i: (typeof items)[number]) => cooked[i.id] ?? String(i.capacity ?? want.get(i.id) ?? 0);
	const allocOf = (itemId: string, fieldId: string) => alloc[aKey(itemId, fieldId)] ?? String(savedAlloc(itemId, fieldId));

	// Live preview of the dashboard with what is typed now.
	const capItems = items.map((i) => ({ id: i.id, capacity: int(cookedOf(i)) ?? null, allocated: fields.reduce((s, f) => s + (int(allocOf(i.id, f.id)) || 0), 0) }));
	const stats = itemStats(capItems, lines, allocate(capItems, lines));

	const save = () => {
		try {
			saveCooked(menuId, items.map((i) => {
				const c = int(cookedOf(i));
				if (Number.isNaN(c)) throw new Error(`Cooked count for ${i.name} must be a whole number`);
				return {
					menuItemId: i.id, capacity: c,
					allocations: Object.fromEntries(fields.map((f) => {
						const q = int(allocOf(i.id, f.id)) ?? 0;
						if (Number.isNaN(q)) throw new Error(`Allocation for ${i.name} must be a whole number`);
						return [f.id, q];
					})),
				};
			}));
			show('Cooked counts saved');
			router.back();
		} catch (e) { notify((e as Error).message); }
	};

	return (
		<Screen title="Demand and cooked count" footer={<Button label="Save cooked counts" onPress={save} />}>
			<Txt className="text-muted">Demand is the total ordered so far: your cooking guide. After cooking, set what was actually cooked. Orders are filled first come, first served.</Txt>
			<SectionTitle>Cooking guide</SectionTitle>
			<Card className="gap-1">
				{items.map((i) => (
					<View key={i.id} className="flex-row justify-between">
						<Txt className="flex-1" numberOfLines={1}>{i.name}</Txt>
						<Txt className="font-semibold" style={{ fontVariant: ['tabular-nums'] }}>{want.get(i.id) ?? 0}</Txt>
					</View>
				))}
			</Card>
			<SectionTitle>Cooked and allocated</SectionTitle>
			{items.map((i) => {
				const st = stats.get(i.id)!;
				return (
					<Card key={i.id} className="gap-2">
						<Txt variant="heading">{i.name}</Txt>
						<Field label="Cooked" value={cookedOf(i)} onChangeText={(t) => setCooked({ ...cooked, [i.id]: t })} keyboardType="number-pad" />
						{fields.map((f) => (
							<Field key={f.id} label={`For ${f.label}`} value={allocOf(i.id, f.id)} onChangeText={(t) => setAlloc({ ...alloc, [aKey(i.id, f.id)]: t })} keyboardType="number-pad" />
						))}
						<View className="flex-row flex-wrap gap-x-4 gap-y-1">
							{([['Cooked', st.cooked ?? 'TBD'], ['Field', st.allocated], ['Ordered', st.ordered], ['Filled', st.filled], ['Left', st.remaining ?? '–']] as const).map(([k, val]) => (
								<Txt key={k} variant="caption" className={k === 'Left' && typeof val === 'number' && st.filled < st.ordered ? 'text-warning-ink' : 'text-muted'}>{k} {val}</Txt>
							))}
						</View>
					</Card>
				);
			})}
			{fields.length === 0 ? <Txt variant="caption" className="text-muted">Pair a Field phone in Settings to give it servings to sell.</Txt> : null}
		</Screen>
	);
}
