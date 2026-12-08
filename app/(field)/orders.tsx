import { useMemo, useState } from 'react';
import { Linking, View } from 'react-native';
import { useLiveQuery } from '@/ui/useLive';
import { Check, Pencil, Phone, Truck } from 'lucide-react-native';
import { Screen } from '@/ui/Screen';
import { Money, Txt } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Card, Chip, EmptyState, SectionTitle, Stepper } from '@/ui/bits';
import { useField } from '@/ui/useField';
import { SplitPay, toDrafts, toLines, type PayDraft } from '@/ui/SplitPay';
import { usePayMethods } from '@/ui/usePayMethods';
import { useSnack } from '@/ui/snackbar';
import { changeOrder, collectMany, deliveriesQuery, deliveryEventsQuery, markDelivered } from '@/db/repos/field';
import { balanceSnapshot } from '@/sync/service';
import { peso, shortDate } from '@/domain/money';
import { normalizeName } from '@/domain/names';
import { SearchField } from '@/ui/SearchField';
import { kulangOpen, lineCharge } from '@/domain/ledger';
import { splitPrefill, splitProblem } from '@/domain/ledger/split';
import { notify } from '@/platform/dialog';
import { fieldBalances } from '@/ui/useFieldBalances';
import { clock } from '@/domain/dates';

