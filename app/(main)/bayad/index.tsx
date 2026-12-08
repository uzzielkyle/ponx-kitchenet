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

interface Row { key: string; at: string; who: string; amount: number; detail: string; kind: 'bayad' | 'utang'; voided: boolean; credit?: boolean; open: () => void }

/** Benta tab: the active menu's day only (decided 2026-12-08). Other days: Menu → Day summary. */
export default function Benta() {
	const { data: menus } = useLiveQuery(menusQuery());
	const menu = activeMenu(menus, todayManila());
	if (!menu) return <Screen title="Benta"><EmptyState icon={HandCoins} text="No open menu. Past days are in Menu → Day summary." /></Screen>;
	return <Screen title={`Benta · ${shortDate(menu.delivery_date)}`}><BentaBody menu={menu} bayadPath="/(main)/bayad/[id]" orderPath="/(main)/orders/[id]" /></Screen>;
}

/** One day's money in time order: each bayad received that day and each delivered order of the menu left (partly) unpaid. */
export function BentaBody({ menu, bayadPath, orderPath }: { menu: Menu; bayadPath: '/(main)/bayad/[id]' | '/(main)/menu/bayad/[id]'; orderPath: OrderPath }) {
	const { payments, corrections, menuOf, ledgers, input, customers } = useLedger();
	const { data: fields } = useLiveQuery(fieldDevicesQuery());
	const pm = usePayMethods();
	const me = getSetting('device_id');
	const phone = (d: string) => (d === me ? 'Main' : fields.find((f) => f.id === d)?.label ?? 'Field');
	const voided = new Set(corrections.filter((c) => c.kind === 'void' && c.target_table === 'payments').map((c) => c.target_id));

	// The day's bayad (same rule as Day summary): money that came in that day, whichever order it paid (decided 2026-12-08).
	const pays = payments.filter(({ payment: p }) => toManilaInput(p.paid_at).slice(0, 10) === menu.delivery_date);
	const orderById = new Map(input.orders.map((o) => [o.id, o]));
	const all = [...ledgers.values()];
	const toCredit = (pid: string) => all.reduce((t, l) => t + (l.toCredit.get(pid) ?? 0), 0);
	const rows: Row[] = [
		...pays.map(({ payment: p, customer }): Row => ({
			key: p.id, at: p.paid_at, who: customer ?? '?', amount: p.amount, kind: 'bayad', voided: voided.has(p.id), credit: p.method === 'credit',
			detail: `${p.number} · ${pm.label(p.method)} · ${phone(p.origin_device_id)}${toCredit(p.id) ? ` · ${peso(toCredit(p.id))} to credit` : ''}`,
			open: () => router.push({ pathname: bayadPath, params: { id: p.id } }),
		})),
		...[...ledgers.values()].flatMap((l) => [...l.orders].filter(([oid, o]) => menuOf.get(oid) === menu.id && o.charge > o.paid).map(([oid, o]): Row => {
			const ord = orderById.get(oid);
			return {
				key: oid, at: ord?.at ?? '', who: customers.get(l.customerId)?.name ?? '?', amount: o.charge - o.paid, kind: 'utang', voided: false,
				detail: `${ord?.number ?? ''} · ${o.paid ? `partly paid, ${peso(o.paid)} in` : 'not paid'}`,
				open: () => router.push({ pathname: orderPath, params: { id: oid, menuId: menu.id } }),
			};
		})),
	].sort((a, b) => a.at.localeCompare(b.at));

	const counted = pays.filter(({ payment: p }) => !voided.has(p.id) && p.method !== 'credit').map((x) => x.payment); // credit used is not money in
	const byMethod = new Map<string, number>();
	for (const p of counted) byMethod.set(p.method, (byMethod.get(p.method) ?? 0) + p.amount);
	const collected = counted.reduce((t, p) => t + p.amount, 0);
	const utang = rows.filter((r) => r.kind === 'utang').reduce((t, r) => t + r.amount, 0);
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
			{rows.length === 0 ? <EmptyState icon={HandCoins} text="Nothing yet for this menu. Bayad and unpaid deliveries show here." /> : null}
			{rows.map((r) => (
				<Card key={r.key} onPress={r.open} className="p-3">
					<View className="flex-row justify-between items-center gap-2">
						<Txt variant="heading" className={`flex-1 ${r.voided ? 'line-through text-muted' : ''}`} numberOfLines={1}>{r.who}</Txt>
						<Money className={r.kind === 'utang' ? 'text-danger-ink' : r.credit ? 'text-muted' : 'text-success-ink'}>{r.kind === 'utang' ? `utang ${peso(r.amount)}` : r.credit ? `${peso(r.amount)} from credit` : `+${peso(r.amount)}`}</Money>
					</View>
					<Txt variant="caption" className="text-muted">{toManilaInput(r.at).slice(11)} · {r.detail}{r.voided ? ' · Voided' : ''}</Txt>
				</Card>
			))}
		</>
	);
}
