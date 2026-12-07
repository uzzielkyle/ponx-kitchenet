import { useMemo } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { ChefHat, ClipboardList, Plus } from 'lucide-react-native';
import { Screen } from '@/ui/Screen';
import { Txt, Money } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Card, Chip, EmptyState } from '@/ui/bits';
import { MenuPicker } from '@/ui/MenuPicker';
import { menuItemsQuery, menusQuery } from '@/db/repos/menus';
import { groupOrders, orderRowsQuery } from '@/db/repos/orders';
import { deliveryEventsQuery } from '@/db/repos/field';
import { hasKulang, lineCharge } from '@/domain/ledger';
import { usePickedMenu } from '@/state/menuPick';
import { peso, shortDate } from '@/domain/money';
import { toManilaInput } from '@/domain/dates';


export default function Orders() {
	const { data: menus } = useLiveQuery(menusQuery());
	const menu = usePickedMenu(menus);
	const menuId = menu?.id ?? '';
	const { data: rows } = useLiveQuery(orderRowsQuery(menuId), [menuId]);
	const { data: items } = useLiveQuery(menuItemsQuery(menuId), [menuId]);
	const { data: events } = useLiveQuery(deliveryEventsQuery());
	const deliveredByField = new Set(events.map((e) => e.order_id));
	const names = useMemo(() => new Map(items.map((i) => [i.id, i.name])), [items]);
	const list = useMemo(() => groupOrders(rows).filter((o) => o.order.source === 'online'), [rows]);

	if (!menu) return <Screen title="Orders"><EmptyState icon={ClipboardList} text="Make a menu first, then take orders against it." action="Go to Menu" onAction={() => router.navigate('/(main)/menu')} /></Screen>;
	const open = list.filter((o) => o.order.status !== 'cancelled');
	return (
		<Screen title="Orders"
			footer={<Button label="New order" icon={Plus} disabled={!items.length} onPress={() => router.push({ pathname: '/(main)/orders/[id]', params: { id: 'new', menuId } })} />}>
			<MenuPicker menus={menus} current={menu} />
			<View className="flex-row items-center justify-between">
				<Txt variant="heading">{shortDate(menu.delivery_date)} · {open.length} {open.length === 1 ? 'order' : 'orders'}</Txt>
			</View>
			<Button variant="secondary" icon={ChefHat} label="Demand and cooked count" onPress={() => router.push({ pathname: '/(main)/orders/cooked', params: { menuId } })} />
			{list.length === 0 ? <EmptyState icon={ClipboardList} text="No orders yet. Add one as Messenger orders come in." /> : null}
			{list.map((o) => {
				const total = o.lines.reduce((s, l) => s + lineCharge(l), 0);
				return (
					<Card key={o.order.id} onPress={() => router.push({ pathname: '/(main)/orders/[id]', params: { id: o.order.id, menuId } })} className="gap-1">
						<View className="flex-row justify-between items-center gap-2">
							<Txt variant="heading" className="flex-1" numberOfLines={1}>{o.customer}</Txt>
							<Money>{peso(total)}</Money>
						</View>
						<Txt variant="caption" className="text-muted">{o.order.number} · {toManilaInput(o.order.received_at).slice(11)}{o.order.status !== 'open' ? ` · ${o.order.status === 'cancelled' ? 'Cancelled' : 'Delivered'}` : deliveredByField.has(o.order.id) ? ' · Delivered (Field)' : ''}</Txt>
						<Txt className={o.order.status === 'cancelled' ? 'text-muted line-through' : ''}>
							{o.lines.filter((l) => l.resolution !== 'removed').map((l) => `${l.qty}× ${names.get(l.menu_item_id) ?? '?'}`).join(', ')}
						</Txt>
						{o.order.status !== 'cancelled' && hasKulang(o.lines) ? <Chip status="kulang" /> : null}
					</Card>
				);
			})}
		</Screen>
	);
}
