import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { useLiveQuery } from '@/ui/useLive';
import { Screen } from '@/ui/Screen';
import { Money, Txt } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Card, Field } from '@/ui/bits';
import { View } from 'react-native';
import { orderItemsQuery } from '@/db/repos/orders';
import { usePayMethods } from '@/ui/usePayMethods';
import { NameField } from '@/ui/NameField';
import { useLedger } from '@/ui/useLedger';
import { useSnack } from '@/ui/snackbar';
import { SplitPay, toDrafts, toLines, type PayDraft } from '@/ui/SplitPay';
import { customersQuery } from '@/db/repos/customers';
import { recordPayments } from '@/db/repos/payments';
import { discardPayments } from '@/db/repos/undo';
import { splitPrefill, splitProblem } from '@/domain/ledger/split';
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
	const [orderId, setOrderId] = useState(params.orderId ?? '');
	const [typed, setTyped] = useState<PayDraft[] | null>(null); // null = use the suggested split
	const { ledgers, input } = useLedger();
	const { data: people } = useLiveQuery(customersQuery());
	const cust = people.find((p) => p.name_normalized === normalizeName(name));
	const ledger = cust ? ledgers.get(cust.id) : undefined;

	// Open orders of this customer, delivered or not (credit can pay one ahead of delivery).
	const orderDue = (o: (typeof input.orders)[number]) => o.charge - (ledger?.orders.get(o.id)?.paid ?? 0);
	const open = input.orders.filter((o) => cust && o.customerId === cust.id && !o.cancelled && orderDue(o) > 0);
	const picked = open.find((o) => o.id === orderId);
	const { data: itemRows } = useLiveQuery(orderItemsQuery(open.map((o) => o.id)), [open.map((o) => o.id).join()]);
	const detailOf = (id: string) => {
		const rows = itemRows.filter((r) => r.orderId === id && r.resolution !== 'removed' && (r.filled ?? r.qty) > 0);
		return { date: itemRows.find((r) => r.orderId === id)?.date ?? '', items: rows.map((r) => `${r.filled ?? r.qty}× ${r.name}`).join(', ') };
	};
	// Credit (decided 2026-12-08): only with an order; it pays in full when it covers the order.
	const creditLeft = params.credit ? 0 : Math.max(0, -(ledger?.balance ?? 0));
	const due = picked ? orderDue(picked) : params.credit ? null : Math.max(0, ledger?.balance ?? 0) || null;
	const drafts = typed ?? toDrafts(splitPrefill(due ?? 0, picked ? creditLeft : 0, 'cash'));
	const options = creditLeft && picked ? [...pm.options, { value: 'credit', label: `Credit (${peso(creditLeft)})` }] : pm.options;
	const needsRef = drafts.some((d) => d.method !== 'cash' && d.method !== 'credit');

	const save = () => {
		const at = fromManilaInput(paidAt);
		if (!at) return notify('Check the date', 'Use YYYY-MM-DD HH:MM');
		const lines = toLines(drafts);
		const problem = splitProblem(lines, creditLeft, picked ? orderDue(picked) : null);
		if (problem) return notify(problem);
		try {
			const ids = recordPayments(lines.map((l) => ({ customerName: name, amount: l.amount, method: l.method, reference: l.method === 'cash' || l.method === 'credit' ? '' : reference, paidAt: at, orderId: orderId || null })));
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
					<Txt variant="label">For which order?</Txt>
					{/* Date and dishes per order (decided 2026-12-08), so Mom knows which utang she is collecting. */}
					{[{ id: '', title: 'Oldest first', sub: 'Pays the oldest utang first', due: null as number | null }, ...open.map((o) => {
						const d = detailOf(o.id);
						return { id: o.id, title: `${d.date ? shortDate(d.date) : ''} · ${o.number}`, sub: `${d.items || 'No dishes'}${o.delivered ? '' : ' · not delivered yet'}`, due: orderDue(o) };
					})].map((x) => (
						<Card key={x.id || 'oldest'} onPress={() => { setOrderId(x.id); setTyped(null); }} className={`p-3 gap-1 ${orderId === x.id ? 'border-primary bg-primary-tint' : ''}`}>
							<View className="flex-row justify-between items-center gap-2">
								<Txt variant="heading" className="flex-1">{orderId === x.id ? '● ' : '○ '}{x.title}</Txt>
								{x.due !== null ? <Money className="text-danger-ink">{peso(x.due)}</Money> : null}
							</View>
							<Txt variant="caption" className="text-muted">{x.sub}</Txt>
						</Card>
					))}
				</>
			) : null}
			{creditLeft && !picked ? <Txt variant="caption" className="text-muted">Pick an order to pay it with their {peso(creditLeft)} credit.</Txt> : null}
			<SplitPay drafts={drafts} onChange={setTyped} options={options} due={due} />
			{needsRef ? <Field label="Reference no." value={reference} onChangeText={setReference} placeholder="GCash/Maya ref" /> : null}
			<Field label="Paid at" value={paidAt} onChangeText={setPaidAt} hint="YYYY-MM-DD HH:MM" />
		</Screen>
	);
}
