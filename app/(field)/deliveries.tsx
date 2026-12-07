import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { Check, Truck } from 'lucide-react-native';
import { Screen } from '@/ui/Screen';
import { Money, Txt } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Card, Choices, EmptyState, Field } from '@/ui/bits';
import { useField } from '@/ui/useField';
import { useSnack } from '@/ui/snackbar';
import { collect, deliveriesQuery, deliveryEventsQuery, markDelivered } from '@/db/repos/field';
import { METHODS, type Method } from '@/db/repos/payments';
import { balanceSnapshot } from '@/sync/service';
import { parsePeso } from '@/domain/money.parse';
import { peso } from '@/domain/money';
import { notify } from '@/platform/dialog';
import { toManilaInput } from '@/domain/dates';

export default function Deliveries() {
	const { mainId, pays } = useField();
	const { data: rows } = useLiveQuery(deliveriesQuery(mainId));
	const { data: events } = useLiveQuery(deliveryEventsQuery());
	const show = useSnack((s) => s.show);
	const [open, setOpen] = useState<string | null>(null);
	const [amt, setAmt] = useState('');
	const [method, setMethod] = useState<Method>('cash');
	const snap = balanceSnapshot();

	const orders = useMemo(() => {
		const m = new Map<string, { id: string; number: string; customerId: string | null; customer: string; lines: string[] }>();
		for (const r of rows) {
			const o = m.get(r.order.id) ?? { id: r.order.id, number: r.order.number, customerId: r.order.customer_id, customer: r.customer ?? '—', lines: [] };
			if (r.line && r.item) o.lines.push(`${r.line.filled_qty ?? r.line.qty} × ${r.item}`);
			m.set(r.order.id, o);
		}
		return [...m.values()];
	}, [rows]);
	const delivered = new Set(events.map((e) => e.order_id));
	/** Main's balance at last sync, minus what this phone collected since Main last received its payments. */
	const due = (cid: string | null) => {
		if (!cid) return 0;
		const since = pays.filter((p) => p.payment.customer_id === cid && p.payment.seq > snap.mainAck).reduce((t, p) => t + p.payment.amount, 0);
		return (snap.balances[cid] ?? 0) - since;
	};

	const save = (o: (typeof orders)[number]) => {
		try {
			collect(o.customerId ?? '', o.id, parsePeso(amt) ?? 0, method, '');
			show(`Collected ${peso(parsePeso(amt) ?? 0)} from ${o.customer}`);
			setOpen(null); setAmt('');
		} catch (e) { notify((e as Error).message); }
	};

	if (!orders.length) return <Screen title="Deliveries"><EmptyState icon={Truck} text="No deliveries assigned to this phone. Sync to get new ones." /></Screen>;
	return (
		<Screen title="Deliveries">
			{snap.at ? <Txt variant="caption" className="text-muted">Balances as of last sync {toManilaInput(snap.at).slice(11)}</Txt> : null}
			{orders.map((o) => {
				const d = due(o.customerId);
				const done = delivered.has(o.id);
				return (
					<Card key={o.id} className="gap-2">
						<View className="flex-row justify-between items-center">
							<Txt variant="heading">{o.customer}</Txt>
							<Txt variant="caption" className="text-muted">{o.number}</Txt>
						</View>
						{o.lines.map((l, i) => <Txt key={i}>{l}</Txt>)}
						<View className="flex-row justify-between items-center">
							<Txt className="text-muted">To collect</Txt>
							<Money className={d > 0 ? 'text-danger-ink' : 'text-success-ink'}>{d > 0 ? peso(d) : 'Nothing due'}</Money>
						</View>
						{open === o.id ? (
							<View className="gap-2">
								<Field label="Amount collected" value={amt} onChangeText={setAmt} keyboardType="decimal-pad" />
								<Choices value={method} onChange={setMethod} options={METHODS} />
								<View className="flex-row gap-2">
									<Button className="flex-1" variant="secondary" label="Cancel" onPress={() => setOpen(null)} />
									<Button className="flex-1" label="Save bayad" onPress={() => save(o)} />
								</View>
							</View>
						) : (
							<View className="flex-row gap-2">
								<Button className="flex-1" variant="secondary" label="Collect" disabled={!o.customerId} onPress={() => { setOpen(o.id); setAmt(d > 0 ? String(d / 100) : ''); }} />
								<Button className="flex-1" variant={done ? 'tertiary' : 'secondary'} icon={done ? Check : Truck} label={done ? 'Delivered' : 'Mark delivered'} disabled={done} onPress={() => markDelivered(o.id)} />
							</View>
						)}
					</Card>
				);
			})}
		</Screen>
	);
}
