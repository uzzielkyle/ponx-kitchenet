import { useState } from 'react';
import { View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useLiveQuery } from '@/ui/useLive';
import { GitMerge, HandCoins, Pencil, Scale, Share2 } from 'lucide-react-native';
import { Screen } from '@/ui/Screen';
import { Txt, Money } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Card, Chip, Field, SectionTitle } from '@/ui/bits';
import { useLedger } from '@/ui/useLedger';
import { ContactCard } from '@/ui/ContactCard';
import { customersQuery } from '@/db/repos/customers';
import { adjustBalance, mergeCustomers } from '@/db/repos/payments';
import { orderSlip, shareReceipt } from '@/services/receipts';
import { customerStatus } from '@/domain/ledger';
import { likelyDuplicates } from '@/domain/names';
import { peso } from '@/domain/money';
import { parsePeso } from '@/domain/money.parse';
import { toManilaInput } from '@/domain/dates';
import { confirm, notify } from '@/platform/dialog';
import { useSnack } from '@/ui/snackbar';

/** One customer's history: balance, timeline, Record bayad, adjust, merge, share slip. Opened from More → Customers. */
export default function CustomerHistory() {
	const { id } = useLocalSearchParams<{ id: string }>();
	const { ledgers, customers, input } = useLedger();
	const { data: live } = useLiveQuery(customersQuery());
	const [adj, setAdj] = useState({ amount: '', reason: '', credit: true });
	const show = useSnack((s) => s.show);
	const c = customers.get(id);
	const l = ledgers.get(id);
	if (!c) return <Screen title="Customer"><Txt className="text-muted">Customer not found.</Txt></Screen>;
	const dupes = likelyDuplicates(c, live);
	const balance = l?.balance ?? 0;

	const merge = async (fromId: string, fromName: string) => {
		if (!(await confirm(`Merge ${fromName} into ${c.name}?`, `${fromName}'s orders and payments will count under ${c.name}.`, 'Merge'))) return;
		try { mergeCustomers(fromId, c.id); show('Merged'); } catch (e) { notify((e as Error).message); }
	};
	const adjust = () => {
		const amt = parsePeso(adj.amount);
		if (!amt) return notify('Enter an amount');
		try { adjustBalance(c.id, adj.credit ? -amt : amt, adj.reason); setAdj({ amount: '', reason: '', credit: true }); show('Balance adjusted'); } catch (e) { notify((e as Error).message); }
	};
	const lastOrder = [...input.orders].filter((o) => o.customerId === c.id || l?.orders.has(o.id)).sort((a, b) => b.at.localeCompare(a.at))[0];

	return (
		<Screen title={c.name} footer={<Button label={balance > 0 ? 'Record bayad' : 'Add credit (advance payment)'} icon={HandCoins} onPress={() => router.push({ pathname: '/(main)/more/customers/bayad/new', params: { name: c.name, credit: balance > 0 ? undefined : '1' } })} />}>
			<Card className="gap-1">
				<Chip status={customerStatus(balance)} label={balance > 0 ? 'Utang' : balance < 0 ? 'Credit' : 'Paid'} />
				<Txt variant="display" className={balance > 0 ? 'text-danger-ink' : balance < 0 ? 'text-success-ink' : ''} style={{ fontVariant: ['tabular-nums'] }}>{peso(Math.abs(balance))}</Txt>
				{l ? <Txt variant="caption" className="text-muted">Orders {peso(l.charges)} · Paid {peso(l.payments)}{l.adjustments ? ` · Adjusted ${peso(l.adjustments)}` : ''}</Txt> : null}
			</Card>
			<ContactCard key={`${c.id}:${c.updated_at}`} customer={c} />
			<Button variant="tertiary" icon={Pencil} label="Edit customer and old balance" onPress={() => router.push({ pathname: '/(main)/more/customers/[id]', params: { id: c.id } })} />
			{lastOrder ? <Button variant="secondary" icon={Share2} label={`Share order slip ${lastOrder.number}`} onPress={() => shareReceipt(orderSlip(lastOrder.id, c.name, l)).catch((e: unknown) => notify('Could not share', String(e)))} /> : null}

			<SectionTitle>Timeline</SectionTitle>
			{!l || l.timeline.length === 0 ? <Txt className="text-muted">No orders or payments yet.</Txt> : null}
			{[...(l?.timeline ?? [])].reverse().map((e, i) => (
				<View key={i} className="flex-row items-center gap-3 py-2 border-b border-border">
					<View className="flex-1">
						<Txt>{e.kind === 'order' ? `Order ${e.ref}` : e.kind === 'payment' ? `Bayad ${e.ref}` : e.kind === 'opening' ? (e.amount > 0 ? 'Old utang (before the app)' : 'Old credit (before the app)') : e.ref}</Txt>
						<Txt variant="caption" className="text-muted">{toManilaInput(e.at)}</Txt>
					</View>
					<View className="items-end">
						<Money className={e.amount < 0 ? 'text-success-ink' : ''}>{e.amount < 0 ? '−' : '+'}{peso(Math.abs(e.amount))}</Money>
						<Txt variant="caption" className="text-muted" style={{ fontVariant: ['tabular-nums'] }}>{e.running < 0 ? `credit ${peso(-e.running)}` : peso(e.running)}</Txt>
					</View>
				</View>
			))}

			{dupes.length ? <SectionTitle>Same person?</SectionTitle> : null}
			{dupes.map((d) => <Button key={d.id} variant="secondary" icon={GitMerge} label={`Merge ${d.name} into ${c.name}`} onPress={() => merge(d.id, d.name)} />)}

			<SectionTitle>Adjust balance</SectionTitle>
			<View className="flex-row gap-2">
				<Button className="flex-1" small variant={adj.credit ? 'primary' : 'secondary'} label="Lower (discount)" onPress={() => setAdj({ ...adj, credit: true })} />
				<Button className="flex-1" small variant={!adj.credit ? 'primary' : 'secondary'} label="Raise (charge)" onPress={() => setAdj({ ...adj, credit: false })} />
			</View>
			<Field label="Amount (₱)" value={adj.amount} onChangeText={(amount) => setAdj({ ...adj, amount })} keyboardType="decimal-pad" />
			<Field label="Reason" value={adj.reason} onChangeText={(reason) => setAdj({ ...adj, reason })} placeholder="e.g. rounding, discount" />
			<Button variant="secondary" icon={Scale} label="Save adjustment" onPress={adjust} />
		</Screen>
	);
}
