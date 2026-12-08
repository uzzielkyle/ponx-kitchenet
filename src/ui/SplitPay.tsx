import { useState } from 'react';
import { View } from 'react-native';
import { Plus, X } from 'lucide-react-native';
import { Txt, Money } from './Txt';
import { Button } from './Button';
import { Card, Choices, Field } from './bits';
import { usePayQr } from './PayQr';
import { parsePeso, centavosToInput } from '@/domain/money.parse';
import { peso } from '@/domain/money';
import type { SplitLine } from '@/domain/ledger/split';

/** A split line as typed: method code and the amount text (pesos). */
export interface PayDraft { method: string; amount: string }

export const toDrafts = (lines: SplitLine[]): PayDraft[] => lines.map((l) => ({ method: l.method, amount: l.amount ? centavosToInput(l.amount) : '' }));
/** Amounts in centavos; unparseable text becomes NaN so the domain check rejects it. */
export const toLines = (drafts: PayDraft[]): SplitLine[] => drafts.map((d) => ({ method: d.method, amount: d.amount.trim() === '' ? 0 : parsePeso(d.amount) ?? NaN }));

/**
 * Pay with one or more methods (decided 2026-12-08), e.g. credit + cash + GCash. Shows what is still due,
 * or what extra becomes credit. Picking a method with a saved QR shows it full screen.
 */
export function SplitPay({ drafts, onChange, options, due }: { drafts: PayDraft[]; onChange: (d: PayDraft[]) => void; options: { value: string; label: string }[]; due: number | null }) {
	const [active, setActive] = useState(0);
	const set = (i: number, patch: Partial<PayDraft>) => onChange(drafts.map((d, k) => (k === i ? { ...d, ...patch } : d)));
	const qr = usePayQr((m) => set(active, { method: m }));
	const total = toLines(drafts).reduce((t, l) => t + (Number.isFinite(l.amount) ? l.amount : 0), 0);
	const left = due === null ? 0 : due - total;
	const unused = options.find((o) => o.value !== 'credit' && !drafts.some((d) => d.method === o.value))?.value ?? 'cash';
	return (
		<View className="gap-2">
			{drafts.map((d, i) => (
				<Card key={i} className="p-3 gap-2">
					<View className="flex-row items-center justify-between">
						<Txt variant="label">{drafts.length > 1 ? `Payment ${i + 1}` : 'Payment'}</Txt>
						{drafts.length > 1 ? <Button small variant="tertiary" icon={X} label="Remove" onPress={() => onChange(drafts.filter((_, k) => k !== i))} /> : null}
					</View>
					<Choices value={d.method} onChange={(m: string) => { setActive(i); if (m === 'credit') set(i, { method: m }); else qr.pick(m); }} options={options} />
					<Field label="Amount (₱)" value={d.amount} onChangeText={(amount) => set(i, { amount })} keyboardType="decimal-pad" placeholder="0" />
				</Card>
			))}
			{qr.sheet}
			<View className="flex-row justify-between"><Txt variant="heading">Total</Txt><Money>{peso(total)}</Money></View>
			{due !== null && left > 0 ? <Txt className="text-warning-ink">Still due {peso(left)}</Txt> : null}
			{due !== null && left < 0 ? <Txt className="text-success-ink">{peso(-left)} extra becomes credit</Txt> : null}
			<Button small variant="secondary" icon={Plus} label={left > 0 ? `Pay the rest (${peso(left)}) another way` : 'Add another method'}
				onPress={() => onChange([...drafts, { method: unused, amount: left > 0 ? centavosToInput(left) : '' }])} />
		</View>
	);
}
