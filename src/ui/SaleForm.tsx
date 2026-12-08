import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { ShoppingBag } from 'lucide-react-native';
import { Screen } from './Screen';
import { Money, Txt } from './Txt';
import { Button } from './Button';
import { Card, Choices, EmptyState, Field, Segmented, Stepper } from './bits';
import { NameField } from './NameField';
import { useLiveQuery } from './useLive';
import { usePayMethods } from './usePayMethods';
import { useSnack } from './snackbar';
import { editSale, saleQuery, type PayMode } from '@/db/repos/field';
import { menuItemsQuery } from '@/db/repos/menus';
import { lineCharge } from '@/domain/ledger';
import { centavosToInput, parsePeso } from '@/domain/money.parse';
import { peso } from '@/domain/money';
import { notify } from '@/platform/dialog';

/** Edit a walk-in sale (decided 2026-12-08): dishes and quantities, name, payment. Main and Field. */
export function EditSale({ orderId }: { orderId: string }) {
	const { data: rows } = useLiveQuery(saleQuery(orderId), [orderId]);
	const o = rows[0]?.order;
	const { data: items } = useLiveQuery(menuItemsQuery(o?.menu_id ?? ''), [o?.menu_id]);
	if (!o) return <Screen title="Edit sale"><EmptyState icon={ShoppingBag} text="This sale is gone." /></Screen>;
	if (!items.length) return <Screen title="Edit sale"><Txt className="text-muted">Loading…</Txt></Screen>;
	// The join repeats each line once per bayad: dedupe by id.
	const lines = [...new Map(rows.filter((r) => r.line).map((r) => [r.line!.id, r.line!])).values()];
	const total = lines.reduce((t, l) => t + lineCharge(l), 0);
	const atSale = [...new Map(rows.filter((r) => r.pay && r.pay.paid_at === o.received_at).map((r) => [r.pay!.id, r.pay!])).values()];
	const paid = atSale.reduce((t, p) => t + p.amount, 0);
	const qty: Record<string, number> = {};
	for (const l of lines) qty[l.menu_item_id] = (qty[l.menu_item_id] ?? 0) + (l.filled_qty ?? l.qty);
	return <Form key={o.id} orderId={o.id} number={o.number} menuId={o.menu_id} items={items} initial={{
		qty, name: rows[0]?.customer === 'Walk-in' ? '' : rows[0]?.customer ?? '',
		mode: paid >= total ? 'paid' : paid > 0 ? 'partial' : 'utang', paid: paid > 0 && paid < total ? centavosToInput(paid) : '', method: atSale[0]?.method ?? 'cash',
	}} />;
}

function Form({ orderId, number, menuId, items, initial }: {
	orderId: string; number: string; menuId: string; items: { id: string; name: string; price: number }[];
	initial: { qty: Record<string, number>; name: string; mode: PayMode; paid: string; method: string };
}) {
	const [qty, setQty] = useState(initial.qty);
	const [name, setName] = useState(initial.name);
	const [mode, setMode] = useState<PayMode>(initial.mode);
	const [paid, setPaid] = useState(initial.paid);
	const [method, setMethod] = useState(initial.method);
	const pm = usePayMethods();
	const show = useSnack((s) => s.show);
	const total = items.reduce((t, i) => t + (qty[i.id] ?? 0) * i.price, 0);
	const save = () => {
		try {
			editSale(orderId, { menuId, name, mode, method, reference: '', paid: mode === 'partial' ? (parsePeso(paid) ?? 0) : 0, cart: items.map((i) => ({ menuItemId: i.id, qty: qty[i.id] ?? 0, price: i.price })) });
			show(`${number} saved`);
			router.back();
		} catch (e) { notify((e as Error).message); }
	};
	return (
		<Screen title={`Edit ${number}`} footer={<Button label={`Save · ${peso(total)}`} onPress={save} disabled={!total} />}>
			{items.map((i) => (
				<Card key={i.id} className="flex-row justify-between items-center gap-2 p-3">
					<View className="flex-1"><Txt variant="heading">{i.name}</Txt><Money>{peso(i.price)}</Money></View>
					<Stepper label={i.name} value={qty[i.id] ?? 0} onChange={(v) => setQty((q) => ({ ...q, [i.id]: v }))} />
				</Card>
			))}
			<Card className="gap-3">
				<Segmented value={mode} onChange={setMode} options={[{ value: 'paid', label: 'Paid' }, { value: 'partial', label: 'Partial' }, { value: 'utang', label: 'Utang' }]} />
				<NameField value={name} onChange={setName} label={mode === 'paid' ? 'Customer name (optional)' : 'Customer name'} />
				{mode === 'partial' ? <Field label="Amount paid" value={paid} onChangeText={setPaid} keyboardType="decimal-pad" placeholder="0.00" /> : null}
				{mode !== 'utang' ? <Choices value={method} onChange={setMethod} options={pm.options} /> : null}
			</Card>
		</Screen>
	);
}

/** Edit a bayad inline (amount, method, customer). */
export function EditPay({ initial, options, onSave, onCancel }: {
	initial: { amount: number; method: string; customer: string }; options: { value: string; label: string }[];
	onSave: (v: { amount: number; method: string; customerName: string }) => void; onCancel: () => void;
}) {
	const [amount, setAmount] = useState(centavosToInput(initial.amount));
	const [method, setMethod] = useState(initial.method);
	const [name, setName] = useState(initial.customer);
	return (
		<View className="gap-2">
			<Field label="Amount (₱)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" />
			<Choices value={method} onChange={setMethod} options={options} />
			<NameField value={name} onChange={setName} label="Customer" />
			<View className="flex-row gap-2">
				<Button className="flex-1" small variant="secondary" label="Cancel" onPress={onCancel} />
				<Button className="flex-1" small label="Save" onPress={() => onSave({ amount: parsePeso(amount) ?? 0, method, customerName: name })} />
			</View>
		</View>
	);
}
