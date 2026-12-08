import { useState } from 'react';
import { Linking, View } from 'react-native';
import { router } from 'expo-router';
import { Phone, Users } from 'lucide-react-native';
import { Screen } from '@/ui/Screen';
import { Money, Txt } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Card, EmptyState, Field, Segmented } from '@/ui/bits';
import { useLiveQuery } from '@/ui/useLive';
import { useFieldCustomerBalances } from '@/ui/useFieldBalances';
import { customersQuery } from '@/db/repos/customers';
import { normalizeName } from '@/domain/names';
import { peso } from '@/domain/money';
import { toManilaInput } from '@/domain/dates';

type View_ = 'all' | 'utang' | 'credit';

/** Field: customers with balance as of the last sync, minus bayad collected on this phone since. */
export default function FieldCustomers() {
	const { data: people } = useLiveQuery(customersQuery());
	const { snap, balance } = useFieldCustomerBalances();
	const [view, setView] = useState<View_>('all');
	const [q, setQ] = useState('');
	const needle = normalizeName(q);
	const bal = balance;
	const list = people
		.filter((p) => p.name !== 'Walk-in' && (!needle || p.name_normalized.includes(needle)))
		.filter((p) => view === 'all' || (view === 'utang' ? bal(p.id) > 0 : bal(p.id) < 0))
		.sort((a, b) => (view === 'all' ? a.name.localeCompare(b.name) : Math.abs(bal(b.id)) - Math.abs(bal(a.id))));
	return (
		<Screen title="Customers">
			<Txt variant="caption" className="text-muted">{snap.at ? `Balances: Main's at last sync ${toManilaInput(snap.at)}, plus sales and deliveries here since, minus bayad collected here.` : 'Sync with Main to see balances.'}</Txt>
			<Segmented value={view} onChange={setView} options={[{ value: 'all', label: 'All' }, { value: 'utang', label: 'With utang' }, { value: 'credit', label: 'With credit' }]} />
			<Field label="Search" value={q} onChangeText={setQ} placeholder="Name" />
			{list.length === 0 ? <EmptyState icon={Users} text={people.length ? 'No one matches.' : 'No customers yet. Sync with Main.'} /> : null}
			{list.map((p) => {
				const b = bal(p.id);
				return (
					<Card key={p.id} onPress={() => router.push({ pathname: '/(field)/more/customers/[id]', params: { id: p.id } })} className="p-3 gap-1">
						<View className="flex-row justify-between items-center gap-2">
							<Txt variant="heading" className="flex-1" numberOfLines={1}>{p.name}</Txt>
							{b ? <Money className={b > 0 ? 'text-danger-ink' : 'text-success-ink'}>{`${peso(Math.abs(b))} ${b > 0 ? 'utang' : 'credit'}`}</Money> : <Txt variant="caption" className="text-muted">Paid up</Txt>}
						</View>
						{p.address ? <Txt variant="caption" className="text-muted">{p.address}</Txt> : null}
						{p.phone ? <Button small variant="tertiary" icon={Phone} label={`Call ${p.phone}`} onPress={() => Linking.openURL(`tel:${p.phone}`)} /> : null}
					</Card>
				);
			})}
		</Screen>
	);
}
