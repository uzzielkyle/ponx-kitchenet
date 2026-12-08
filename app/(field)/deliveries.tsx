import { useMemo, useState } from 'react';
import { Linking, View } from 'react-native';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { Check, Phone, Truck } from 'lucide-react-native';
import { Screen } from '@/ui/Screen';
import { Money, Txt } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Card, Choices, EmptyState, Field } from '@/ui/bits';
import { useField } from '@/ui/useField';
import { usePayQr } from '@/ui/PayQr';
import { usePayMethods } from '@/ui/usePayMethods';
import { useSnack } from '@/ui/snackbar';
import { collect, deliveriesQuery, deliveryEventsQuery, markDelivered } from '@/db/repos/field';
import { type Method } from '@/db/repos/payments';
import { balanceSnapshot } from '@/sync/service';
import { parsePeso } from '@/domain/money.parse';
import { peso } from '@/domain/money';
import { lineCharge } from '@/domain/ledger';
import { notify } from '@/platform/dialog';
import { toManilaInput } from '@/domain/dates';

export default function Deliveries() {
	const { mainId, pays, today, locked } = useField(true);
	const { data: rows } = useLiveQuery(deliveriesQuery(mainId));
	const { data: events } = useLiveQuery(deliveryEventsQuery());
	const show = useSnack((s) => s.show);
	const [open, setOpen] = useState<string | null>(null);
	const [amt, setAmt] = useState('');
	const [method, setMethod] = useState<Method>('cash');
	const qr = usePayQr(setMethod);
	const pm = usePayMethods();
	const snap = balanceSnapshot();

	const orders = useMemo(() => {
		const m = new Map<string, { id: string; number: string; customerId: string | null; customer: string; address: string | null; phone: string | null; lines: string[]; amount: number }>();
		for (const r of rows) {
			if (r.order.menu_id !== today?.id) continue;
			const o = m.get(r.order.id) ?? { id: r.order.id, number: r.order.number, customerId: r.order.customer_id, customer: r.customer ?? '—', address: r.address, phone: r.phone, lines: [], amount: 0 };
			if (r.line && r.item) o.lines.push(`${r.line.filled_qty ?? r.line.qty} × ${r.item}`);
			if (r.line) o.amount += lineCharge(r.line);
			m.set(r.order.id, o);
		}
		return [...m.values()];
	}, [rows, today]);
	const delivered = new Set(events.map((e) => e.order_id));
	/** Previous balance (Main's, at last sync, without these deliveries) − what this phone collected since Main got it. */
	const prev = (cid: string | null) => {
		if (!cid) return 0;
		const since = pays.filter((p) => p.payment.customer_id === cid && p.payment.seq > snap.mainAck).reduce((t, p) => t + p.payment.amount, 0);
		return (snap.balances[cid] ?? 0) - since;
	};
	/** Total to collect from this customer: previous balance + all their deliveries on this phone. */
	const due = (cid: string | null) => prev(cid) + orders.filter((o) => o.customerId === cid).reduce((t, o) => t + o.amount, 0);

	const save = (o: (typeof orders)[number]) => {
		try {
			collect(o.customerId ?? '', o.id, parsePeso(amt) ?? 0, method, '');
			show(`Collected ${peso(parsePeso(amt) ?? 0)} from ${o.customer}`);
			setOpen(null); setAmt('');
		} catch (e) { notify((e as Error).message); }
	};

	if (!orders.length) return <Screen title="Deliveries"><EmptyState icon={Truck} text={today ? 'No deliveries for today. Sync to get new ones.' : 'No menu for today yet. Sync to get today’s deliveries.'} /></Screen>;
	return (
		<Screen title="Deliveries">
			{locked ? <Txt className="text-warning-ink">Shift ended. Deliveries and bayad are locked until the next menu arrives.</Txt> : null}
			{snap.at ? <Txt variant="caption" className="text-muted">Balances as of last sync {toManilaInput(snap.at).slice(11)}</Txt> : null}
			{orders.map((o) => {
				const d = due(o.customerId);
				const p = prev(o.customerId) + orders.filter((x) => x.customerId === o.customerId && x.id !== o.id).reduce((t, x) => t + x.amount, 0);
				const done = delivered.has(o.id);
				return (
					<Card key={o.id} className="gap-2">
						<View className="flex-row justify-between items-center">
							<Txt variant="heading">{o.customer}</Txt>
							<Txt variant="caption" className="text-muted">{o.number}</Txt>
						</View>
						{o.address ? <Txt className="text-muted">{o.address}</Txt> : null}
						{o.phone ? <Button variant="tertiary" icon={Phone} label={`Call ${o.phone}`} onPress={() => Linking.openURL(`tel:${o.phone}`)} /> : null}
						{o.lines.map((l, i) => <Txt key={i}>{l}</Txt>)}
						<View className="flex-row justify-between"><Txt className="text-muted">This order</Txt><Money>{peso(o.amount)}</Money></View>
						{p !== 0 ? <View className="flex-row justify-between"><Txt className="text-muted">{p > 0 ? 'Previous utang' : 'Credit'}</Txt><Money>{peso(Math.abs(p))}</Money></View> : null}
						<View className="flex-row justify-between items-center">
							<Txt variant="heading">To collect</Txt>
							<Money className={d > 0 ? 'text-danger-ink' : 'text-success-ink'}>{d > 0 ? peso(d) : 'Nothing due'}</Money>
						</View>
						{open === o.id ? (
							<View className="gap-2">
								<Field label="Amount collected" value={amt} onChangeText={setAmt} keyboardType="decimal-pad" />
								<Choices value={method} onChange={qr.pick} options={pm.options} />
								{qr.sheet}
								<View className="flex-row gap-2">
									<Button className="flex-1" variant="secondary" label="Cancel" onPress={() => setOpen(null)} />
									<Button className="flex-1" label="Save bayad" onPress={() => save(o)} />
								</View>
							</View>
						) : (
							<View className="flex-row gap-2">
								<Button className="flex-1" variant="secondary" icon={d <= 0 ? Check : undefined} label={d <= 0 ? 'Fully paid' : 'Collect'} disabled={locked || !o.customerId || d <= 0} onPress={() => { setOpen(o.id); setAmt(d > 0 ? String(d / 100) : ''); }} />
								<Button className="flex-1" variant={done ? 'tertiary' : 'secondary'} icon={done ? Check : Truck} label={done ? 'Delivered' : 'Mark delivered'} disabled={locked || done} onPress={() => markDelivered(o.id)} />
							</View>
						)}
					</Card>
				);
			})}
		</Screen>
	);
}
