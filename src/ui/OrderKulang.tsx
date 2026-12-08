import { useMemo } from 'react';
import { View } from 'react-native';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import * as Clipboard from 'expo-clipboard';
import { Copy, Minus, Replace, Undo2, X } from 'lucide-react-native';
import { Txt } from './Txt';
import { Button } from './Button';
import { Card, Chip, SectionTitle } from './bits';
import { useSnack } from './snackbar';
import { menuItemsQuery } from '@/db/repos/menus';
import { clearResolution, isOwnLine, orderRowsQuery, resolveLine, type KulangAction } from '@/db/repos/orders';
import { itemStats, kulangLines, kulangMessage, suggestReplacements, type CapLine } from '@/domain/capacity';
import { peso } from '@/domain/money';
import { notify } from '@/platform/dialog';

const RES = { replaced: 'Replaced', reduced: 'Reduced', removed: 'Removed' } as const;

/** Kulang for one order: its short lines with Replace / Reduce / Remove (+ copy message), and the ones already handled. */
export function OrderKulang({ menuId, orderId }: { menuId: string; orderId: string }) {
	const { data: items } = useLiveQuery(menuItemsQuery(menuId), [menuId]);
	const { data: rows } = useLiveQuery(orderRowsQuery(menuId), [menuId]);
	const show = useSnack((s) => s.show);

	const { queue, resolved, candidates, byItem, who } = useMemo(() => {
		const online = rows.filter((r) => isOwnLine(r) && r.order.source === 'online' && r.order.status !== 'cancelled');
		const replacements = new Set(online.map((r) => r.line!.replaced_by_line_id).filter(Boolean));
		const lines: CapLine[] = online.map((r) => ({ id: r.line!.id, orderId: r.order.id, receivedAt: r.order.received_at, menuItemId: r.line!.menu_item_id, qty: r.line!.qty, resolution: r.line!.resolution, isReplacement: replacements.has(r.line!.id) }));
		const filled = new Map(online.map((r) => [r.line!.id, r.line!.filled_qty]));
		const capItems = items.map((i) => ({ id: i.id, capacity: i.capacity, allocated: 0 }));
		const stats = itemStats(capItems, lines, filled);
		return {
			queue: kulangLines(lines, filled).filter((l) => l.orderId === orderId),
			resolved: online.filter((r) => r.order.id === orderId && r.line!.resolution).map((r) => r.line!),
			candidates: items.map((i) => ({ id: i.id, name: i.name, price: i.price, categoryId: i.category_id, isBestSeller: i.is_best_seller, remaining: stats.get(i.id)?.remaining ?? 0 })),
			byItem: new Map(items.map((i) => [i.id, i])),
			who: new Map(online.map((r) => [r.order.id, r.customer ?? ''])),
		};
	}, [rows, items, orderId]);

	const act = (lineId: string, a: KulangAction, label: string) => {
		try { resolveLine(lineId, a); show(label, () => clearResolution(lineId)); } catch (e) { notify((e as Error).message); }
	};
	const copy = async (text: string) => { await Clipboard.setStringAsync(text); show('Message copied. Paste it in Messenger.'); };
	if (!queue.length && !resolved.length) return null;

	return (
		<>
			<SectionTitle>Kulang</SectionTitle>
			{queue.map((l) => {
				const item = byItem.get(l.menuItemId);
				if (!item) return null;
				const name = who.get(l.orderId) ?? '';
				const alts = suggestReplacements({ menuItemId: item.id, price: item.price, categoryId: item.category_id, need: l.short }, candidates);
				return (
					<Card key={l.id} className="gap-2">
						<View className="flex-row justify-between items-center gap-2">
							<Txt className="flex-1">{l.qty}× {item.name} · only {l.filled} can be filled</Txt>
							<Chip status="kulang" label={`Kulang ${l.short}`} />
						</View>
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
			{resolved.length ? <Txt variant="label" className="text-muted">Handled</Txt> : null}
			{resolved.map((line) => (
				<Card key={line.id} className="p-3">
					<View className="flex-row items-center gap-2">
						<Txt className="flex-1" numberOfLines={2}>{line.qty}× {byItem.get(line.menu_item_id)?.name} · {line.resolution ? RES[line.resolution] : ''}{line.replaced_by_line_id ? ` → ${byItem.get(rows.find((r) => r.line?.id === line.replaced_by_line_id)?.line?.menu_item_id ?? '')?.name ?? ''}` : ''}</Txt>
						<Button small variant="tertiary" icon={Undo2} label="Undo" onPress={() => clearResolution(line.id)} />
					</View>
				</Card>
			))}
		</>
	);
}
