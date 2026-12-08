import { Linking, View } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { HandCoins, Phone } from 'lucide-react-native';
import { useState } from 'react';
import { SplitPay, toDrafts, toLines, type PayDraft } from '@/ui/SplitPay';
import { splitPrefill, splitProblem } from '@/domain/ledger/split';
import { useSnack } from '@/ui/snackbar';
import { notify } from '@/platform/dialog';
import { Screen } from '@/ui/Screen';
import { Money, Txt } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Card, SectionTitle } from '@/ui/bits';
import { useLiveQuery } from '@/ui/useLive';
import { useField } from '@/ui/useField';
import { usePayMethods } from '@/ui/usePayMethods';
import { useFieldCustomerBalances } from '@/ui/useFieldBalances';
import { customersQuery } from '@/db/repos/customers';
import { collectMany, customerOrderRowsQuery } from '@/db/repos/field';
import { lineCharge } from '@/domain/ledger';
import { peso } from '@/domain/money';
import { toManilaInput } from '@/domain/dates';

/** Field: one customer — balance as of the last sync minus bayad collected here, their orders on this phone, and that bayad. */
export default function FieldCustomer() {
	const { id } = useLocalSearchParams<{ id: string }>();
	const { data: people } = useLiveQuery(customersQuery());
	const { data: rows } = useLiveQuery(customerOrderRowsQuery(id), [id]);
	const { pays, locked } = useField();
	const [drafts, setDrafts] = useState<PayDraft[] | null>(null); // null = form closed
	const show = useSnack((s) => s.show);
	const pm = usePayMethods();
	const { snap, balance } = useFieldCustomerBalances();
	const p = people.find((x) => x.id === id);
	if (!p) return <Screen title="Customer"><Txt className="text-muted">Not on this phone. Sync with Main.</Txt></Screen>;
	const bal = balance(id);
	const orders = [...rows.reduce((m, r) => {
		const o = m.get(r.order.id) ?? { order: r.order, amount: 0 };
		if (r.line) o.amount += lineCharge(r.line);
		return m.set(r.order.id, o);
	}, new Map<string, { order: (typeof rows)[number]['order']; amount: number }>()).values()];
	const mine = pays.filter((x) => x.payment.customer_id === id);
	return (
		<Screen title={p.name}>
			<Card className="gap-1">
				<View className="flex-row justify-between items-center">
					<Txt variant="heading">{bal > 0 ? 'Utang' : bal < 0 ? 'Credit' : 'Paid up'}</Txt>
					{bal ? <Money className={bal > 0 ? 'text-danger-ink' : 'text-success-ink'}>{peso(Math.abs(bal))}</Money> : null}
				</View>
				<Txt variant="caption" className="text-muted">{snap.at ? `Main's balance at last sync ${toManilaInput(snap.at)}, plus sales and deliveries here since, minus bayad collected here.` : 'Sync with Main to see the balance.'}</Txt>
				{p.address ? <Txt className="text-muted">{p.address}</Txt> : null}
				{p.phone ? <Button small variant="tertiary" icon={Phone} label={`Call ${p.phone}`} onPress={() => Linking.openURL(`tel:${p.phone}`)} /> : null}
			</Card>
			{/* Utang bayad on Field (decided 2026-12-08): no order; Main's ledger pays the oldest utang first, extra becomes credit. */}
			{drafts ? (
				<Card className="gap-2">
					<Txt variant="heading">Collect bayad</Txt>
					<SplitPay drafts={drafts} onChange={setDrafts} due={Math.max(0, bal)} options={pm.options} />
					<View className="flex-row gap-2">
						<Button className="flex-1" variant="secondary" label="Cancel" onPress={() => setDrafts(null)} />
						<Button className="flex-1" label="Save bayad" onPress={() => {
							const lines = toLines(drafts);
							const problem = splitProblem(lines, 0, null);
							if (problem) return notify(problem);
							try { collectMany(id, null, lines, ''); show(`Saved ${peso(lines.reduce((t, l) => t + l.amount, 0))} from ${p.name}`); setDrafts(null); } catch (e) { notify((e as Error).message); }
						}} />
					</View>
				</Card>
			) : !locked ? <Button icon={HandCoins} label={bal > 0 ? `Collect bayad · utang ${peso(bal)}` : 'Collect bayad'} onPress={() => setDrafts(toDrafts(splitPrefill(Math.max(0, bal), 0, 'cash')))} /> : null}
			<SectionTitle>Orders on this phone</SectionTitle>
			{orders.length ? orders.map(({ order: o, amount }) => (
				<Card key={o.id} className="p-3 gap-1">
					<View className="flex-row justify-between"><Txt variant="label">{o.number} · {o.source === 'walkin' ? 'walk-in' : 'pre-order'}</Txt><Money>{peso(amount)}</Money></View>
					<Txt variant="caption" className="text-muted">{toManilaInput(o.received_at)}{o.status === 'cancelled' ? ' · cancelled' : o.status === 'delivered' ? ' · delivered' : ''}</Txt>
				</Card>
			)) : <Txt className="text-muted">None.</Txt>}
			<SectionTitle>Bayad collected here</SectionTitle>
			{mine.length ? mine.map(({ payment: x }) => (
				<View key={x.id} className="flex-row justify-between">
					<Txt>{toManilaInput(x.paid_at).slice(5)} · {x.number} · {x.method === 'credit' ? 'from credit' : pm.label(x.method)}</Txt>
					<Money>{peso(x.amount)}</Money>
				</View>
			)) : <Txt className="text-muted">None.</Txt>}
		</Screen>
	);
}
