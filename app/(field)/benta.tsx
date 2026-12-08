import { View } from 'react-native';
import { useLiveQuery } from '@/ui/useLive';
import { HandCoins, Undo2 } from 'lucide-react-native';
import { Screen } from '@/ui/Screen';
import { Money, Txt } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Card, EmptyState, SectionTitle } from '@/ui/bits';
import { endShift, useField } from '@/ui/useField';
import { usePayMethods } from '@/ui/usePayMethods';
import { deliveriesQuery, deliveryEventsQuery } from '@/db/repos/field';
import { lineCharge } from '@/domain/ledger';
import { peso } from '@/domain/money';
import { todayManila, toManilaInput } from '@/domain/dates';
import { confirm, notify } from '@/platform/dialog';
import { useSnack } from '@/ui/snackbar';
import { discardOrder } from '@/db/repos/undo';

interface Row { key: string; at: string; who: string; amount: number; detail: string; kind: 'bayad' | 'utang' }

/** Field Benta: this phone's money today — each bayad it collected and each sale/delivery it left unpaid — then sold per dish and End shift. */
export default function FieldBenta() {
	const show = useSnack((x) => x.show);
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
	const list: Row[] = [
		...todays.map(({ payment: p, customer }): Row => ({ key: p.id, at: p.paid_at, who: customer ?? '?', amount: p.amount, kind: 'bayad', detail: `${p.number} · ${p.method === 'credit' ? 'from credit, not collected money' : pm.label(p.method)}` })),
		...[...mine].filter(([id, o]) => o.total > paidOn(id)).map(([id, o]): Row => ({
			key: id, at: o.at, who: o.who, amount: o.total - paidOn(id), kind: 'utang', detail: `${o.number} · ${o.walkin ? 'sale' : 'delivered'}, not collected`,
		})),
	].sort((a, b) => a.at.localeCompare(b.at));
	const money = todays.filter((p) => p.payment.method !== 'credit'); // credit used is not money collected
	const byMethod = new Map<string, number>();
	for (const p of money) byMethod.set(p.payment.method, (byMethod.get(p.payment.method) ?? 0) + p.payment.amount);
	const collected = money.reduce((t, p) => t + p.payment.amount, 0);
	const utang = list.filter((r) => r.kind === 'utang').reduce((t, r) => t + r.amount, 0);
	const end = async () => { if (today && (await confirm('End shift?', 'Sell and Orders lock until the next menu arrives. Sync stays open.', 'End shift'))) endShift(today.id); };

	// Newest walk-in sale of this phone today, for Undo (accidental taps; decided 2026-12-08).
	const lastSale = [...mine].filter(([, o]) => o.walkin).map(([id, o]) => ({ id, ...o })).sort((a, b) => b.number.localeCompare(a.number))[0]; // numbers only go up on this phone

	return (
		<Screen title="Benta" footer={today && !locked ? <Button variant="secondary" label="End shift" onPress={end} /> : undefined}>
			{locked ? <Txt className="text-warning-ink">Shift ended. Sync so Main can audit.</Txt> : null}
			<Card className="gap-1">
				{[...byMethod].map(([m, v]) => <View key={m} className="flex-row justify-between"><Txt>{pm.label(m)}</Txt><Money>{peso(v)}</Money></View>)}
				<View className="flex-row justify-between border-t border-border pt-1"><Txt variant="heading">Collected</Txt><Money className="text-success-ink">{peso(collected)}</Money></View>
				<View className="flex-row justify-between"><Txt variant="heading">Not collected</Txt><Money className="text-danger-ink">{peso(utang)}</Money></View>
			</Card>
			<Txt variant="caption" className="text-muted">Count the cash against “Cash”. Sync before handing over so Main can audit.</Txt>
			{lastSale && !locked ? (
				<Button variant="tertiary" icon={Undo2} label={`Undo last sale · ${lastSale.number}`} onPress={async () => {
					if (!(await confirm('Undo this sale?', `${lastSale.number} · ${lastSale.who} · ${peso(lastSale.total)} will be deleted, with its bayad.`, 'Undo sale'))) return;
					try { discardOrder(lastSale.id); show(`${lastSale.number} undone`); } catch (e) { notify((e as Error).message); }
				}} />
			) : null}
			{list.length === 0 ? <EmptyState icon={HandCoins} text="Nothing yet today." /> : null}
			{list.map((r) => (
				<Card key={r.key} className="p-3">
					<View className="flex-row justify-between items-center gap-2">
						<Txt variant="heading" className="flex-1" numberOfLines={1}>{r.who}</Txt>
						<Money className={r.kind === 'utang' ? 'text-danger-ink' : 'text-success-ink'}>{r.kind === 'utang' ? `utang ${peso(r.amount)}` : `+${peso(r.amount)}`}</Money>
					</View>
					<Txt variant="caption" className="text-muted">{toManilaInput(r.at).slice(11)} · {r.detail}</Txt>
				</Card>
			))}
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
