import { useMemo, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { Ban, Check, Clock, HandCoins, Share2 } from 'lucide-react-native';
import { Screen } from '@/ui/Screen';
import { Txt, Money } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Card, Chip, Choices, Field, SectionTitle, Stepper } from '@/ui/bits';
import { menuItemsQuery } from '@/db/repos/menus';
import { customersQuery } from '@/db/repos/customers';
import { createOrder, groupOrders, orderRowsQuery, setOrderStatus, updateOrder } from '@/db/repos/orders';
import { fieldDevicesQuery } from '@/db/repos/capacity';
import { matchNames } from '@/domain/names';
import { fromManilaInput, toManilaInput } from '@/domain/dates';
import { peso } from '@/domain/money';
import { confirm, notify } from '@/platform/dialog';
import { useSnack } from '@/ui/snackbar';
import { useLedger } from '@/ui/useLedger';
import { orderSlip, shareReceipt } from '@/services/receipts';
import { canonicalizer } from '@/domain/ledger';

export default function OrderEdit() {
	const { id, menuId } = useLocalSearchParams<{ id: string; menuId: string }>();
	const { data: items } = useLiveQuery(menuItemsQuery(menuId), [menuId]);
	const { data: rows } = useLiveQuery(orderRowsQuery(menuId), [menuId]);
	const { data: people } = useLiveQuery(customersQuery());
	const { data: fields } = useLiveQuery(fieldDevicesQuery());
	const existing = useMemo(() => groupOrders(rows).find((o) => o.order.id === id), [rows, id]);
	const show = useSnack((s) => s.show);
	const { ledgers, input } = useLedger();

	const [name, setName] = useState<string | null>(null);
	const [qty, setQty] = useState<Record<string, number> | null>(null);
	const [note, setNote] = useState<string | null>(null);
	const [received, setReceived] = useState<string | null>(null);
	const [assigned, setAssigned] = useState<string | null>(null);
	const [focus, setFocus] = useState(false);
	// Form starts from the saved order once it has loaded; local edits win after that.
	const v = {
		name: name ?? existing?.customer ?? '',
		qty: qty ?? Object.fromEntries((existing?.lines ?? []).filter((l) => !l.resolution).map((l) => [l.menu_item_id, l.qty])),
		note: note ?? existing?.order.note ?? '',
		received: received ?? toManilaInput(existing?.order.received_at ?? new Date().toISOString()),
		assigned: assigned ?? existing?.order.assigned_field_id ?? '',
	};
	const matches = focus ? matchNames(v.name, people).filter((p) => p.name !== v.name) : [];
	const total = items.reduce((s, i) => s + (v.qty[i.id] ?? 0) * i.price, 0);

	const save = () => {
		const at = fromManilaInput(v.received);
		if (!at) return notify('Check the received time', 'Use YYYY-MM-DD HH:MM, e.g. 2026-12-07 19:30');
		const input = { menuId, customerName: v.name, receivedAt: at, note: v.note, assignedFieldId: v.assigned || null, lines: items.map((i) => ({ menuItemId: i.id, qty: v.qty[i.id] ?? 0 })) };
		try {
			if (existing) updateOrder(existing.order.id, input); else createOrder(input);
			show(existing ? 'Order updated' : 'Order added');
			router.back();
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

	return (
		<Screen title={existing ? existing.order.number : 'New order'} footer={<Button label={`Save order · ${peso(total)}`} onPress={save} />}>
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
						<Stepper label={i.name} value={v.qty[i.id] ?? 0} onChange={(n) => setQty({ ...v.qty, [i.id]: n })} />
					</View>
				</Card>
			))}
			{existing?.lines.some((l) => l.resolution) ? <Txt variant="caption" className="text-muted">Lines already handled in Kulang are kept as decided.</Txt> : null}
			<Field label="Note" value={v.note} onChangeText={setNote} placeholder="Optional, e.g. less spicy, gate code" multiline />
			<View className="flex-row items-end gap-2">
				<View className="flex-1"><Field label="Received at (first come, first served)" value={v.received} onChangeText={setReceived} hint="YYYY-MM-DD HH:MM" /></View>
				<Button variant="secondary" icon={Clock} label="Now" onPress={() => setReceived(toManilaInput(new Date().toISOString()))} className="mb-6" />
			</View>
			<Txt variant="label">Delivered by</Txt>
			<Choices value={v.assigned} onChange={setAssigned} options={[{ value: '', label: 'Me (Main)' }, ...fields.map((f) => ({ value: f.id, label: f.label }))]} />
			{existing && status !== 'cancelled' ? (() => {
				const cust = existing.order.customer_id ? canonicalizer(input.customers, input.corrections)(existing.order.customer_id) : null;
				const ledger = cust ? ledgers.get(cust) : undefined;
				const pay = ledger?.orders.get(existing.order.id);
				return (
					<View className="gap-2 mt-4">
						{pay ? <Chip status={pay.status} label={pay.status === 'paid' ? 'Paid' : pay.status === 'partial' ? `Partial · ${peso(pay.charge - pay.paid)} left` : 'Unpaid'} /> : existing.order.status === 'open' ? <Txt variant="caption" className="text-muted">Not delivered yet. It counts as utang once delivered.</Txt> : null}
						<Button variant="secondary" icon={Share2} label="Share order slip" onPress={() => shareReceipt(orderSlip(existing.order.id, existing.customer, ledger)).catch((e: unknown) => notify('Could not share', String(e)))} />
						{!pay || pay.status !== 'paid' ? <Button variant="secondary" icon={HandCoins} label="Record bayad" onPress={() => router.push({ pathname: '/(main)/bayad/new', params: { name: existing.customer, orderId: existing.order.id } })} /> : null}
					</View>
				);
			})() : null}
			{existing && status !== 'cancelled' ? (
				<View className="gap-2 mt-4">
					{status === 'open' && !existing.order.assigned_field_id ? <Button variant="secondary" icon={Check} label="Mark delivered" onPress={() => { setOrderStatus(existing.order.id, 'delivered'); router.back(); }} /> : null}
					<Button variant="destructive" icon={Ban} label="Cancel order" onPress={cancel} />
				</View>
			) : null}
			{status === 'cancelled' && existing ? <Button variant="secondary" label="Restore order" onPress={() => setOrderStatus(existing.order.id, 'open')} /> : null}
		</Screen>
	);
}
