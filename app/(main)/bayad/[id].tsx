import { View } from 'react-native';
import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { Ban, Check, Share2, Undo2 } from 'lucide-react-native';
import { Screen } from '@/ui/Screen';
import { Txt } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Card, Field } from '@/ui/bits';
import { useLedger } from '@/ui/useLedger';
import { undoCorrection, voidPayment } from '@/db/repos/payments';
import { usePayMethods } from '@/ui/usePayMethods';
import { paymentReceipt, shareReceipt } from '@/services/receipts';
import { peso } from '@/domain/money';
import { toManilaInput } from '@/domain/dates';
import { canonicalizer } from '@/domain/ledger';
import { confirm, notify } from '@/platform/dialog';

export default function PaymentDetail() {
	const { id } = useLocalSearchParams<{ id: string }>();
	const { payments, ledgers, corrections, input } = useLedger();
	const pm = usePayMethods();
	const [reason, setReason] = useState('');
	const row = payments.find((p) => p.payment.id === id);
	if (!row) return <Screen title="Bayad"><Txt className="text-muted">Payment not found.</Txt></Screen>;
	const p = row.payment;
	const canon = canonicalizer(input.customers, input.corrections);
	const ledger = ledgers.get(canon(p.customer_id));
	const voidRow = corrections.find((c) => c.kind === 'void' && c.target_table === 'payments' && c.target_id === p.id);

	const share = () => shareReceipt(paymentReceipt(p.id, row.customer ?? '', ledger)).catch((e: unknown) => notify('Could not share', String(e)));
	const doVoid = async () => {
		if (!reason.trim()) return notify('Say why this payment is voided');
		if (await confirm('Void this payment?', `${peso(p.amount)} from ${row.customer} will no longer count.`, 'Void')) voidPayment(p.id, reason.trim());
	};
	return (
		<Screen title={p.number} footer={<View className="flex-row gap-2">
			{voidRow ? null : <Button className="flex-1" variant="secondary" label="Share receipt" icon={Share2} onPress={share} />}
			<Button className="flex-1" label="Done" icon={Check} onPress={() => (router.canGoBack() ? router.back() : router.navigate('/(main)/bayad'))} />
		</View>}>
			<Card className="gap-1">
				<Txt variant="title">{peso(p.amount)}</Txt>
				<Txt>{row.customer}</Txt>
				<Txt className="text-muted">{pm.label(p.method)}{p.reference ? ` · ${p.reference}` : ''} · {toManilaInput(p.paid_at)}</Txt>
				{ledger ? <Txt className={ledger.balance > 0 ? 'text-danger-ink' : 'text-success-ink'}>{ledger.balance > 0 ? `Still owes ${peso(ledger.balance)}` : ledger.balance < 0 ? `Credit ${peso(-ledger.balance)}` : 'Fully paid'}</Txt> : null}
			</Card>
			<Button variant="secondary" label="Open customer" onPress={() => router.push({ pathname: '/(main)/more/customers/history/[id]', params: { id: canon(p.customer_id) } })} />
			{voidRow ? (
				<Card className="bg-danger-tint border-danger gap-2">
					<Txt className="text-danger-ink">Voided: {voidRow.reason}</Txt>
					<Button small variant="secondary" icon={Undo2} label="Undo void" onPress={() => undoCorrection(voidRow.id)} />
				</Card>
			) : (
				<>
					<Field label="Reason to void" value={reason} onChangeText={setReason} placeholder="e.g. typed twice" />
					<Button variant="destructive" icon={Ban} label="Void payment" onPress={doVoid} />
				</>
			)}
		</Screen>
	);
}
