import { useState } from 'react';
import { View } from 'react-native';
import { ChevronRight, Pencil, Undo2 } from 'lucide-react-native';
import { EditPay } from './SaleForm';
import { Card } from './bits';
import { Button } from './Button';
import { Money, Txt } from './Txt';
import { confirm, notify } from '@/platform/dialog';
import { useSnack } from './snackbar';
import { peso } from '@/domain/money';
import { toManilaInput } from '@/domain/dates';
import type { BentaLine } from '@/domain/ledger/benta';

export interface LedgerItem {
	line: BentaLine;
	/** Under the title, e.g. "F1-000003 · Cash" or "utang ₱80". */
	sub: string;
	tone?: 'ok' | 'due' | 'muted';
	details: string[];
	/** What Undo removes, for the confirm; absent = no Undo (then `lock` says why). */
	undo?: { what: string; run: () => void };
	lock?: string;
	open?: { label: string; run: () => void };
	/** Walk-in: opens Edit sale. */
	edit?: () => void;
	/** Bayad/credit: edited right here. */
	payEdit?: { initial: { amount: number; method: string; customer: string }; options: { value: string; label: string }[]; save: (v: { amount: number; method: string; customerName: string }) => void };
}

/** Benta ledger (decided 2026-12-08): numbered lines; tap one for its details and Undo. Main and Field. */
export function BentaLedger({ items }: { items: LedgerItem[] }) {
	const [open, setOpen] = useState<string | null>(null);
	const [editing, setEditing] = useState<string | null>(null);
	const show = useSnack((s) => s.show);
	return items.map(({ line: l, sub, tone, details, undo, lock, open: go, edit, payEdit }) => {
		const isOpen = open === l.key;
		return (
			<Card key={l.key} onPress={() => setOpen(isOpen ? null : l.key)} className="p-3 gap-1">
				<View className="flex-row justify-between items-center gap-2">
					<Txt variant="heading" className="flex-1" numberOfLines={1}>{l.title}</Txt>
					<Money>{peso(l.amount)}</Money>
				</View>
				<Txt variant="caption" className={tone === 'due' ? 'text-danger-ink' : tone === 'ok' ? 'text-success-ink' : 'text-muted'}>{toManilaInput(l.at).slice(11)} · {sub}</Txt>
				{isOpen ? (
					<View className="gap-2 pt-2 border-t border-border">
						{details.map((d) => <Txt key={d} className="text-muted">{d}</Txt>)}
						{go ? <Button small variant="secondary" icon={ChevronRight} label={go.label} onPress={go.run} /> : null}
						{edit ? <Button small variant="secondary" icon={Pencil} label="Edit" onPress={edit} /> : null}
						{payEdit && editing !== l.key ? <Button small variant="secondary" icon={Pencil} label="Edit" onPress={() => setEditing(l.key)} /> : null}
						{payEdit && editing === l.key ? <EditPay initial={payEdit.initial} options={payEdit.options} onCancel={() => setEditing(null)}
							onSave={(v) => { try { payEdit.save(v); setEditing(null); show(`${l.title} saved`); } catch (e) { notify((e as Error).message); } }} /> : null}
						{undo ? (
							<Button small variant="secondary" icon={Undo2} label="Undo" onPress={async () => {
								if (!(await confirm(`Undo ${l.title}?`, `${undo.what} will be removed as if it never happened.`, 'Undo'))) return;
								try { undo.run(); setOpen(null); show(`${l.title} undone`); } catch (e) { notify((e as Error).message); }
							}} />
						) : lock ? <Txt variant="caption" className="text-muted">{lock}</Txt> : null}
					</View>
				) : null}
			</Card>
		);
	});
}
