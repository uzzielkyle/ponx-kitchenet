import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { useLiveQuery } from '@/ui/useLive';
import { Screen } from '@/ui/Screen';
import { Money, Txt } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Card, Choices, Field, SectionTitle } from '@/ui/bits';
import { OrdersBody } from '../../orders/index';
import { BentaBody } from '../../bayad/index';
import { AuditBody } from '../../more/audit';
import { useLedger } from '@/ui/useLedger';
import { useSnack } from '@/ui/snackbar';
import { closeMenu, menuItemsQuery, menusQuery, reopenMenu } from '@/db/repos/menus';
import { groupOrders, orderRowsQuery } from '@/db/repos/orders';
import { deliveryEventsQuery } from '@/db/repos/field';
import { fieldDevicesQuery } from '@/db/repos/capacity';
import { usePayMethods } from '@/ui/usePayMethods';
import { getSetting } from '@/db/repos/settings';
import { daySummary, type DayOrder } from '@/domain/ledger/day';
import { peso, shortDate } from '@/domain/money';
import { toManilaInput } from '@/domain/dates';
import { checkPin } from '@/domain/pin';
import { confirm, notify } from '@/platform/dialog';

const Row = ({ label, value }: { label: string; value: number }) => (
	<View className="flex-row justify-between"><Txt>{label}</Txt><Money>{peso(value)}</Money></View>
);
const Names = ({ title, list }: { title: string; list: DayOrder[] }) => (
	<Card className="gap-1">
		<Txt variant="heading">{title} ({list.length})</Txt>
		{list.length ? <Txt className="text-muted">{list.map((o) => o.customer).join(', ')}</Txt> : null}
	</Card>
);