/** Field Orders: Mom's pre-orders to deliver (change at the door, also after delivery) and this phone's walk-in sales. */
export default function FieldOrders() {
	const { mainId, pays, today, locked, rows: menuRows, sold } = useField(true);
	const [editing, setEditing] = useState<{ id: string; served: Record<string, number> } | null>(null);
	const { data: rows } = useLiveQuery(deliveriesQuery(mainId));
	const { data: events } = useLiveQuery(deliveryEventsQuery());
	const show = useSnack((s) => s.show);
	const [open, setOpen] = useState<string | null>(null);
	const [q, setQ] = useState('');
	const [drafts, setDrafts] = useState<PayDraft[]>([]);
	const pm = usePayMethods();
	const snap = balanceSnapshot();

	const orders = useMemo(() => {
		type Item = { name: string; served: number; ordered: number; short: number };
		const m = new Map<string, { id: string; number: string; customerId: string | null; customer: string; address: string | null; phone: string | null; items: Map<string, Item>; amount: number; lines: Parameters<typeof kulangOpen>[0]; origin: string }>();
		for (const r of rows) {
			if (r.order.menu_id !== today?.id) continue;
			const o = m.get(r.order.id) ?? { id: r.order.id, number: r.order.number, customerId: r.order.customer_id, customer: r.customer ?? '—', address: r.address, phone: r.phone, items: new Map(), amount: 0, lines: [] as Parameters<typeof kulangOpen>[0], origin: r.order.origin_device_id };
			if (r.line) {
				const it = o.items.get(r.line.menu_item_id) ?? { name: r.item ?? '?', served: 0, ordered: 0, short: 0 };
				it.served += r.line.filled_qty ?? r.line.qty;
				// Mom's kulang (as of the last sync): her line filled less than ordered and not yet handled.
				if (r.line.origin_device_id === r.order.origin_device_id) { it.ordered += r.line.qty; if (!r.line.resolution && r.line.filled_qty !== null) it.short += Math.max(0, r.line.qty - r.line.filled_qty); }
				o.items.set(r.line.menu_item_id, it);
				o.amount += lineCharge(r.line);
				o.lines.push(r.line);
			}
			m.set(r.order.id, o);
		}
		return [...m.values()];
	}, [rows, today]);
	const delivered = new Set(events.map((e) => e.order_id));
	/** Previous balance (Main's, at last sync, without these deliveries) − money this phone collected since. */
	const { prev, creditLeft } = fieldBalances(pays);
	/** Total to collect from this customer: previous balance + all their deliveries on this phone. */
	const due = (cid: string | null) => prev(cid) + orders.filter((o) => o.customerId === cid).reduce((t, o) => t + o.amount, 0);

	/** What is left on this order after this phone's bayad on it (credit used included). */
	const remaining = (o: (typeof orders)[number]) => o.amount - pays.filter((p) => p.payment.order_id === o.id).reduce((t, p) => t + p.payment.amount, 0);
	/** Collect basis (decided 2026-12-08): with credit, the order itself (credit first, the rest another way); else all they owe. */
	const basis = (o: (typeof orders)[number]) => (creditLeft(o.customerId) ? remaining(o) : Math.max(0, due(o.customerId)));
	const startCollect = (o: (typeof orders)[number]) => {
		setOpen(o.id);
		setDrafts(toDrafts(splitPrefill(basis(o), creditLeft(o.customerId), 'cash')));
	};
	const save = (o: (typeof orders)[number]) => {
		const lines = toLines(drafts);
		const problem = splitProblem(lines, creditLeft(o.customerId), remaining(o));
		if (problem) return notify(problem);
		try {
			collectMany(o.customerId ?? '', o.id, lines, '');
			show(`Saved ${peso(lines.reduce((t, l) => t + l.amount, 0))} from ${o.customer}`);
			setOpen(null);
		} catch (e) { notify((e as Error).message); }
	};

	// This phone's own walk-in sales on today's menu, newest first.
	const dish = new Map(menuRows.map((r) => [r.id, r.name]));
	const walkins = [...sold.filter((s) => s.order.menu_id === today?.id).reduce((m, s) => {
		const w = m.get(s.order.id) ?? { number: s.order.number, at: s.order.received_at, items: [] as string[], total: 0 };
		w.items.push(`${s.line.filled_qty ?? s.line.qty} × ${dish.get(s.line.menu_item_id) ?? '?'}`);
		w.total += lineCharge(s.line);
		return m.set(s.order.id, w);
	}, new Map<string, { number: string; at: string; items: string[]; total: number }>())].sort((a, b) => b[1].at.localeCompare(a[1].at));

	// Name search (decided 2026-12-08): customer name or order number.
	const shown = q.trim() ? orders.filter((o) => normalizeName(o.customer).includes(normalizeName(q)) || o.number.toLowerCase().includes(q.trim().toLowerCase())) : orders;

	return (
		<Screen title={today ? `Orders · ${shortDate(today.delivery_date)}` : 'Orders'}>
			{orders.length ? <SearchField value={q} onChange={setQ} placeholder="Customer name or order no." /> : null}
			{orders.length && !shown.length ? <Txt className="text-muted">No order matches “{q}”.</Txt> : null}
			{!orders.length ? <EmptyState icon={Truck} text={today ? 'No pre-orders for today. Sync to get new ones.' : 'No menu for today yet. Sync to get today’s orders.'} /> : <SectionTitle>Pre-orders to deliver</SectionTitle>}
			{locked ? <Txt className="text-warning-ink">Shift ended. Deliveries and bayad are locked until the next menu arrives.</Txt> : null}
			{snap.at ? <Txt variant="caption" className="text-muted">Balances as of last sync {clock(snap.at)}</Txt> : null}
			{shown.map((o) => {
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
						{[...o.items].filter(([, it]) => it.served || it.ordered).map(([k, it]) => (
							<View key={k} className="flex-row items-center gap-2">
								<Txt className="flex-1">{it.served} × {it.name}{it.served !== it.ordered ? ` (ordered ${it.ordered})` : ''}</Txt>
								{it.short ? <Chip status="kulang" label={`Kulang ${it.short}`} /> : null}
							</View>
						))}
						{editing?.id === o.id ? (
							<View className="gap-2">
								<Txt variant="caption" className="text-muted">Set what the customer gets. Lower a dish to remove it; raise another to replace or add.</Txt>
								{menuRows.map((mr) => (
									<View key={mr.id} className="flex-row items-center justify-between gap-2">
										<Txt className="flex-1">{mr.name} · {peso(mr.price)}</Txt>
										<Stepper label={mr.name} value={editing.served[mr.id] ?? 0} onChange={(v) => setEditing({ ...editing, served: { ...editing.served, [mr.id]: v } })} />
									</View>
								))}
								<View className="flex-row gap-2">
									<Button className="flex-1" variant="secondary" label="Cancel" onPress={() => setEditing(null)} />
									<Button className="flex-1" label="Save change" onPress={() => { try { changeOrder(o.id, editing.served); show(`${o.number} changed`); setEditing(null); } catch (e) { notify((e as Error).message); } }} />
								</View>
							</View>
						) : (
							<Button small variant="tertiary" icon={Pencil} label="Change order (kulang, replace, add)" disabled={locked}
								onPress={() => setEditing({ id: o.id, served: Object.fromEntries([...o.items].map(([k, it]) => [k, it.served])) })} />
						)}
						{kulangOpen(o.lines, o.origin) ? <Txt variant="caption" className="text-warning-ink">Kulang: use Change order first, then deliver and collect.</Txt> : null}
						<View className="flex-row justify-between"><Txt className="text-muted">This order</Txt><Money>{peso(o.amount)}</Money></View>
						{p !== 0 ? <View className="flex-row justify-between"><Txt className="text-muted">{p > 0 ? 'Previous utang' : 'Credit'}</Txt><Money>{peso(Math.abs(p))}</Money></View> : null}
						<View className="flex-row justify-between items-center">
							<Txt variant="heading">To collect</Txt>
							<Money className={d > 0 ? 'text-danger-ink' : 'text-success-ink'}>{d > 0 ? peso(d) : 'Nothing due'}</Money>
						</View>
						{open === o.id ? (
							<View className="gap-2">
								{/* Credit is not new money; Main's ledger points it at this order. */}
								<SplitPay drafts={drafts} onChange={setDrafts} due={basis(o)}
									options={creditLeft(o.customerId) ? [...pm.options, { value: 'credit', label: `Credit (${peso(creditLeft(o.customerId))})` }] : pm.options} />
								<View className="flex-row gap-2">
									<Button className="flex-1" variant="secondary" label="Cancel" onPress={() => setOpen(null)} />
									<Button className="flex-1" label="Save bayad" onPress={() => save(o)} />
								</View>
							</View>
						) : (
							<View className="flex-row gap-2">
								<Button className="flex-1" variant="secondary" icon={d <= 0 ? Check : undefined} label={d <= 0 && !(creditLeft(o.customerId) && remaining(o) > 0) ? 'Fully paid' : creditLeft(o.customerId) && remaining(o) > 0 && d <= 0 ? 'Use credit' : 'Collect'} disabled={locked || !o.customerId || (d <= 0 && !(creditLeft(o.customerId) && remaining(o) > 0)) || kulangOpen(o.lines, o.origin)} onPress={() => startCollect(o)} />
								<Button className="flex-1" variant={done ? 'tertiary' : 'secondary'} icon={done ? Check : Truck} label={done ? 'Delivered' : 'Mark delivered'} disabled={locked || done || kulangOpen(o.lines, o.origin)} onPress={() => { try { markDelivered(o.id); } catch (e) { notify((e as Error).message); } }} />
							</View>
						)}
					</Card>
				);
			})}
			{walkins.length ? <SectionTitle>Walk-in sales (this phone)</SectionTitle> : null}
			{walkins.map(([id, w]) => (
				<Card key={id} className="gap-1 p-3">
					<View className="flex-row justify-between"><Txt variant="heading">{w.number}</Txt><Money>{peso(w.total)}</Money></View>
					<Txt variant="caption" className="text-muted">{clock(w.at)} · {w.items.join(', ')}</Txt>
				</Card>
			))}
		</Screen>
	);
}
