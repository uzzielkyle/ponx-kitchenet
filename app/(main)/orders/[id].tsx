import { useMemo, useState } from 'react';
import { Linking, Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useLiveQuery } from '@/ui/useLive';
import { Ban, Check, Clock, HandCoins, Pencil, Phone, Share2 } from 'lucide-react-native';
import { Screen } from '@/ui/Screen';
import { Txt, Money } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Card, Chip, Field, SectionTitle, Stepper } from '@/ui/bits';
import { menuItemsQuery } from '@/db/repos/menus';
import { customersQuery } from '@/db/repos/customers';
import { createOrder, groupOrders, orderRowsQuery, setOrderStatus, updateOrder } from '@/db/repos/orders';
import { matchNames } from '@/domain/names';
import { fromManilaInput, toManilaInput } from '@/domain/dates';
import { peso } from '@/domain/money';
import { confirm, notify } from '@/platform/dialog';
import { discardOrder } from '@/db/repos/undo';
import { useSnack } from '@/ui/snackbar';
import { useLedger } from '@/ui/useLedger';
import { orderSlip, shareReceipt } from '@/services/receipts';
import { canonicalizer, kulangOpen, lineCharge } from '@/domain/ledger';
import { OrderKulang } from '@/ui/OrderKulang';

/** `bayadNew`: Record bayad inside the tab this page was opened from, so Back returns here. */
export default function OrderEdit({ bayadNew = '/(main)/orders/bayad/new' }: { bayadNew?: '/(main)/orders/bayad/new' | '/(main)/menu/bayad/new' }) {
	const { id, menuId } = useLocalSearchParams<{ id: string; menuId: string }>();
	const { data: items } = useLiveQuery(menuItemsQuery(menuId), [menuId]);
	const { data: rows } = useLiveQuery(orderRowsQuery(menuId), [menuId]);
	const { data: people } = useLiveQuery(customersQuery());
	const existing = useMemo(() => groupOrders(rows).find((o) => o.order.id === id), [rows, id]);
	const show = useSnack((s) => s.show);
	const { ledgers, input, corrections } = useLedger();
	const voidedLines = new Set(corrections.filter((c) => c.kind === 'void' && c.target_table === 'order_lines').map((c) => c.target_id));

	const [name, setName] = useState<string | null>(null);
	const [qty, setQty] = useState<Record<string, number> | null>(null);
	const [note, setNote] = useState<string | null>(null);
	const [received, setReceived] = useState<string | null>(null);
	const [editing, setEditing] = useState(false);
	const [focus, setFocus] = useState(false);
	// Form starts from the saved order once it has loaded; local edits win after that.
	const v = {
		name: name ?? existing?.customer ?? '',
		qty: qty ?? Object.fromEntries((existing?.lines ?? []).filter((l) => !l.resolution && l.origin_device_id === existing?.order.origin_device_id).map((l) => [l.menu_item_id, l.qty])),
		note: note ?? existing?.order.note ?? '',
		received: received ?? toManilaInput(existing?.order.received_at ?? new Date().toISOString()),
	};
	const matches = focus ? matchNames(v.name, people).filter((p) => p.name !== v.name) : [];
	const total = items.reduce((s, i) => s + (v.qty[i.id] ?? 0) * i.price, 0);

	const save = () => {
		const at = fromManilaInput(v.received);
		if (!at) return notify('Check the received time', 'Use YYYY-MM-DD HH:MM, e.g. 2026-12-07 19:30');
		const input = { menuId, customerName: v.name, receivedAt: at, note: v.note, assignedFieldId: null, lines: items.map((i) => ({ menuItemId: i.id, qty: v.qty[i.id] ?? 0 })) };
		try {
			// Land on the saved order (decided 2026-12-08), not back on the list.
			if (existing) {
				updateOrder(existing.order.id, input);
				setEditing(false); setName(null); setQty(null); setNote(null); setReceived(null);
				show('Order updated');
			} else {
				const newId = createOrder(input);
				show('Order added', () => { discardOrder(newId); router.back(); });
				router.replace({ pathname: '/(main)/orders/[id]', params: { id: newId, menuId } });
			}
		} catch (e) { notify((e as Error).message); }
	};
	const cancel = async () => {
		if (!existing) return;
		if (!(await confirm('Cancel this order?', `${existing.customer}'s order will not be charged.`, 'Cancel order'))) return;
		setOrderStatus(existing.order.id, 'cancelled');
		show('Order cancelled', () => setOrderStatus(existing.order.id, 'open'));
		router.back();
	};
	const status = existing?.order.status;
	const cust = existing?.order.customer_id ? canonicalizer(input.customers, input.corrections)(existing.order.customer_id) : null;
	const ledger = cust ? ledgers.get(cust) : undefined;
	const pay = existing ? ledger?.orders.get(existing.order.id) : undefined;
	const delivered = !!existing && (status === 'delivered' || !!input.orders.find((o) => o.id === existing.order.id)?.delivered);
	// Fixed once delivered or any bayad is on it (decided 2026-12-08): no update, no cancel.
	const locked = delivered || (pay?.paid ?? 0) > 0;
	const person = people.find((p) => p.id === cust);
	// Kulang must be settled before delivery or a bayad on this order (decided 2026-12-08).
	const unsettled = !!existing && existing.order.status !== 'cancelled' && kulangOpen(existing.lines, existing.order.origin_device_id, voidedLines);

	if (existing && !editing) {
		// What is served is what is charged (kulang reduces it), delivered or not.
		const lineTotal = existing.lines.filter((l) => !voidedLines.has(l.id)).reduce((t, l) => t + lineCharge(l), 0);
		return (
			<Screen title={existing.order.number}
				footer={status !== 'cancelled' && (!pay || pay.status !== 'paid')
					? <Button label={unsettled ? 'Settle kulang first' : 'Record bayad'} disabled={unsettled} icon={HandCoins} onPress={() => router.push({ pathname: bayadNew, params: { name: existing.customer, orderId: existing.order.id } })} />
					: undefined}>
				<Card className="gap-1">
					<Txt variant="heading">{existing.customer}</Txt>
					{person?.address ? <Txt className="text-muted">{person.address}</Txt> : null}
					{person?.phone ? <Button small variant="tertiary" icon={Phone} label={`Call ${person.phone}`} onPress={() => Linking.openURL(`tel:${person.phone}`)} /> : null}
					<Txt variant="caption" className="text-muted">Received {v.received}</Txt>
				</Card>
				<Card className="gap-1">
					{existing.lines.filter((l) => l.resolution !== 'removed').map((l) => {
						const it = items.find((i) => i.id === l.menu_item_id);
						const fieldChange = l.origin_device_id !== existing.order.origin_device_id;
						const served = l.filled_qty ?? l.qty;
						return (
							<View key={l.id} className="flex-row justify-between gap-2">
								<Txt className={`flex-1 ${voidedLines.has(l.id) ? 'line-through text-muted' : ''}`}>{served > 0 && fieldChange ? '+' : ''}{served}× {it?.name ?? '?'}{fieldChange ? ' · changed by Field' : ''}{!fieldChange && served < l.qty ? ` (ordered ${l.qty}${l.resolution ? `, ${l.resolution}` : ', kulang'})` : ''}</Txt>
								<Money>{peso(lineCharge(l))}</Money>
							</View>
						);
					})}
					<View className="flex-row justify-between border-t border-border pt-2 mt-1"><Txt variant="heading">Total</Txt><Money>{peso(pay?.charge ?? lineTotal)}</Money></View>
					{existing.order.note ? <Txt variant="caption" className="text-muted">Note: {existing.order.note}</Txt> : null}
				</Card>
				{status !== 'cancelled' ? <OrderKulang menuId={menuId} orderId={existing.order.id} /> : null}
				{status === 'cancelled' ? <Txt className="text-danger-ink">Cancelled</Txt>
					: pay ? <Chip status={pay.status} label={pay.status === 'paid' ? 'Paid' : pay.status === 'partial' ? `Partial · ${peso(pay.charge - pay.paid)} left` : 'Unpaid'} />
					: <Txt variant="caption" className="text-muted">Not delivered yet. It counts as utang once delivered.</Txt>}
				{delivered ? <Txt variant="caption" className="text-muted">Delivered{status !== 'delivered' ? ' by a Field phone' : ''}.</Txt> : null}
				{status !== 'cancelled' ? <>
					<Button variant="secondary" icon={Share2} label="Share order slip" onPress={() => shareReceipt(orderSlip(existing.order.id, existing.customer, ledger)).catch((e: unknown) => notify('Could not share', String(e)))} />
					{!delivered ? <Button variant="secondary" icon={Check} label="Mark delivered" disabled={unsettled} onPress={() => { try { setOrderStatus(existing.order.id, 'delivered'); } catch (e) { notify((e as Error).message); } }} /> : null}
					{unsettled ? <Txt variant="caption" className="text-warning-ink">This order has kulang. Choose Replace, Reduce or Remove above before delivering or recording bayad.</Txt> : null}
					{!locked ? <Button variant="secondary" icon={Pencil} label="Update order" onPress={() => setEditing(true)} /> : null}
					{!locked ? <Button variant="destructive" icon={Ban} label="Cancel order" onPress={cancel} /> : null}
					{locked ? <Txt variant="caption" className="text-muted">This order is fixed: it is {delivered ? 'delivered' : 'partly paid'}. Use Kulang above or a balance adjustment for changes.</Txt> : null}
				</> : <Button variant="secondary" label="Restore order" onPress={() => setOrderStatus(existing.order.id, 'open')} />}
			</Screen>
		);
	}

	return (
		<Screen title={existing ? `Update ${existing.order.number}` : 'New order'} footer={<Button label={`Save order · ${peso(total)}`} onPress={save} />}>
			<View>
				<Field label="Customer name" value={v.name} onChangeText={setName} onFocus={() => setFocus(true)} onBlur={() => setTimeout(() => setFocus(false), 150)} placeholder="Name from Messenger" autoCapitalize="words" />
				{matches.length ? (
					<Card className="p-1 mt-1">
						{matches.map((m) => (
							<Pressable key={m.id} onPress={() => { setName(m.name); setFocus(false); }} className="min-h-12 justify-center px-3 rounded-input active:bg-primary-tint" accessibilityRole="button">
								<Txt>{m.name}</Txt>
							</Pressable>
						))}
					</Card>
				) : null}
			</View>
			<SectionTitle>Items</SectionTitle>
			{items.map((i) => (
				<Card key={i.id} className="p-3">
					<View className="flex-row items-center gap-3">
						<View className="flex-1">
							<Txt numberOfLines={1}>{i.name}</Txt>
							<Money className="text-muted">{peso(i.price)}</Money>
						</View>
						<Stepper label={i.name} value={v.qty[i.id] ?? 0} onChange={(n) => { const d = n - (v.qty[i.id] ?? 0); setQty((q) => { const base = q ?? v.qty; return { ...base, [i.id]: Math.max(0, (base[i.id] ?? 0) + d) }; }); }} />
					</View>
				</Card>
			))}
			{existing?.lines.some((l) => l.resolution) ? <Txt variant="caption" className="text-muted">Kulang lines already handled are kept as decided.</Txt> : null}
			<Field label="Note" value={v.note} onChangeText={setNote} placeholder="Optional, e.g. less spicy, gate code" multiline />
			<View className="flex-row items-end gap-2">
				<View className="flex-1"><Field label="Received at (first come, first served)" value={v.received} onChangeText={setReceived} hint="YYYY-MM-DD HH:MM" /></View>
				<Button variant="secondary" icon={Clock} label="Now" onPress={() => setReceived(toManilaInput(new Date().toISOString()))} className="mb-6" />
			</View>
		</Screen>
	);
}
