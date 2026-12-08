import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useLiveQuery } from '@/ui/useLive';
import { CheckCircle2, ClipboardList, Images, Lock, Plus, Send, Star, Trash2, Undo2, X } from 'lucide-react-native';
import { Screen } from '@/ui/Screen';
import { Txt, Money } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Card, Field, SectionTitle } from '@/ui/bits';
import { DishThumb } from '@/ui/DishThumb';
import { useColors } from '@/ui/useColors';
import { useSnack } from '@/ui/snackbar';
import { notify, confirm } from '@/platform/dialog';
import { dishesQuery } from '@/db/repos/glossary';
import {
	addDishToMenu, deleteMenu, menuItemsQuery, menuOrderCount, menusQuery, removeMenuItem, restoreMenuItem,
	setItemPrice, toggleHighlight, updateMenu, type MenuRow,
} from '@/db/repos/menus';
import { peso, shortDate } from '@/domain/money';
import { parsePeso, centavosToInput } from '@/domain/money.parse';
import { menuDeleteBlock, todayManila } from '@/domain/dates';

function PriceInput({ row, closed }: { row: MenuRow; closed: boolean }) {
	const [v, setV] = useState(centavosToInput(row.price));
	const commit = () => {
		const p = parsePeso(v);
		if (p === null) { setV(centavosToInput(row.price)); return notify('Enter a valid price'); }
		if (p !== row.price) try { setItemPrice(row.id, p); } catch (e) { setV(centavosToInput(row.price)); notify((e as Error).message); }
	};
	return <Field label="Price ₱" value={v} onChangeText={setV} onBlur={commit} onSubmitEditing={commit} keyboardType="decimal-pad" editable={!closed} />;
}

