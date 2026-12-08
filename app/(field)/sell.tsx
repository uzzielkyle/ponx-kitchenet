import { useState } from 'react';
import { View } from 'react-native';
import { Lock, ShoppingBag } from 'lucide-react-native';
import { router } from 'expo-router';
import { Screen } from '@/ui/Screen';
import { Money, Txt } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Card, Choices, EmptyState, Field, Segmented, Stepper } from '@/ui/bits';
import { NameField } from '@/ui/NameField';
import { useField } from '@/ui/useField';
import { usePayQr } from '@/ui/PayQr';
import { usePayMethods } from '@/ui/usePayMethods';
import { useSnack } from '@/ui/snackbar';
import { type Method } from '@/db/repos/payments';
import { recordSale, type PayMode } from '@/db/repos/field';
import { parsePeso } from '@/domain/money.parse';
import { peso } from '@/domain/money';
import { notify } from '@/platform/dialog';

export default function Sell() {
	const { menu, rows, locked } = useField(true);
	const show = useSnack((s) => s.show);
	const [cart, setCart] = useState<Record<string, number>>({});
	const [name, setName] = useState('');
	const [mode, setMode] = useState<PayMode>('paid');
	const [method, setMethod] = useState<Method>('cash');
	const qr = usePayQr(setMethod);
	const pm = usePayMethods();
	const [paid, setPaid] = useState('');
	const [ref, setRef] = useState('');
	const total = rows.reduce((t, r) => t + (cart[r.id] ?? 0) * r.price, 0);

	if (!menu) return <Screen title="Sell"><EmptyState icon={ShoppingBag} text="No menu for today yet. Sync with the Main phone to get today’s menu." action="Sync now" onAction={() => router.push('/(field)/sync')} /></Screen>;
	if (menu.status === 'closed') return <Screen title="Sell"><EmptyState icon={Lock} text="Mom ended this day. No more sales on this menu." /></Screen>;
	if (locked) return <Screen title="Sell"><EmptyState icon={Lock} text="Shift ended. Selling opens again when the next menu arrives. Sync so Main can audit." action="Sync now" onAction={() => router.push('/(field)/sync')} /></Screen>;

	const save = () => {
		try {
			const r = recordSale({
				menuId: menu.id, name, mode, method, reference: ref,
				paid: mode === 'partial' ? (parsePeso(paid) ?? 0) : 0,
				cart: rows.map((x) => ({ menuItemId: x.id, qty: cart[x.id] ?? 0, price: x.price })),
			});
			show(`Sold ${r.number} · ${peso(total)}`);
			setCart({}); setName(''); setMode('paid'); setPaid(''); setRef('');
		} catch (e) { notify((e as Error).message); }
	};

	return (
		<Screen title="Sell" footer={<Button label={total ? `Record sale · ${peso(total)}` : 'Record sale'} onPress={save} disabled={!total} />}>
			{rows.length === 0 ? <Txt className="text-muted">This menu has no dishes yet. Sync again later.</Txt> : null}
			{rows.map((r) => (
				<Card key={r.id} className="gap-2">
					<View className="flex-row justify-between items-start gap-2">
						<Txt variant="heading" className="flex-1">{r.name}</Txt>
						<Money>{peso(r.price)}</Money>
					</View>
					<View className="flex-row justify-between items-center">
						<Txt className="text-muted">{r.sold} sold</Txt>
						<Stepper label={r.name} value={cart[r.id] ?? 0} onChange={(v) => setCart({ ...cart, [r.id]: v })} />
					</View>
				</Card>
			))}
			{total ? (
				<Card className="gap-3">
					<Segmented value={mode} onChange={setMode} options={[{ value: 'paid', label: 'Paid' }, { value: 'partial', label: 'Partial' }, { value: 'utang', label: 'Utang' }]} />
					<NameField value={name} onChange={setName} label={mode === 'paid' ? 'Customer name (optional)' : 'Customer name'} />
					{mode === 'partial' ? <Field label="Amount paid" value={paid} onChangeText={setPaid} keyboardType="decimal-pad" placeholder="0.00" /> : null}
					{mode !== 'utang' ? (
						<>
							<Choices value={method} onChange={qr.pick} options={pm.options} />
							{qr.sheet}
							{method !== 'cash' ? <Field label="Reference no. (optional)" value={ref} onChangeText={setRef} /> : null}
						</>
					) : null}
				</Card>
			) : null}
		</Screen>
	);
}
