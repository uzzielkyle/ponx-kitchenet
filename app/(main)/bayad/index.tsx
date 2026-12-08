import { View } from 'react-native';
import { useLiveQuery } from '@/ui/useLive';
import { router } from 'expo-router';
import { HandCoins } from 'lucide-react-native';
import { Screen } from '@/ui/Screen';
import { Txt, Money } from '@/ui/Txt';
import { Card, EmptyState } from '@/ui/bits';
import { useLedger } from '@/ui/useLedger';
import { usePayMethods } from '@/ui/usePayMethods';
import { peso, shortDate } from '@/domain/money';
import { activeMenu, todayManila, toManilaInput } from '@/domain/dates';
import { menusQuery, type Menu } from '@/db/repos/menus';
import type { OrderPath } from '../orders/index';
import { fieldDevicesQuery } from '@/db/repos/capacity';
import { getSetting } from '@/db/repos/settings';
import { groupOrders, orderRowsQuery, setOrderStatus } from '@/db/repos/orders';
import { deliveryEventsQuery } from '@/db/repos/field';
import { discardDelivery, discardOrder, discardPayments } from '@/db/repos/undo';
import { editPayment } from '@/db/repos/payments';
import { lineCharge } from '@/domain/ledger';
import { bentaLedger } from '@/domain/ledger/benta';
import { BentaLedger, type LedgerItem } from '@/ui/BentaLedger';

/** Benta tab: the active menu's day only (decided 2026-12-08). Other days: Menu → Day summary. */
export default function Benta() {
	const { data: menus } = useLiveQuery(menusQuery());
	const menu = activeMenu(menus, todayManila());
	if (!menu) return <Screen title="Benta"><EmptyState icon={HandCoins} text="No open menu. Past days are in Menu → Day summary." /></Screen>;
	return <Screen title={`Benta · ${shortDate(menu.delivery_date)}`}><BentaBody menu={menu} bayadPath="/(main)/bayad/[id]" orderPath="/(main)/orders/[id]" /></Screen>;
}

