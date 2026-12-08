import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Lock, ShoppingBag, X } from 'lucide-react-native';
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
import { discardOrder } from '@/db/repos/undo';
import { type Method } from '@/db/repos/payments';
import { recordSale, type PayMode } from '@/db/repos/field';
import { parsePeso } from '@/domain/money.parse';
import { peso, shortDate } from '@/domain/money';
import { notify } from '@/platform/dialog';
import { useSellGroup, useSellLayout } from '@/ui/FieldDisplaySettings';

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
	const layout = useSellLayout();
	const group = useSellGroup();
	// Grouped by category (dishes already come in category order), or one list.
	const sections: [string, typeof rows][] = group
		? [...rows.reduce((m, r) => m.set(r.category ?? 'Other', [...(m.get(r.category ?? 'Other') ?? []), r]), new Map<string, typeof rows>())]
		: [['', rows]];
	// From the current cart, not the last render's copy: quick double taps must add exactly one each.
	const bump = (id: string, d: number) => setCart((c) => ({ ...c, [id]: Math.max(0, (c[id] ?? 0) + d) }));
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
			const before = { cart, name };
			// Undo (decided 2026-12-08): the sale is deleted and the cart comes back.
			show(`Sold ${r.number} · ${peso(total)}`, () => { discardOrder(r.orderId); setCart(before.cart); setName(before.name); });
			setCart({}); setName(''); setMode('paid'); setPaid(''); setRef('');
		} catch (e) { notify((e as Error).message); }
	};

	return (
		<Screen title={`Sell · ${shortDate(menu.delivery_date)}`} footer={<View className="flex-row gap-2">
			{total ? <Button variant="secondary" icon={X} label="Clear" onPress={() => setCart({})} /> : null}
			<Button className="flex-1" label={total ? `Record sale · ${peso(total)}` : 'Record sale'} onPress={save} disabled={!total} />
		</View>}>
			{rows.length === 0 ? <Txt className="text-muted">This menu has no dishes yet. Sync again later.</Txt> : null}
			{sections.map(([title, list]) => (
				<View key={title || 'all'} className="gap-2">
					{title ? <Txt variant="label" className="text-muted uppercase">{title}</Txt> : null}
					{layout !== 'list' ? (
						<View className="flex-row flex-wrap" style={{ marginHorizontal: -4 }}>
							{list.map((r) => {
								const n = cart[r.id] ?? 0;
								return (
									<View key={r.id} style={{ width: layout === '3' ? '33.333%' : '50%', padding: 4 }}>
										{/* Square: tap adds one; − takes one back (decided 2026-12-08). */}
										<Pressable onPress={() => bump(r.id, 1)} accessibilityRole="button" accessibilityLabel={`Add ${r.name}, ${n} in cart`}
											className={`aspect-square rounded-card border p-2 justify-between ${n ? 'bg-primary-tint border-primary' : 'bg-surface border-border'}`}>
											<Txt variant={layout === '3' ? 'label' : 'heading'} numberOfLines={3}>{r.name}</Txt>
											<View>
												<Money>{peso(r.price)}</Money>
												<Txt variant="caption" className="text-muted">{r.sold} sold</Txt>
											</View>
										</Pressable>
										{n ? <>
											<View pointerEvents="none" className="absolute top-1 right-1 min-w-9 h-9 px-2 rounded-full bg-primary items-center justify-center"><Txt className="text-on-primary font-bold">{n}</Txt></View>
											<Pressable onPress={() => bump(r.id, -1)} onLongPress={() => bump(r.id, -n)} accessibilityRole="button" accessibilityLabel={`One less ${r.name}`} accessibilityHint="Hold to remove all"
												className="absolute bottom-1 right-1 w-12 h-12 rounded-full bg-surface border border-primary items-center justify-center">
												<Txt variant="title" className="text-primary">−</Txt>
											</Pressable>
										</> : null}
									</View>
								);
							})}
						</View>
					) : list.map((r) => (
						<Card key={r.id} className="gap-2">
							<View className="flex-row justify-between items-start gap-2">
								<Txt variant="heading" className="flex-1">{r.name}</Txt>
								<Money>{peso(r.price)}</Money>
							</View>
							<View className="flex-row justify-between items-center">
								<Txt className="text-muted">{r.sold} sold</Txt>
								<Stepper label={r.name} value={cart[r.id] ?? 0} onChange={(v) => bump(r.id, v - (cart[r.id] ?? 0))} />
							</View>
						</Card>
					))}
				</View>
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
