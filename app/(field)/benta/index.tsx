import { View } from 'react-native';
import { useLiveQuery } from '@/ui/useLive';
import { HandCoins } from 'lucide-react-native';
import { Screen } from '@/ui/Screen';
import { Money, Txt } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Card, EmptyState, SectionTitle } from '@/ui/bits';
import { endShift, useField } from '@/ui/useField';
import { usePayMethods } from '@/ui/usePayMethods';
import { deliveriesQuery, deliveryEventsQuery } from '@/db/repos/field';
import { lineCharge } from '@/domain/ledger';
import { peso, shortDate } from '@/domain/money';
import { todayManila, toManilaInput } from '@/domain/dates';
import { confirm } from '@/platform/dialog';
import { discardDelivery, discardOrder, discardPayments } from '@/db/repos/undo';
import { BentaLedger, type LedgerItem } from '@/ui/BentaLedger';
import { bentaLedger } from '@/domain/ledger/benta';
import { editPayment } from '@/db/repos/payments';
import { router } from 'expo-router';

/** Field Benta: this phone's day as a numbered ledger (walk-ins, deliveries, bayad, credit), totals, sold per dish, End shift. */
export default function FieldBenta() {
	const { fieldId, mainId, today, rows, sold, pays, locked } = useField(true);
	const { data: pre } = useLiveQuery(deliveriesQuery(mainId));
	const { data: events } = useLiveQuery(deliveryEventsQuery());
	const pm = usePayMethods();
	const day = todayManila();
	const todays = pays.filter((p) => toManilaInput(p.payment.paid_at).slice(0, 10) === day);
	const paidOn = (orderId: string) => pays.filter((p) => p.payment.order_id === orderId).reduce((t, p) => t + p.payment.amount, 0);

	// Orders this phone is responsible for today: its walk-ins, and pre-orders it marked delivered.
	const mine = new Map<string, { number: string; who: string; at: string; total: number; walkin: boolean }>();
	for (const s of sold) {
		if (s.order.menu_id !== today?.id) continue;
		const o = mine.get(s.order.id) ?? { number: s.order.number, who: s.customer ?? 'Walk-in', at: s.order.received_at, total: 0, walkin: true };
		o.total += lineCharge(s.line);
		mine.set(s.order.id, o);
	}
	const delivered = new Map(events.filter((e) => e.field_id === fieldId).map((e) => [e.order_id, e.at]));
	for (const r of pre) {
		if (r.order.menu_id !== today?.id || !delivered.has(r.order.id)) continue;
		const o = mine.get(r.order.id) ?? { number: r.order.number, who: r.customer ?? '?', at: delivered.get(r.order.id)!, total: 0, walkin: false };
		if (r.line) o.total += lineCharge(r.line);
		mine.set(r.order.id, o);
	}
	// Ledger (decided 2026-12-08): numbered lines; undo own lines until Main accepts them in Audit.
	const evOf = new Map(events.filter((e) => e.field_id === fieldId).map((e) => [e.order_id, e.id]));
	const lines = bentaLedger(
		[...mine].filter(([, o]) => o.walkin).map(([id, o]) => ({ id, number: o.number, device: fieldId, at: o.at, customer: o.who, total: o.total })),
		[...mine].filter(([, o]) => !o.walkin).map(([id, o]) => ({ id: evOf.get(id) ?? id, orderId: id, number: o.number, device: fieldId, at: o.at, customer: o.who, total: o.total })),
		todays.map(({ payment: p, customer }) => ({ id: p.id, number: p.number, device: fieldId, at: p.paid_at, customer: customer ?? '?', amount: p.amount, method: p.method, orderId: p.order_id, toCredit: 0 })), // no order = utang bayad (Field has no Add credit)
	);
	const payLabel = (m: string) => (m === 'credit' ? 'from credit (not money)' : pm.label(m));
	// Edit or undo until End shift (decided 2026-12-08); an accepted line goes back to Main's Audit as new.
	const why = (_ids: string[]) => (locked || today?.status === 'closed' ? 'Shift ended: no more changes on this phone.' : null);
	const payOptions = [...pm.options, { value: 'credit', label: 'Credit' }];
	const items: LedgerItem[] = lines.map((l): LedgerItem => {
		if (l.kind === 'walkin') {
			const due = l.amount - paidOn(l.key);
			const ids = [l.key, ...pays.filter((p) => p.payment.order_id === l.key).map((p) => p.payment.id)];
			return {
				line: l, sub: `${l.walkin.number} · ${l.paidAtSale.map((p) => payLabel(p.method)).join(' + ') || 'utang'}${due > 0 && l.paidAtSale.length ? ` · utang ${peso(due)}` : ''}`, tone: due > 0 ? 'due' : 'ok',
				details: [`Sale ${l.walkin.number}`, ...l.paidAtSale.map((p) => `Paid ${peso(p.amount)} · ${payLabel(p.method)}`), ...(due > 0 ? [`Not collected: ${peso(due)}`] : [])],
				undo: why(ids) ? undefined : { what: `The sale ${l.walkin.number} and its bayad`, run: () => discardOrder(l.key) }, lock: why(ids) ?? undefined,
				edit: why(ids) ? undefined : () => router.push({ pathname: '/(field)/benta/sale', params: { id: l.key } }),
			};
		}
		if (l.kind === 'delivery') {
			const due = l.amount - paidOn(l.delivery.orderId);
			return {
				line: l, sub: `${l.delivery.number} · delivered${due > 0 ? ` · not collected ${peso(due)}` : ' · paid'}`, tone: due > 0 ? 'due' : 'ok',
				details: [`Pre-order ${l.delivery.number}, marked delivered by this phone`],
				undo: why([l.key]) || l.key === l.delivery.orderId ? undefined : { what: `The delivered mark on ${l.delivery.number} (the order goes back to not delivered)`, run: () => discardDelivery(l.key) },
				lock: why([l.key]) ?? undefined,
			};
		}
		return {
			line: l, sub: `${l.pay.number} · ${payLabel(l.pay.method)}${l.kind === 'credit' ? ' · added to credit' : ''}`, tone: l.pay.method === 'credit' ? 'muted' : 'ok',
			details: [`Bayad ${l.pay.number}`],
			undo: why([l.key]) ? undefined : { what: `Bayad ${l.pay.number} · ${peso(l.amount)}`, run: () => discardPayments([l.key]) }, lock: why([l.key]) ?? undefined,
			payEdit: why([l.key]) ? undefined : { initial: { amount: l.amount, method: l.pay.method, customer: l.pay.customer }, options: l.pay.orderId ? payOptions : pm.options, save: (v) => editPayment(l.key, v) },
		};
	});
	const money = todays.filter((p) => p.payment.method !== 'credit'); // credit used is not money collected
	const byMethod = new Map<string, number>();
	for (const p of money) byMethod.set(p.payment.method, (byMethod.get(p.payment.method) ?? 0) + p.payment.amount);
	const collected = money.reduce((t, p) => t + p.payment.amount, 0);
	const utang = [...mine].reduce((t, [id, o]) => t + Math.max(0, o.total - paidOn(id)), 0);
	const end = async () => { if (today && (await confirm('End shift?', 'Sell and Orders lock until the next menu arrives. Sync stays open.', 'End shift'))) endShift(today.id); };


	return (
		<Screen title={today ? `Benta · ${shortDate(today.delivery_date)}` : 'Benta'} footer={today && !locked ? <Button variant="secondary" label="End shift" onPress={end} /> : undefined}>
			{locked ? <Txt className="text-warning-ink">Shift ended. Sync so Main can audit.</Txt> : null}
			<Card className="gap-1">
				{[...byMethod].map(([m, v]) => <View key={m} className="flex-row justify-between"><Txt>{pm.label(m)}</Txt><Money>{peso(v)}</Money></View>)}
				<View className="flex-row justify-between border-t border-border pt-1"><Txt variant="heading">Collected</Txt><Money className="text-success-ink">{peso(collected)}</Money></View>
				<View className="flex-row justify-between"><Txt variant="heading">Not collected</Txt><Money className="text-danger-ink">{peso(utang)}</Money></View>
			</Card>
			<Txt variant="caption" className="text-muted">Count the cash against “Cash”. Sync before handing over so Main can audit.</Txt>
			{items.length === 0 ? <EmptyState icon={HandCoins} text="Nothing yet today." /> : <Txt variant="caption" className="text-muted">Tap a line to see it or undo it.</Txt>}
			<BentaLedger items={items} />
			{rows.some((r) => r.sold) ? <SectionTitle>Sold (walk-ins)</SectionTitle> : null}
			{rows.filter((r) => r.sold).map((r) => (
				<Card key={r.id} className="flex-row justify-between items-center p-3">
					<Txt className="flex-1">{r.name}</Txt>
					<Txt style={{ fontVariant: ['tabular-nums'] }}>{r.sold} sold</Txt>
				</Card>
			))}
		</Screen>
	);
}