/** One day as a numbered ledger: walk-ins, deliveries, bayad and credit from every phone, with the day's totals. */
export function BentaBody({ menu, bayadPath, orderPath }: { menu: Menu; bayadPath: '/(main)/bayad/[id]' | '/(main)/menu/bayad/[id]'; orderPath: OrderPath }) {
	const salePath = bayadPath === '/(main)/bayad/[id]' ? '/(main)/bayad/sale/[id]' as const : '/(main)/menu/sale/[id]' as const;
	const { payments, corrections, menuOf, ledgers } = useLedger();
	const { data: fields } = useLiveQuery(fieldDevicesQuery());
	const pm = usePayMethods();
	const me = getSetting('device_id');
	const phone = (d: string) => (d === me ? 'Main' : fields.find((f) => f.id === d)?.label ?? 'Field');
	const voided = new Set(corrections.filter((c) => c.kind === 'void' && c.target_table === 'payments').map((c) => c.target_id));

	// The day's bayad (same rule as Day summary): money that came in that day, whichever order it paid (decided 2026-12-08).
	const pays = payments.filter(({ payment: p }) => toManilaInput(p.paid_at).slice(0, 10) === menu.delivery_date);
	const all = [...ledgers.values()];
	const toCredit = (pid: string) => all.reduce((t, l) => t + (l.toCredit.get(pid) ?? 0), 0);
	// Ledger (decided 2026-12-08): every phone's lines for the day; Main undoes its own, Field lines are rejected in Audit.
	const { data: orderRows } = useLiveQuery(orderRowsQuery(menu.id), [menu.id]);
	const { data: events } = useLiveQuery(deliveryEventsQuery());
	const voidedOrders = new Set(corrections.filter((c) => c.kind === 'void' && c.target_table === 'orders').map((c) => c.target_id));
	const menuOrders = groupOrders(orderRows).filter((o) => o.order.status !== 'cancelled' && !voidedOrders.has(o.order.id));
	const total = (o: (typeof menuOrders)[number]) => o.lines.reduce((t, l) => t + lineCharge(l), 0);
	const payOf = (oid: string) => all.find((l) => l.orders.has(oid))?.orders.get(oid);
	const evOf = new Map(events.map((e) => [e.order_id, e]));
	const live = pays.filter(({ payment: p }) => !voided.has(p.id));
	const lines = bentaLedger(
		menuOrders.filter((o) => o.order.source === 'walkin').map((o) => ({ id: o.order.id, number: o.order.number, device: o.order.origin_device_id, at: o.order.received_at, customer: o.customer, total: total(o) })),
		menuOrders.filter((o) => o.order.source === 'online' && (o.order.status === 'delivered' || evOf.has(o.order.id))).map((o) => {
			const e = o.order.status === 'delivered' ? undefined : evOf.get(o.order.id);
			return { id: e?.id ?? o.order.id, orderId: o.order.id, number: o.order.number, device: e?.field_id ?? me ?? '', at: e?.at ?? o.order.updated_at, customer: o.customer, total: total(o) };
		}),
		live.map(({ payment: p, customer }) => ({ id: p.id, number: p.number, device: p.origin_device_id, at: p.paid_at, customer: customer ?? '?', amount: p.amount, method: p.method, orderId: p.order_id, toCredit: toCredit(p.id) })),
	);
	// Edit or undo until End day (decided 2026-12-08); Field lines too (void correction + Main's own corrected row).
	const closed = menu.status === 'closed';
	const lock = closed ? 'Day ended: reopen the day to change it.' : undefined;
	const payOptions = [...pm.options, { value: 'credit', label: 'Credit' }];
	const fieldNote = (d: string) => (d === me ? [] : [`From ${phone(d)}'s phone: Main's fix is saved as a correction.`]);
	const openOrder = (id: string) => ({ label: 'Open order', run: () => router.push({ pathname: orderPath, params: { id, menuId: menu.id } }) });
	const items: LedgerItem[] = lines.map((l): LedgerItem => {
		const by = phone(l.device);
		if (l.kind === 'walkin') {
			const due = Math.max(0, l.amount - (payOf(l.key)?.paid ?? 0));
			return { line: l, sub: `${l.walkin.number} · ${by} · ${due ? `utang ${peso(due)}` : 'paid'}`, tone: due ? 'due' : 'ok',
				details: [`Walk-in sale ${l.walkin.number} by ${by}`, ...l.paidAtSale.map((p) => `Paid ${peso(p.amount)} · ${pm.label(p.method)}`), ...fieldNote(l.device)], lock,
				undo: closed ? undefined : { what: `The sale ${l.walkin.number} and its bayad`, run: () => discardOrder(l.key) },
				edit: closed ? undefined : () => router.push({ pathname: salePath, params: { id: l.key } }) };
		}
		if (l.kind === 'delivery') {
			const due = Math.max(0, l.amount - (payOf(l.delivery.orderId)?.paid ?? 0));
			return { line: l, sub: `${l.delivery.number} · delivered by ${by} · ${due ? `not paid ${peso(due)}` : 'paid'}`, tone: due ? 'due' : 'ok',
				details: [`Pre-order ${l.delivery.number}`, ...fieldNote(l.device)], open: openOrder(l.delivery.orderId), lock,
				undo: closed ? undefined : { what: `The delivered mark on ${l.delivery.number} (the order goes back to not delivered)`, run: () => (l.key === l.delivery.orderId ? setOrderStatus(l.key, 'open') : discardDelivery(l.key)) } };
		}
		return { line: l, sub: `${l.pay.number} · ${pm.label(l.pay.method)} · ${by}${l.pay.toCredit && l.kind === 'bayad' ? ` · ${peso(l.pay.toCredit)} to credit` : ''}`, tone: l.pay.method === 'credit' ? 'muted' : 'ok',
			details: [l.pay.method === 'credit' ? 'Paid from credit: not new money' : `Bayad ${l.pay.number}`, ...fieldNote(l.device)], lock, open: { label: 'Open bayad', run: () => router.push({ pathname: bayadPath, params: { id: l.key } }) },
			undo: closed ? undefined : { what: `Bayad ${l.pay.number} · ${peso(l.amount)}`, run: () => discardPayments([l.key]) },
			payEdit: closed ? undefined : { initial: { amount: l.amount, method: l.pay.method, customer: l.pay.customer }, options: l.pay.orderId ? payOptions : pm.options, save: (v) => editPayment(l.key, v) } };
	});

	const counted = pays.filter(({ payment: p }) => !voided.has(p.id) && p.method !== 'credit').map((x) => x.payment); // credit used is not money in
	const byMethod = new Map<string, number>();
	for (const p of counted) byMethod.set(p.method, (byMethod.get(p.method) ?? 0) + p.amount);
	const collected = counted.reduce((t, p) => t + p.amount, 0);
	const utang = all.flatMap((l) => [...l.orders]).filter(([oid]) => menuOf.get(oid) === menu.id).reduce((t, [, o]) => t + Math.max(0, o.charge - o.paid), 0);
	const intoCredit = counted.reduce((t, p) => t + toCredit(p.id), 0);
	// This menu's orders paid with money that came in before them (advance or opening credit).
	const creditUsed = all.flatMap((l) => l.allocs).filter((a) => a.credit && menuOf.get(a.orderId) === menu.id).reduce((t, a) => t + a.amount, 0);

	return (
		<>
			<Card className="gap-1">
				{[...byMethod].map(([m, v]) => <View key={m} className="flex-row justify-between"><Txt>{pm.label(m)}</Txt><Money>{peso(v)}</Money></View>)}
				<View className="flex-row justify-between border-t border-border pt-1"><Txt variant="heading">Collected</Txt><Money className="text-success-ink">{peso(collected)}</Money></View>
				{intoCredit ? <View className="flex-row justify-between"><Txt>of which went to credit</Txt><Money>{peso(intoCredit)}</Money></View> : null}
				{creditUsed ? <View className="flex-row justify-between"><Txt>Paid from credit</Txt><Money>{peso(creditUsed)}</Money></View> : null}
				<View className="flex-row justify-between"><Txt variant="heading">Utang added</Txt><Money className="text-danger-ink">{peso(utang)}</Money></View>
			</Card>
			{items.length === 0 ? <EmptyState icon={HandCoins} text="Nothing yet for this day." /> : <Txt variant="caption" className="text-muted">Tap a line to see it or undo it.</Txt>}
			<BentaLedger items={items} />
		</>
	);
}
