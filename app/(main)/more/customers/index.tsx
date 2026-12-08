import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useLiveQuery } from '@/ui/useLive';
import { Plus, Users } from 'lucide-react-native';
import { Screen } from '@/ui/Screen';
import { Txt, Money } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Card, EmptyState, Field, Segmented } from '@/ui/bits';
import { useLedger } from '@/ui/useLedger';
import { customersQuery } from '@/db/repos/customers';
import { peso } from '@/domain/money';
import { normalizeName } from '@/domain/names';

type View_ = 'all' | 'utang' | 'credit';

/** Every customer (even with no orders yet), with balance; add new ones and their old utang/credit here. */
export default function Customers() {
	const { data: people } = useLiveQuery(customersQuery());
	const { ledgers } = useLedger();
	const [view, setView] = useState<View_>('utang');
	const [q, setQ] = useState('');
	const needle = normalizeName(q);
	const bal = (id: string) => ledgers.get(id)?.balance ?? 0;
	const list = people
		.filter((p) => !needle || p.name_normalized.includes(needle))
		.filter((p) => view === 'all' || (view === 'utang' ? bal(p.id) > 0 : bal(p.id) < 0))
		.sort((a, b) => (view === 'all' ? 0 : Math.abs(bal(b.id)) - Math.abs(bal(a.id)))); // who owes most first
	const totalUtang = people.reduce((t, p) => t + Math.max(0, bal(p.id)), 0);
	const totalCredit = people.reduce((t, p) => t + Math.max(0, -bal(p.id)), 0);
	const open = (id: string) => router.push({ pathname: '/(main)/more/customers/history/[id]', params: { id } });
	return (
		<Screen title="Customers" footer={<Button label="Add customer" icon={Plus} onPress={() => router.push({ pathname: '/(main)/more/customers/[id]', params: { id: 'new' } })} />}>
			<View className="flex-row gap-2">
				{([
					['Customers', String(people.length), '', ''],
					['Utang', peso(totalUtang), 'bg-danger-tint border-danger', 'text-danger-ink'],
					['Credit', peso(totalCredit), 'bg-success-tint border-success', 'text-success-ink'],
				] as const).map(([label, value, box, ink]) => (
					<Card key={label} className={`flex-1 p-3 gap-1 ${box}`}>
						<Txt variant="caption" className={ink || 'text-muted'}>{label}</Txt>
						<Txt variant="heading" className={ink} style={{ fontVariant: ['tabular-nums'] }} numberOfLines={1} adjustsFontSizeToFit>{value}</Txt>
					</Card>
				))}
			</View>
			<Segmented value={view} onChange={setView} options={[{ value: 'all', label: 'All' }, { value: 'utang', label: 'With utang' }, { value: 'credit', label: 'With credit' }]} />
			<Field label="Search" value={q} onChangeText={setQ} placeholder="Name" />
			{list.length === 0 ? <EmptyState icon={Users} text={people.length ? 'No one matches.' : 'No customers yet. Add the ones with old utang or credit first.'} /> : null}
			{list.map((p) => {
				const b = bal(p.id);
				return (
					<Card key={p.id} onPress={() => open(p.id)} className="p-3">
						<View className="flex-row justify-between items-center gap-2">
							<View className="flex-1">
								<Txt variant="heading" numberOfLines={1}>{p.name}</Txt>
								{p.address || p.phone ? <Txt variant="caption" className="text-muted" numberOfLines={1}>{[p.address, p.phone].filter(Boolean).join(' · ')}</Txt> : null}
							</View>
							{b ? <View className="items-end">
								<Money className={b > 0 ? 'text-danger-ink' : 'text-success-ink'}>{peso(Math.abs(b))}</Money>
								<Txt variant="caption" className="text-muted">{b > 0 ? 'utang' : 'credit'}</Txt>
							</View> : <Txt variant="caption" className="text-muted">Paid up</Txt>}
						</View>
					</Card>
				);
			})}
		</Screen>
	);
}
