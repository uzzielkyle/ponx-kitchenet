import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { useLiveQuery } from '@/ui/useLive';
import { Screen } from '@/ui/Screen';
import { Money, Txt } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Card, Field } from '@/ui/bits';
import { View } from 'react-native';
import { orderItemsQuery } from '@/db/repos/orders';
import { hasOpenKulang } from '@/db/repos/kulang';
import { usePayMethods } from '@/ui/usePayMethods';
import { NameField } from '@/ui/NameField';
import { useLedger } from '@/ui/useLedger';
import { useSnack } from '@/ui/snackbar';
import { SplitPay, toDrafts, toLines, type PayDraft } from '@/ui/SplitPay';
import { customersQuery } from '@/db/repos/customers';
import { recordPayments } from '@/db/repos/payments';
import { discardPayments } from '@/db/repos/undo';
import { splitAcrossOrders, splitPrefill, splitProblem } from '@/domain/ledger/split';
import { normalizeName } from '@/domain/names';
import { fromManilaInput, toManilaInput } from '@/domain/dates';
import { peso, shortDate } from '@/domain/money';
import { notify } from '@/platform/dialog';

/** Where the saved bayad opens: each tab has its own copy, so Back and Done return to where Record bayad was opened. */
export type BayadDetailPath = '/(main)/bayad/[id]' | '/(main)/orders/bayad/[id]' | '/(main)/more/customers/bayad/[id]' | '/(main)/menu/bayad/[id]';