/** Main: one menu's day, every phone separately. End day closes the menu; late Field syncs still update this page. */
export default function DaySummary() {
	const { id } = useLocalSearchParams<{ id: string }>();
	const { data: menus } = useLiveQuery(menusQuery());
	const { data: items } = useLiveQuery(menuItemsQuery(id), [id]);
	const { data: rows } = useLiveQuery(orderRowsQuery(id), [id]);
	const { data: events } = useLiveQuery(deliveryEventsQuery());
	const { data: fields } = useLiveQuery(fieldDevicesQuery());
	const { payments, corrections, ledgers } = useLedger();
	const [pin, setPin] = useState('');
	const [part, setPart] = useState<'summary' | 'orders' | 'benta' | 'audit'>('summary');
	const show = useSnack((s) => s.show);
	const pm = usePayMethods();
	const menu = menus.find((m) => m.id === id);
	const me = getSetting('device_id') ?? '';

	const s = useMemo(() => {
		if (!menu) return null;
		const voided = new Set(corrections.filter((c) => c.kind === 'void').map((c) => `${c.target_table}:${c.target_id}`));
		const marked = new Set(events.map((e) => e.order_id));
		const unpaid = new Map<string, number>();
		for (const l of ledgers.values()) for (const [oid, p] of l.orders) unpaid.set(oid, p.charge - p.paid);
		return daySummary({
			date: menu.delivery_date,
			items: items.map((i) => ({ id: i.id, name: i.name, prepared: i.capacity })),
			orders: groupOrders(rows).filter((v) => !voided.has(`orders:${v.order.id}`)).map((v) => ({
				id: v.order.id, number: v.order.number, customer: v.customer, device: v.order.origin_device_id, source: v.order.source,
				cancelled: v.order.status === 'cancelled', delivered: v.order.status === 'delivered' || marked.has(v.order.id),
				lines: v.lines.filter((l) => !voided.has(`order_lines:${l.id}`)).map((l) => ({ menuItemId: l.menu_item_id, qty: l.qty, filled: l.filled_qty, unitPrice: l.unit_price })),
			})),
			payments: payments.map((p) => p.payment).filter((p) => !voided.has(`payments:${p.id}`))
				.map((p) => ({ id: p.id, device: p.origin_device_id, method: p.method, amount: p.amount, day: toManilaInput(p.paid_at).slice(0, 10), orderId: p.order_id })),
			unpaid,
		});
	}, [menu, items, rows, events, payments, corrections, ledgers]);

	if (!menu || !s) return <Screen title="Day summary"><Txt className="text-muted">This menu was deleted.</Txt></Screen>;
	const closed = menu.status === 'closed';
	const label = (d: string) => (d === me ? 'Main (this phone)' : fields.find((f) => f.id === d)?.label ?? 'Field phone');
	const end = async () => {
		if (await confirm('End day?', 'No new orders or item/price changes after this. Bayad still works, and late Field syncs still land here. You can reopen with your PIN.', 'End day')) {
			try { closeMenu(menu.id); show('Day ended'); } catch (e) { notify((e as Error).message); }
		}
	};
	const reopen = () => {
		if (!checkPin(pin, getSetting('pin_hash'))) return notify('Wrong PIN');
		reopenMenu(menu.id); setPin(''); show('Day reopened');
	};
	const utangTotal = s.utang.reduce((t, u) => t + u.amount, 0);

	return (
		<Screen title={`Day · ${shortDate(menu.delivery_date)}`} footer={closed ? undefined : <Button label={s.undelivered.length ? `Deliver or cancel ${s.undelivered.length} order(s) first` : 'End day'} disabled={s.undelivered.length > 0} onPress={end} />}>
			{closed ? (
				<Card className="gap-2 bg-warning-tint border-warning">
					<Txt className="text-warning-ink">Day ended. Late Field syncs still update these numbers.</Txt>
					<Field label="PIN to reopen" value={pin} onChangeText={setPin} keyboardType="number-pad" secureTextEntry maxLength={6} />
					<Button variant="secondary" label="Reopen day" onPress={reopen} disabled={pin.length < 4} />
				</Card>
			) : null}
			{/* Everything about this day in one place (decided 2026-12-08); the tabs show only the active menu. */}
			<Choices value={part} onChange={setPart} options={[{ value: 'summary', label: 'Summary' }, { value: 'orders', label: 'Orders' }, { value: 'benta', label: 'Benta' }, { value: 'audit', label: 'Audit' }]} />
			{part === 'orders' ? <OrdersBody menuId={menu.id} path="/(main)/menu/order/[id]" /> : null}
			{part === 'benta' ? <BentaBody menu={menu} bayadPath="/(main)/menu/bayad/[id]" orderPath="/(main)/menu/order/[id]" /> : null}
			{part === 'audit' ? <AuditBody menu={menu} /> : null}
			{part === 'summary' ? <>
			<SectionTitle>Sales and bayad by phone</SectionTitle>
			{s.byDevice.size === 0 ? <Txt className="text-muted">Nothing yet.</Txt> : [...s.byDevice].map(([d, v]) => (
				<Card key={d} className="gap-1">
					<Txt variant="heading">{label(d)}</Txt>
					{v.preorders ? <Row label="Pre-orders delivered" value={v.preorders} /> : null}
					{v.walkins ? <Row label="Walk-in sales" value={v.walkins} /> : null}
					{[...v.byMethod].map(([m, amt]) => <Row key={m} label={`Collected · ${pm.label(m)}`} value={amt} />)}
					<View className="flex-row justify-between border-t border-border pt-1"><Txt variant="heading">Collected</Txt><Money>{peso(v.collected)}</Money></View>
				</Card>
			))}
			<SectionTitle>Prepared vs sold</SectionTitle>
			{s.dishes.map((d) => (
				<Card key={d.name} className="flex-row justify-between items-center">
					<Txt variant="heading" className="flex-1">{d.name}</Txt>
					<Txt style={{ fontVariant: ['tabular-nums'] }} className={d.prepared !== null && d.sold > d.prepared ? 'text-warning-ink' : ''}>
						{d.sold} sold{d.prepared === null ? '' : ` of ${d.prepared} · ${d.sold > d.prepared ? `${d.sold - d.prepared} over` : `${d.prepared - d.sold} left`}`}
					</Txt>
				</Card>
			))}
			<SectionTitle>Deliveries</SectionTitle>
			<Names title="Delivered" list={s.delivered} />
			<Names title="Not delivered" list={s.undelivered} />
			<Names title="Cancelled" list={s.cancelled} />
			<SectionTitle>Utang added</SectionTitle>
			<Card className="gap-1">
				{s.utang.map((u) => <Row key={u.customer} label={u.customer} value={u.amount} />)}
				<View className="flex-row justify-between border-t border-border pt-1"><Txt variant="heading">Total</Txt><Money>{peso(utangTotal)}</Money></View>
			</Card>
			</> : null}
		</Screen>
	);
}
