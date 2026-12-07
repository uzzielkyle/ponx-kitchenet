import { useMemo } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import * as Clipboard from 'expo-clipboard';
import { CheckCircle2, Copy, Minus, Replace, Undo2, X } from 'lucide-react-native';
import { Screen } from '@/ui/Screen';
import { Txt } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Card, Chip, EmptyState, SectionTitle } from '@/ui/bits';
import { MenuPicker } from '@/ui/MenuPicker';
import { useSnack } from '@/ui/snackbar';
import { menuItemsQuery, menusQuery } from '@/db/repos/menus';
import { clearResolution, orderRowsQuery, resolveLine, type KulangAction } from '@/db/repos/orders';
import { allocationsQuery } from '@/db/repos/capacity';
import { usePickedMenu } from '@/state/menuPick';
import { itemStats, kulangLines, kulangMessage, suggestReplacements, type CapLine } from '@/domain/capacity';
import { peso } from '@/domain/money';
import { notify } from '@/platform/dialog';

const RES = { replaced: 'Replaced', reduced: 'Reduced', removed: 'Removed' } as const;

export default function Kulang() {
	const { data: menus } = useLiveQuery(menusQuery());
	const menu = usePickedMenu(menus);
	const menuId = menu?.id ?? '';
	const { data: items } = useLiveQuery(menuItemsQuery(menuId), [menuId]);
	const { data: rows } = useLiveQuery(orderRowsQuery(menuId), [menuId]);
	const { data: allocs } = useLiveQuery(allocationsQuery());
	const show = useSnack((s) => s.show);

	const { queue, resolved, candidates, byItem, who } = useMemo(() => {
		const online = rows.filter((r) => r.line && r.order.source === 'online' && r.order.status !== 'cancelled');
		const replacements = new Set(online.map((r) => r.line!.replaced_by_line_id).filter(Boolean));
		const lines: CapLine[] = online.map((r) => ({ id: r.line!.id, orderId: r.order.id, receivedAt: r.order.received_at, menuItemId: r.line!.menu_item_id, qty: r.line!.qty, resolution: r.line!.resolution, isReplacement: replacements.has(r.line!.id) }));
		const filled = new Map(online.map((r) => [r.line!.id, r.line!.filled_qty]));
		const capItems = items.map((i) => ({ id: i.id, capacity: i.capacity, allocated: allocs.filter((a) => a.menu_item_id === i.id).reduce((s, a) => s + a.qty, 0) }));
		const stats = itemStats(capItems, lines, filled);
		return {
			queue: kulangLines(lines, filled),
			resolved: online.filter((r) => r.line!.resolution).map((r) => r.line!),
			candidates: items.map((i) => ({ id: i.id, name: i.name, price: i.price, categoryId: i.category_id, isBestSeller: i.is_best_seller, remaining: stats.get(i.id)?.remaining ?? 0 })),
			byItem: new Map(items.map((i) => [i.id, i])),
			who: new Map(online.map((r) => [r.order.id, r.customer ?? ''])),
		};
	}, [rows, items, allocs]);

	if (!menu) return <Screen title="Kulang"><EmptyState icon={CheckCircle2} text="No menu yet." /></Screen>;
	const act = (lineId: string, a: KulangAction, label: string) => {
		try { resolveLine(lineId, a); show(label, () => clearResolution(lineId)); } catch (e) { notify((e as Error).message); }
	};
	const copy = async (text: string) => { await Clipboard.setStringAsync(text); show('Message copied. Paste it in Messenger.'); };
	const capacitySet = items.some((i) => i.capacity !== null);

	return (
		<Screen title="Kulang">
			<MenuPicker menus={menus} current={menu} />
			{!capacitySet ? (
				<EmptyState icon={CheckCircle2} text="Set the cooked count first. Then orders that can't be filled show up here." action="Set cooked count"
					onAction={() => router.push({ pathname: '/(main)/orders/cooked', params: { menuId } })} />
			) : queue.length === 0 ? <EmptyState icon={CheckCircle2} text="Walang kulang. Every order is filled." /> : null}
			{queue.map((l) => {
				const item = byItem.get(l.menuItemId);
				if (!item) return null;
				const name = who.get(l.orderId) ?? '';
				const alts = suggestReplacements({ menuItemId: item.id, price: item.price, categoryId: item.category_id, need: l.short }, candidates);
				return (
					<Card key={l.id} className="gap-2">
						<View className="flex-row justify-between items-center gap-2">
							<Txt variant="heading" className="flex-1" numberOfLines={1}>{name}</Txt>
							<Chip status="kulang" label={`Kulang ${l.short}`} />
						</View>
						<Txt>{l.qty}× {item.name} · only {l.filled} can be filled</Txt>
						{alts.map((a) => (
							<View key={a.id} className="flex-row gap-2">
								<Button className="flex-1" small variant="secondary" icon={Replace} label={`Replace with ${a.name} (${peso(a.price)})`} onPress={() => act(l.id, { kind: 'replaced', altMenuItemId: a.id }, `Replaced with ${a.name}`)} />
								<Button small variant="tertiary" icon={Copy} label="" a11y={`Copy message offering ${a.name}`} onPress={() => copy(kulangMessage(name, item.name, a))} />
							</View>
						))}
						<View className="flex-row gap-2">
							{l.filled > 0 ? <Button className="flex-1" small variant="secondary" icon={Minus} label={`Reduce to ${l.filled}`} onPress={() => act(l.id, { kind: 'reduced' }, `Reduced to ${l.filled}`)} /> : null}
							<Button className="flex-1" small variant="destructive" icon={X} label={l.filled > 0 ? 'Remove line' : 'Remove'} onPress={() => act(l.id, { kind: 'removed' }, `${item.name} removed`)} />
						</View>
						{alts.length === 0 ? <Button small variant="tertiary" icon={Copy} label="Copy sorry message" onPress={() => copy(kulangMessage(name, item.name))} /> : null}
					</Card>
				);
			})}
			{resolved.length ? <SectionTitle>Handled</SectionTitle> : null}
			{resolved.map((line) => (
				<Card key={line.id} className="p-3">
					<View className="flex-row items-center gap-2">
						<Txt className="flex-1" numberOfLines={2}>{who.get(line.order_id)} · {line.qty}× {byItem.get(line.menu_item_id)?.name} · {line.resolution ? RES[line.resolution] : ''}{line.replaced_by_line_id ? ` → ${byItem.get(rows.find((r) => r.line?.id === line.replaced_by_line_id)?.line?.menu_item_id ?? '')?.name ?? ''}` : ''}</Txt>
						<Button small variant="tertiary" icon={Undo2} label="Undo" onPress={() => clearResolution(line.id)} />
					</View>
				</Card>
			))}
		</Screen>
	);
}
