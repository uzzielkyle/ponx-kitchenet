import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useLiveQuery } from '@/ui/useLive';
import { ChefHat, ChevronDown, ChevronUp, ClipboardList, Plus } from 'lucide-react-native';
import { Screen } from '@/ui/Screen';
import { Txt, Money } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Card, Chip, EmptyState } from '@/ui/bits';
import { MenuPicker } from '@/ui/MenuPicker';
import { menuItemsQuery, menusQuery } from '@/db/repos/menus';
import { groupOrders, orderRowsQuery } from '@/db/repos/orders';
import { deliveryEventsQuery } from '@/db/repos/field';
import { customersQuery } from '@/db/repos/customers';
import { hasKulang, lineCharge } from '@/domain/ledger';
import { usePickedMenu } from '@/state/menuPick';
import { peso, shortDate } from '@/domain/money';
import { activeMenu, todayManila, toManilaInput } from '@/domain/dates';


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
	const { data: people } = useLiveQuery(customersQuery());
	const addr = useMemo(() => new Map(people.map((p) => [p.id, p.address])), [people]);
	const [showCancelled, setShowCancelled] = useState(false);
	const active = activeMenu(menus, todayManila());
	const isActive = !!menu && menu.id === active?.id;

	if (!menu) return <Screen title="Orders"><EmptyState icon={ClipboardList} text="Make a menu first, then take orders against it." action="Go to Menu" onAction={() => router.navigate('/(main)/menu')} /></Screen>;
	// Short orders first so Mom handles kulang from here.
	const open = list.filter((o) => o.order.status !== 'cancelled').sort((a, b) => Number(hasKulang(b.lines)) - Number(hasKulang(a.lines)));
	const short = open.filter((o) => hasKulang(o.lines)).length;
	const cancelled = list.filter((o) => o.order.status === 'cancelled');
	return (
		<Screen title="Orders"
			footer={<Button label={menu.status === 'closed' ? 'Day ended · no new orders' : !isActive ? `New orders: ${active ? shortDate(active.delivery_date) : 'no active'} menu only` : 'New order'} icon={Plus} disabled={!items.length || !isActive} onPress={() => router.push({ pathname: '/(main)/orders/[id]', params: { id: 'new', menuId } })} />}>
			<MenuPicker menus={menus} current={menu} />
			<View className="flex-row items-center justify-between">
				<Txt variant="heading">{shortDate(menu.delivery_date)} · {open.length} {open.length === 1 ? 'order' : 'orders'}</Txt>
				{short ? <Chip status="kulang" label={`${short} kulang`} /> : null}
			</View>
			<Button variant="secondary" icon={ChefHat} label={isActive ? 'Prepared count' : 'Prepared count (active menu only)'} disabled={!isActive} onPress={() => router.push({ pathname: '/(main)/orders/cooked', params: { menuId } })} />
			{list.length === 0 ? <EmptyState icon={ClipboardList} text="No orders yet. Add one as Messenger orders come in." /> : null}
			{[...open, ...(showCancelled ? cancelled : [])].map((o, i) => {
				const total = o.lines.reduce((s, l) => s + lineCharge(l), 0);
				return (
					<View key={o.order.id} className="gap-3">
					{i === open.length ? <Txt variant="label" className="text-muted">Cancelled orders</Txt> : null}
					<Card onPress={() => router.push({ pathname: '/(main)/orders/[id]', params: { id: o.order.id, menuId } })} className="gap-1">
						<View className="flex-row justify-between items-center gap-2">
							<Txt variant="heading" className="flex-1" numberOfLines={1}>{o.customer}</Txt>
							<Money>{peso(total)}</Money>
						</View>
						{o.order.customer_id && addr.get(o.order.customer_id) ? <Txt variant="caption" className="text-muted" numberOfLines={1}>{addr.get(o.order.customer_id)}</Txt> : null}
						<Txt variant="caption" className="text-muted">{o.order.number} · {toManilaInput(o.order.received_at).slice(11)}{o.order.status !== 'open' ? ` · ${o.order.status === 'cancelled' ? 'Cancelled' : 'Delivered'}` : deliveredByField.has(o.order.id) ? ' · Delivered (Field)' : ''}</Txt>
						<Txt className={o.order.status === 'cancelled' ? 'text-muted line-through' : ''}>
							{o.lines.filter((l) => l.resolution !== 'removed' && (l.filled_qty ?? l.qty) !== 0).map((l) => `${l.filled_qty ?? l.qty}× ${names.get(l.menu_item_id) ?? '?'}`).join(', ')}
						</Txt>
						{o.order.status !== 'cancelled' && hasKulang(o.lines) ? <Chip status="kulang" /> : null}
					</Card>
					</View>
				);
			})}
			{cancelled.length ? (
				<Button variant="tertiary" icon={showCancelled ? ChevronUp : ChevronDown} label={showCancelled ? 'Hide cancelled' : `Cancelled (${cancelled.length})`} onPress={() => setShowCancelled(!showCancelled)} />
			) : null}
		</Screen>
	);
}
