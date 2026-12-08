import { View } from 'react-native';
import { useLiveQuery } from '@/ui/useLive';
import { router } from 'expo-router';
import { HandCoins } from 'lucide-react-native';
import { Screen } from '@/ui/Screen';
import { Txt, Money } from '@/ui/Txt';
import { Card, EmptyState } from '@/ui/bits';
import { useLedger } from '@/ui/useLedger';
import { usePayMethods } from '@/ui/usePayMethods';
import { peso } from '@/domain/money';
import { toManilaInput } from '@/domain/dates';
import { MenuPicker } from '@/ui/MenuPicker';
import { usePickedMenu } from '@/state/menuPick';
import { menusQuery } from '@/db/repos/menus';
import { fieldDevicesQuery } from '@/db/repos/capacity';
import { getSetting } from '@/db/repos/settings';

interface Row { key: string; at: string; who: string; amount: number; detail: string; kind: 'bayad' | 'utang'; voided: boolean; credit?: boolean; open: () => void }

/** Benta: one menu's money in time order — each bayad received and each delivered order left (partly) unpaid. Histories live in More → Customers. */
export default function Benta() {
	const { payments, corrections, menuOf, ledgers, input, customers } = useLedger();
	const { data: menus } = useLiveQuery(menusQuery());
	const { data: fields } = useLiveQuery(fieldDevicesQuery());
	const menu = usePickedMenu(menus);
	const pm = usePayMethods();
	const me = getSetting('device_id');
	const phone = (d: string) => (d === me ? 'Main' : fields.find((f) => f.id === d)?.label ?? 'Field');
	const voided = new Set(corrections.filter((c) => c.kind === 'void' && c.target_table === 'payments').map((c) => c.target_id));

	// A menu's bayad (same rule as Day summary): paid on its delivery date, or paid later for one of its orders.
	const pays = payments.filter(({ payment: p }) => !menu || toManilaInput(p.paid_at).slice(0, 10) === menu.delivery_date || (!!p.order_id && menuOf.get(p.order_id) === menu.id));
	const orderById = new Map(input.orders.map((o) => [o.id, o]));
	const all = [...ledgers.values()];
	const toCredit = (pid: string) => all.reduce((t, l) => t + (l.toCredit.get(pid) ?? 0), 0);
	const rows: Row[] = [
		...pays.map(({ payment: p, customer }): Row => ({
			key: p.id, at: p.paid_at, who: customer ?? '?', amount: p.amount, kind: 'bayad', voided: voided.has(p.id), credit: p.method === 'credit',
			detail: `${p.number} · ${pm.label(p.method)} · ${phone(p.origin_device_id)}${toCredit(p.id) ? ` · ${peso(toCredit(p.id))} to credit` : ''}`,
			open: () => router.push({ pathname: '/(main)/bayad/[id]', params: { id: p.id } }),
		})),
		...[...ledgers.values()].flatMap((l) => [...l.orders].filter(([oid, o]) => menuOf.get(oid) === menu?.id && o.charge > o.paid).map(([oid, o]): Row => {
			const ord = orderById.get(oid);
			return {
				key: oid, at: ord?.at ?? '', who: customers.get(l.customerId)?.name ?? '?', amount: o.charge - o.paid, kind: 'utang', voided: false,
				detail: `${ord?.number ?? ''} · ${o.paid ? `partly paid, ${peso(o.paid)} in` : 'not paid'}`,
				open: () => router.push({ pathname: '/(main)/orders/[id]', params: { id: oid, menuId: menu?.id ?? '' } }),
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
	const creditUsed = all.flatMap((l) => l.allocs).filter((a) => a.credit && menuOf.get(a.orderId) === menu?.id).reduce((t, a) => t + a.amount, 0);

	return (
		<Screen title="Benta">
			<MenuPicker menus={menus} current={menu} />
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
		</Screen>
	);
}
