import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Wallet } from 'lucide-react-native';
import { Screen } from '@/ui/Screen';
import { Txt, Money } from '@/ui/Txt';
import { Card, Chip, EmptyState, Field, Segmented } from '@/ui/bits';
import { useLedger } from '@/ui/useLedger';
import { utangList } from '@/domain/ledger';
import { peso, shortDate } from '@/domain/money';
import { daysBetween, todayManila } from '@/domain/dates';
import { normalizeName } from '@/domain/names';

export default function Utang() {
	const { ledgers, customers } = useLedger();
	const [view, setView] = useState<'utang' | 'all'>('utang');
	const [q, setQ] = useState('');
	const needle = normalizeName(q);
	const list = (view === 'utang' ? utangList(ledgers) : [...ledgers.values()].sort((a, b) => (customers.get(a.customerId)?.name ?? '').localeCompare(customers.get(b.customerId)?.name ?? '')))
		.filter((l) => !needle || (customers.get(l.customerId)?.name_normalized ?? '').includes(needle));
	const total = utangList(ledgers).reduce((s, l) => s + l.balance, 0);
	return (
		<Screen title="Utang">
			<Card className="bg-danger-tint border-danger">
				<Txt variant="caption" className="text-danger-ink">Total utang</Txt>
				<Txt variant="display" className="text-danger-ink" style={{ fontVariant: ['tabular-nums'] }}>{peso(total)}</Txt>
			</Card>
			<Segmented value={view} onChange={setView} options={[{ value: 'utang', label: 'With utang' }, { value: 'all', label: 'All customers' }]} />
			<Field label="Search" value={q} onChangeText={setQ} placeholder="Name" />
			{list.length === 0 ? <EmptyState icon={Wallet} text={view === 'utang' ? 'Walang utang. Everyone is paid up.' : 'No customers yet.'} /> : null}
			{list.map((l) => {
				const c = customers.get(l.customerId);
				const age = l.oldestUnpaidAt ? daysBetween(l.oldestUnpaidAt, todayManila()) : 0;
				return (
					<Card key={l.customerId} onPress={() => router.push({ pathname: '/(main)/utang/[id]', params: { id: l.customerId } })} className="p-3 gap-1">
						<View className="flex-row justify-between items-center gap-2">
							<Txt variant="heading" className="flex-1" numberOfLines={1}>{c?.name ?? '?'}</Txt>
							<Money className={l.balance > 0 ? 'text-danger-ink' : l.balance < 0 ? 'text-success-ink' : ''}>{peso(Math.abs(l.balance))}</Money>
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
