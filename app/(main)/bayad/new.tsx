import { useMemo, useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { useLiveQuery } from '@/ui/useLive';
import { Screen } from '@/ui/Screen';
import { Txt } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Choices, Field } from '@/ui/bits';
import { usePayQr } from '@/ui/PayQr';
import { usePayMethods } from '@/ui/usePayMethods';
import { NameField } from '@/ui/NameField';
import { useLedger } from '@/ui/useLedger';
import { customersQuery } from '@/db/repos/customers';
import { recordPayment, type Method } from '@/db/repos/payments';
import { parsePeso } from '@/domain/money.parse';
import { normalizeName } from '@/domain/names';
import { fromManilaInput, toManilaInput } from '@/domain/dates';
import { peso } from '@/domain/money';
import { notify } from '@/platform/dialog';

/** Where the saved bayad opens: each tab has its own copy, so Back and Done return to where Record bayad was opened. */
export type BayadDetailPath = '/(main)/bayad/[id]' | '/(main)/orders/bayad/[id]' | '/(main)/more/customers/bayad/[id]';

export default function NewBayad({ detail = '/(main)/bayad/[id]' }: { detail?: BayadDetailPath }) {
	const params = useLocalSearchParams<{ name?: string; orderId?: string; credit?: string }>();
	const [name, setName] = useState(params.name ?? '');
	const [amount, setAmount] = useState('');
	const [method, setMethod] = useState<Method>('cash');
	const qr = usePayQr(setMethod);
	const pm = usePayMethods();
	const [reference, setReference] = useState('');
	const [paidAt, setPaidAt] = useState(toManilaInput(new Date().toISOString()));
	const [orderId, setOrderId] = useState(params.orderId ?? '');
	const { ledgers, input } = useLedger();
	const { data: people } = useLiveQuery(customersQuery());
	const cust = people.find((p) => p.name_normalized === normalizeName(name));
	const ledger = cust ? ledgers.get(cust.id) : undefined;
	const unpaid = useMemo(() => input.orders.filter((o) => ledger?.orders.get(o.id) && ledger.orders.get(o.id)!.status !== 'paid'), [input, ledger]);
	// Paying with credit (decided 2026-12-08): only when they have credit; it goes to one order, delivered or not.
	const creditLeft = Math.max(0, -(ledger?.balance ?? 0));
	const useCredit = method === 'credit';
	const due = (o: (typeof input.orders)[number]) => o.charge - (ledger?.orders.get(o.id)?.paid ?? 0);
	const creditOrders = useMemo(() => input.orders.filter((o) => cust && o.customerId === cust.id && !o.cancelled && due(o) > 0), [input, cust, ledger]); // eslint-disable-line react-hooks/exhaustive-deps
	const methodOptions = creditLeft && !params.credit ? [...pm.options, { value: 'credit', label: `Credit (${peso(creditLeft)})` }] : pm.options;

	const save = () => {
		const cents = parsePeso(amount);
		const at = fromManilaInput(paidAt);
		if (!cents) return notify('Enter the amount paid');
		if (!at) return notify('Check the date', 'Use YYYY-MM-DD HH:MM');
		if (useCredit && !orderId) return notify('Choose which order the credit pays');
		if (useCredit && cents > creditLeft) return notify(`Only ${peso(creditLeft)} credit is left`);
		try {
			const id = recordPayment({ customerName: name, amount: cents, method, reference, paidAt: at, orderId: orderId || null });
			router.replace({ pathname: detail, params: { id } });
		} catch (e) { notify((e as Error).message); }
	};
	return (
		<Screen title={params.credit ? 'Add credit' : 'Record bayad'} footer={<Button label={params.credit ? 'Save credit' : 'Save bayad'} onPress={save} />}>
			{params.credit ? <Txt variant="caption" className="text-muted">Money paid in advance. It becomes credit and pays their next orders automatically.</Txt> : null}
			<NameField value={name} onChange={setName} />
			{ledger ? <Txt className={ledger.balance > 0 ? 'text-danger-ink' : 'text-success-ink'}>{ledger.balance > 0 ? `Utang ${peso(ledger.balance)}` : ledger.balance < 0 ? `Credit ${peso(-ledger.balance)}` : 'Fully paid'}</Txt> : null}
			<Field label="Amount (₱)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0" />
			{ledger && ledger.balance > 0 ? <Button small variant="secondary" label={`Pay all ${peso(ledger.balance)}`} onPress={() => setAmount(String(ledger.balance / 100))} /> : null}
			<Txt variant="label">Method</Txt>
			<Choices value={method} onChange={(v: Method) => { if (v === 'credit') { setMethod(v); setReference(''); } else qr.pick(v); }} options={methodOptions} />
			{qr.sheet}
			{useCredit ? <Txt variant="caption" className="text-muted">No new money: this uses {peso(creditLeft)} credit they already paid, for the order you choose below.</Txt> : null}
			{method !== 'cash' && !useCredit ? <Field label="Reference no." value={reference} onChangeText={setReference} placeholder="GCash/Maya ref" /> : null}
			<Field label="Paid at" value={paidAt} onChangeText={setPaidAt} hint="YYYY-MM-DD HH:MM" />
			{useCredit ? (
				<>
					<Txt variant="label">Which order does the credit pay?</Txt>
					{creditOrders.length ? <Choices value={orderId} onChange={(id: string) => { setOrderId(id); const o = creditOrders.find((x) => x.id === id); if (o) setAmount(String(Math.min(due(o), creditLeft) / 100)); }}
						options={creditOrders.map((o) => ({ value: o.id, label: `${o.number} · ${peso(due(o))}${o.delivered ? '' : ' · not delivered'}` }))} />
						: <Txt className="text-muted">No open orders for this customer.</Txt>}
				</>
			) : unpaid.length ? (
				<>
					<Txt variant="label">For which order?</Txt>
					<Choices value={orderId} onChange={setOrderId} options={[{ value: '', label: 'Oldest first' }, ...unpaid.map((o) => ({ value: o.id, label: `${o.number} · ${peso(o.charge - (ledger?.orders.get(o.id)?.paid ?? 0))}` }))]} />
				</>
			) : null}
		</Screen>
	);
}
