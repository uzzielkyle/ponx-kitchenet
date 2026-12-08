import { useState } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { BookOpen } from 'lucide-react-native';
import { Screen } from '@/ui/Screen';
import { Txt } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Card, Field, Segmented, SectionTitle } from '@/ui/bits';
import { useSnack } from '@/ui/snackbar';
import { notify } from '@/platform/dialog';
import { addCustomer, customersQuery, openingOf, setCustomerContact, setOpeningBalance } from '@/db/repos/customers';
import { getSetting } from '@/db/repos/settings';
import { parsePeso } from '@/domain/money.parse';
import { todayManila } from '@/domain/dates';

const asOfIso = (d: string) => (/^\d{4}-\d{2}-\d{2}$/.test(d) ? new Date(`${d}T00:00:00+08:00`).toISOString() : null);
const isoToDay = (iso: string) => new Date(new Date(iso).getTime() + 8 * 3600e3).toISOString().slice(0, 10);

/** Add a customer, or edit contact + opening balance (utang/credit from before the app). id = 'new' to add. */
export default function CustomerEdit() {
	const { id } = useLocalSearchParams<{ id: string }>();
	const isNew = id === 'new';
	const { data: people } = useLiveQuery(customersQuery());
	const c = people.find((p) => p.id === id);
	const show = useSnack((x) => x.show);
	const [o0] = useState(() => (isNew ? null : openingOf(id)));
	const [f, setF] = useState<{ name: string; address: string; phone: string } | null>(null);
	const form = f ?? { name: c?.name ?? '', address: c?.address ?? '', phone: c?.phone ?? '' };
	const [kind, setKind] = useState<'utang' | 'credit'>(o0 && (o0.amount ?? 0) < 0 ? 'credit' : 'utang');
	const [amount, setAmount] = useState(o0?.amount ? String(Math.abs(o0.amount) / 100) : '');
	const [asOf, setAsOf] = useState(o0?.effective_at ? isoToDay(o0.effective_at) : todayManila());
	const [note, setNote] = useState(o0?.reason ?? '');
	const ownRow = isNew || c?.origin_device_id === getSetting('device_id');

	const save = () => {
		const cents = amount.trim() ? parsePeso(amount) : 0;
		if (cents === null || cents < 0) return notify('Check the opening balance', 'Enter an amount like 250 or 1,500.50, or leave it empty.');
		const at = asOfIso(asOf);
		if (cents && !at) return notify('Check the "as of" date', 'Use YYYY-MM-DD');
		try {
			const cid = isNew ? addCustomer(form.name, form.address, form.phone) : id;
			if (!isNew && ownRow && f) setCustomerContact(cid, form.address, form.phone);
			setOpeningBalance(cid, kind === 'credit' ? -cents : cents, at ?? new Date().toISOString(), note);
			show(isNew ? `${form.name.trim()} added` : 'Saved');
			router.back();
		} catch (e) { notify((e as Error).message); }
	};
	if (!isNew && !c) return <Screen title="Customer"><Txt className="text-muted">Customer not found.</Txt></Screen>;
	return (
		<Screen title={isNew ? 'Add customer' : c!.name} footer={<Button label={isNew ? 'Add customer' : 'Save'} onPress={save} />}>
			{isNew ? <Field label="Name" value={form.name} onChangeText={(v) => setF({ ...form, name: v })} placeholder="e.g. Aling Nena" autoFocus /> : null}
			<Field label="Address (optional)" value={form.address} onChangeText={(v) => setF({ ...form, address: v })} editable={ownRow} />
			<Field label="Phone (optional)" value={form.phone} onChangeText={(v) => setF({ ...form, phone: v })} keyboardType="phone-pad" editable={ownRow} />
			{!ownRow ? <Txt variant="caption" className="text-muted">This name came from a Field phone. Accept or merge it in Audit to edit the contact.</Txt> : null}
			<SectionTitle>Balance from before the app</SectionTitle>
			<Card className="gap-3">
				<Txt variant="caption" className="text-muted">What they already owed, or had paid in advance, before you started using KitcheNet. Leave empty if none.</Txt>
				<Segmented value={kind} onChange={setKind} options={[{ value: 'utang', label: 'They owe (utang)' }, { value: 'credit', label: 'They have credit' }]} />
				<Field label="Amount (₱)" value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="0" />
				<Field label="As of" value={asOf} onChangeText={setAsOf} hint="YYYY-MM-DD" />
				<Field label="Note (optional)" value={note} onChangeText={setNote} placeholder="e.g. from the notebook" />
			</Card>
			{!isNew ? <Button variant="tertiary" icon={BookOpen} label="Open ledger" onPress={() => router.push({ pathname: '/(main)/utang/[id]', params: { id } })} /> : null}
		</Screen>
	);
}