export default function NewBayad({ detail = '/(main)/bayad/[id]' }: { detail?: BayadDetailPath }) {
	const params = useLocalSearchParams<{ name?: string; orderId?: string; credit?: string }>();
	const [name, setName] = useState(params.name ?? '');
	const pm = usePayMethods();
	const show = useSnack((s) => s.show);
	const [reference, setReference] = useState('');
	const [paidAt, setPaidAt] = useState(toManilaInput(new Date().toISOString()));
	const [pickedIds, setPickedIds] = useState<string[]>(params.orderId ? [params.orderId] : []); // utang Mom taps (decided 2026-12-08)
	const [typed, setTyped] = useState<PayDraft[] | null>(null); // null = use the suggested split
	const { ledgers, input } = useLedger();
	const { data: people } = useLiveQuery(customersQuery());
	const cust = people.find((p) => p.name_normalized === normalizeName(name));
	const ledger = cust ? ledgers.get(cust.id) : undefined;

	// Open orders of this customer, delivered or not (credit can pay one ahead of delivery).
	const orderDue = (o: (typeof input.orders)[number]) => o.charge - (ledger?.orders.get(o.id)?.paid ?? 0);
	const open = input.orders.filter((o) => cust && o.customerId === cust.id && !o.cancelled && orderDue(o) > 0);
	const picked = open.filter((o) => pickedIds.includes(o.id)).sort((a, b) => a.at.localeCompare(b.at)); // oldest first
	const toggle = (id: string) => { setPickedIds((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id])); setTyped(null); };
	const { data: itemRows } = useLiveQuery(orderItemsQuery(open.map((o) => o.id)), [open.map((o) => o.id).join()]);
	const detailOf = (id: string) => {
		const rows = itemRows.filter((r) => r.orderId === id && r.resolution !== 'removed' && (r.filled ?? r.qty) > 0);
		return { date: itemRows.find((r) => r.orderId === id)?.date ?? '', items: rows.map((r) => `${r.filled ?? r.qty}× ${r.name}`).join(', ') };
	};
	// Credit (decided 2026-12-08): only with an order; it pays in full when it covers the order.
	const creditLeft = params.credit ? 0 : Math.max(0, -(ledger?.balance ?? 0));
	const pickedDue = picked.reduce((t, o) => t + orderDue(o), 0);
	// No open orders (e.g. an opening balance): the bayad goes on their balance as before.
	const due = picked.length ? pickedDue : params.credit || open.length ? null : Math.max(0, ledger?.balance ?? 0) || null;
	const drafts = typed ?? toDrafts(splitPrefill(due ?? 0, picked.length ? creditLeft : 0, 'cash'));
	const options = creditLeft && picked.length ? [...pm.options, { value: 'credit', label: `Credit (${peso(creditLeft)})` }] : pm.options;
	const needsRef = drafts.some((d) => d.method !== 'cash' && d.method !== 'credit');

	const save = () => {
		const at = fromManilaInput(paidAt);
		if (!at) return notify('Check the date', 'Use YYYY-MM-DD HH:MM');
		const lines = toLines(drafts);
		if (open.length && !params.credit && !picked.length) return notify('Tap the utang being paid');
		const problem = splitProblem(lines, creditLeft, picked.length ? pickedDue : null);
		if (problem) return notify(problem);
		try {
			const parts = picked.length ? splitAcrossOrders(lines, picked.map((o) => ({ id: o.id, due: orderDue(o) }))) : lines.map((l) => ({ ...l, orderId: null as string | null }));
			const ids = recordPayments(parts.map((l) => ({ customerName: name, amount: l.amount, method: l.method, reference: l.method === 'cash' || l.method === 'credit' ? '' : reference, paidAt: at, orderId: l.orderId })));
			show(ids.length > 1 ? `Saved ${ids.length} bayad` : 'Bayad saved', () => { discardPayments(ids); router.back(); });
			router.replace({ pathname: detail, params: { id: ids[0]! } });
		} catch (e) { notify((e as Error).message); }
	};
	return (
		<Screen title={params.credit ? 'Add credit' : 'Record bayad'} footer={<Button label={params.credit ? 'Save credit' : 'Save bayad'} onPress={save} />}>
			{params.credit ? <Txt variant="caption" className="text-muted">Money paid in advance. It becomes credit and pays their next orders automatically.</Txt> : null}
			<NameField value={name} onChange={(n) => { setName(n); setTyped(null); }} />
			{ledger ? <Txt className={ledger.balance > 0 ? 'text-danger-ink' : 'text-success-ink'}>{ledger.balance > 0 ? `Utang ${peso(ledger.balance)}` : ledger.balance < 0 ? `Credit ${peso(-ledger.balance)}` : 'Fully paid'}</Txt> : null}
			{open.length && !params.credit ? (
				<>
					<Txt variant="label">Tap the utang being paid</Txt>
					{/* Date and dishes per order (decided 2026-12-08), so Mom knows which utang she is collecting. */}
					{open.map((o) => {
						const d = detailOf(o.id);
						return { id: o.id, title: `${d.date ? shortDate(d.date) : ''} · ${o.number}`, sub: `${d.items || 'No dishes'}${o.delivered ? '' : ' · not delivered yet'}${hasOpenKulang(o.id) ? ' · kulang: settle it in Orders first' : ''}`, due: orderDue(o) };
					}).map((x) => (
						<Card key={x.id} onPress={() => toggle(x.id)} className={`p-3 gap-1 ${pickedIds.includes(x.id) ? 'border-primary bg-primary-tint' : ''}`}>
							<View className="flex-row justify-between items-center gap-2">
								<Txt variant="heading" className="flex-1">{pickedIds.includes(x.id) ? '☑ ' : '☐ '}{x.title}</Txt>
								<Money className="text-danger-ink">{peso(x.due)}</Money>
							</View>
							<Txt variant="caption" className="text-muted">{x.sub}</Txt>
						</Card>
					))}
				</>
			) : null}
			{picked.length > 1 ? <Txt variant="caption" className="text-muted">{picked.length} utang picked · {peso(pickedDue)} in all. The oldest is paid first.</Txt> : null}
			{creditLeft && !picked.length ? <Txt variant="caption" className="text-muted">Pick an order to pay it with their {peso(creditLeft)} credit.</Txt> : null}
			<SplitPay drafts={drafts} onChange={setTyped} options={options} due={due} />
			{needsRef ? <Field label="Reference no." value={reference} onChangeText={setReference} placeholder="GCash/Maya ref" /> : null}
			<Field label="Paid at" value={paidAt} onChangeText={setPaidAt} hint="YYYY-MM-DD HH:MM" />
		</Screen>
	);
}
