import { useState } from 'react';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Wallet } from 'lucide-react-native';
import { Screen } from '@/ui/Screen';
import { Txt, Money } from '@/ui/Txt';
import { Card, Chip, EmptyState, Field, Segmented } from '@/ui/bits';
import { useLedger } from '@/ui/useLedger';
import { utangList, type CustomerLedger } from '@/domain/ledger';
import { peso, shortDate } from '@/domain/money';
import { daysBetween, todayManila } from '@/domain/dates';
import { normalizeName } from '@/domain/names';
import { MenuPicker } from '@/ui/MenuPicker';
import { usePickedMenu } from '@/state/menuPick';
import { menusQuery } from '@/db/repos/menus';

export default function Utang() {
	const { ledgers, customers, menuOf } = useLedger();
	const { data: menus } = useLiveQuery(menusQuery());
	const menu = usePickedMenu(menus);
	const [view, setView] = useState<'utang' | 'menu' | 'all'>('utang');
	const [q, setQ] = useState('');
	const needle = normalizeName(q);
	// "This menu": what is still unpaid from that menu's delivered orders.
	const owedOn = (l: CustomerLedger) => [...l.orders].filter(([id]) => menuOf.get(id) === menu?.id).reduce((t, [, o]) => t + o.charge - o.paid, 0);
	const amount = (l: CustomerLedger) => (view === 'menu' ? owedOn(l) : l.balance);
	const base = view === 'utang' ? utangList(ledgers)
		: view === 'menu' ? [...ledgers.values()].filter((l) => owedOn(l) > 0).sort((a, b) => owedOn(b) - owedOn(a))
			: [...ledgers.values()].sort((a, b) => (customers.get(a.customerId)?.name ?? '').localeCompare(customers.get(b.customerId)?.name ?? ''));
	const list = base.filter((l) => !needle || (customers.get(l.customerId)?.name_normalized ?? '').includes(needle));
	const total = view === 'menu' ? base.reduce((s, l) => s + owedOn(l), 0) : utangList(ledgers).reduce((s, l) => s + l.balance, 0);
	return (
		<Screen title="Utang">
			<Card className="bg-danger-tint border-danger">
				<Txt variant="caption" className="text-danger-ink">{view === 'menu' && menu ? `Unpaid from ${shortDate(menu.delivery_date)}` : 'Total utang'}</Txt>
				<Txt variant="display" className="text-danger-ink" style={{ fontVariant: ['tabular-nums'] }}>{peso(total)}</Txt>
			</Card>
			<Segmented value={view} onChange={setView} options={[{ value: 'utang', label: 'All utang' }, { value: 'menu', label: 'This menu' }, { value: 'all', label: 'All customers' }]} />
			{view === 'menu' ? <MenuPicker menus={menus} current={menu} /> : null}
			<Field label="Search" value={q} onChangeText={setQ} placeholder="Name" />
			{list.length === 0 ? <EmptyState icon={Wallet} text={view === 'all' ? 'No customers yet.' : 'Walang utang. Everyone is paid up.'} /> : null}
			{list.map((l) => {
				const c = customers.get(l.customerId);
				const age = l.oldestUnpaidAt ? daysBetween(l.oldestUnpaidAt, todayManila()) : 0;
				return (
					<Card key={l.customerId} onPress={() => router.push({ pathname: '/(main)/utang/[id]', params: { id: l.customerId } })} className="p-3 gap-1">
						<View className="flex-row justify-between items-center gap-2">
							<Txt variant="heading" className="flex-1" numberOfLines={1}>{c?.name ?? '?'}</Txt>
							<Money className={amount(l) > 0 ? 'text-danger-ink' : amount(l) < 0 ? 'text-success-ink' : ''}>{peso(Math.abs(amount(l)))}</Money>
						</View>
						<View className="flex-row items-center gap-2">
							<Chip status={l.balance > 0 ? ([...l.orders.values()].some((o) => o.status === 'partial') ? 'partial' : 'unpaid') : l.balance < 0 ? 'credit' : 'paid'} />
							{l.oldestUnpaidAt ? <Txt variant="caption" className="text-muted">since {shortDate(l.oldestUnpaidAt.slice(0, 10))} · {age} {age === 1 ? 'day' : 'days'}</Txt> : null}
						</View>
					</Card>
				);
			})}
		</Screen>
	);
}