export default function MenuBuilder() {
	const { id } = useLocalSearchParams<{ id: string }>();
	const { data: menus } = useLiveQuery(menusQuery());
	const menu = menus.find((m) => m.id === id);
	const { data: items } = useLiveQuery(menuItemsQuery(id), [id]);
	const { data: dishes } = useLiveQuery(dishesQuery());
	const [q, setQ] = useState('');
	const show = useSnack((s) => s.show);
	const c = useColors();
	const onMenu = useMemo(() => new Set(items.map((i) => i.dish_id)), [items]);
	const available = dishes.filter((d) => !d.archived && !onMenu.has(d.id) && d.name.toLowerCase().includes(q.trim().toLowerCase()));

	if (!menu) return <Screen title="Menu"><Txt className="text-muted">This menu was deleted.</Txt></Screen>;

	const highlight = (rowId: string) => {
		try { toggleHighlight(rowId); } catch (e) { notify((e as Error).message); }
	};
	const closed = menu.status === 'closed';
	const remove = (row: MenuRow) => {
		try { removeMenuItem(row.id); } catch (e) { return notify((e as Error).message); }
		show(`${row.name} removed`, () => restoreMenuItem(row.id));
	};
	const orderCount = menuOrderCount(menu.id);
	const delBlock = menuDeleteBlock(menu, todayManila(), orderCount);
	const del = async () => {
		const also = orderCount ? ` Its ${orderCount} pre-order(s) will be cancelled.` : '';
		if (!(await confirm('Delete this menu?', `${shortDate(menu.delivery_date)} and its items will be removed.${also}`, 'Delete'))) return;
		try { deleteMenu(menu.id); router.back(); } catch (e) { notify((e as Error).message); }
	};

	return (
		<Screen title={shortDate(menu.delivery_date)}
			footer={<Button label="Preview and share" icon={Images} disabled={!items.length}
				onPress={() => router.push({ pathname: '/(main)/menu/[id]/preview', params: { id } })} />}>
			{closed ? <Card className="flex-row items-center gap-2 bg-warning-tint border-warning"><Lock size={20} color={c.warning} /><Txt className="flex-1 text-warning-ink">Day ended. Items and prices are locked; bayad still works.</Txt></Card> : null}
			{/* Posting is explicit (decided 2026-12-08): Mom marks it after posting on Facebook; Undo only before prepared counts. */}
			{menu.status === 'draft' ? (
				<Card className="gap-2 bg-warning-tint border-warning">
					<Txt className="text-warning-ink">Not posted yet. After posting it on Facebook, mark it here.</Txt>
					<Button icon={Send} label="Mark as posted" onPress={() => updateMenu(menu.id, { status: 'posted' })} />
				</Card>
			) : (
				<Card className="flex-row items-center gap-2 bg-success-tint border-success">
					<CheckCircle2 size={22} color={c.success} />
					<Txt className="flex-1 text-success-ink">Posted</Txt>
					{menu.status === 'posted' ? <Button small variant="tertiary" icon={Undo2} label="Undo" onPress={() => updateMenu(menu.id, { status: 'draft' })} /> : null}
				</Card>
			)}
			<Button variant="secondary" icon={ClipboardList} label="Day summary" onPress={() => router.push({ pathname: '/(main)/menu/[id]/day', params: { id } })} />

			<SectionTitle right={<Txt variant="caption" className="text-muted">{items.filter((i) => i.is_highlight).length}/3 highlights</Txt>}>
				On this menu ({items.length})
			</SectionTitle>
			{items.length === 0 ? <Txt className="text-muted">Tap dishes below to add them.</Txt> : null}
			{items.map((row) => (
				<Card key={row.id} className="p-3 gap-2">
					<View className="flex-row items-center gap-3">
						<DishThumb path={row.photo_path} size={48} />
						<View className="flex-1">
							<Txt variant="heading" numberOfLines={1}>{row.name}</Txt>
							<Txt variant="caption" className="text-muted">{row.category_name}{row.price !== row.default_price ? ` · usual ${peso(row.default_price)}` : ''}</Txt>
						</View>
						<Pressable onPress={() => highlight(row.id)} accessibilityRole="switch" accessibilityLabel="Highlight" accessibilityState={{ checked: row.is_highlight }}
							className={`min-h-12 min-w-12 items-center justify-center rounded-input ${row.is_highlight ? 'bg-primary-tint' : ''}`}>
							<Star size={24} color={row.is_highlight ? c.primary : c.muted} fill={row.is_highlight ? c.primary : 'transparent'} strokeWidth={1.75} />
						</Pressable>
						<Pressable onPress={() => remove(row)} accessibilityRole="button" accessibilityLabel={`Remove ${row.name}`} className="min-h-12 min-w-12 items-center justify-center">
							<X size={24} color={c.muted} strokeWidth={1.75} />
						</Pressable>
					</View>
					<PriceInput key={row.price} row={row} closed={closed} />
				</Card>
			))}

			{closed ? null : <>
			<SectionTitle right={<Button small variant="tertiary" icon={Plus} label="New dish" onPress={() => router.push({ pathname: '/(main)/menu/[id]/new-dish', params: { id } })} />}>Add from glossary</SectionTitle>
			<Field label="Search" value={q} onChangeText={setQ} placeholder="Dish name" />
			{dishes.length === 0 ? <Button variant="secondary" label="Add dishes to the glossary" onPress={() => router.push('/(main)/more/glossary/new')} /> : null}
			{available.map((d) => (
				<Card key={d.id} onPress={() => addDishToMenu(menu.id, d.id)} className="p-3">
					<View className="flex-row items-center gap-3">
						<DishThumb path={d.photo_path} size={40} />
						<Txt className="flex-1" numberOfLines={1}>{d.name}</Txt>
						<Money>{peso(d.default_price)}</Money>
						<Plus size={22} color={c.primary} strokeWidth={1.75} />
					</View>
				</Card>
			))}
			</>}
			{delBlock ? <Txt variant="caption" className="text-muted mt-6">{delBlock}</Txt> : <Button variant="destructive" icon={Trash2} label="Delete menu" onPress={del} className="mt-6" />}
		</Screen>
	);
}
