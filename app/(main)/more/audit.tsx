import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useLiveQuery } from '@/ui/useLive';
import { ClipboardCheck } from 'lucide-react-native';
import { Screen } from '@/ui/Screen';
import { Money, Txt } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Card, Choices, EmptyState, SectionTitle, Toggle } from '@/ui/bits';
import { useSnack } from '@/ui/snackbar';
import { fieldDevicesQuery } from '@/db/repos/capacity';
import { menusQuery, type Menu } from '@/db/repos/menus';
import { customersQuery } from '@/db/repos/customers';
import { acceptShift, adoptCustomer, mergeInto, newNamesFrom, rejectedOf, restoreRejected, shiftClosesQuery, shiftSummary, undoAccept } from '@/db/repos/audit';
import { usePayMethods } from '@/ui/usePayMethods';
import { likelyDuplicates } from '@/domain/names';
import { peso, shortDate } from '@/domain/money';
import { confirm, notify } from '@/platform/dialog';
import { activeMenu, todayManila, toManilaInput } from '@/domain/dates';

/** Audit tab: the active menu only (decided 2026-12-08). Other days: Menu → Day summary. */
export default function Audit() {
	const { data: menus } = useLiveQuery(menusQuery());
	const menu = activeMenu(menus, todayManila());
	if (!menu) return <Screen title="Audit"><EmptyState icon={ClipboardCheck} text="No open menu. Past days are in Menu → Day summary." /></Screen>;
	return <Screen title={`Audit · ${shortDate(menu.delivery_date)}`}><AuditBody menu={menu} /></Screen>;
}

/** One menu's Field shifts to check and accept. Used by the Audit tab and Day summary. */
export function AuditBody({ menu }: { menu: Menu }) {
	const { data: fields } = useLiveQuery(fieldDevicesQuery());
	const { data: people } = useLiveQuery(customersQuery());
	const { data: closes } = useLiveQuery(shiftClosesQuery());
	const [fieldId, setFieldId] = useState('');
	const [tick, setTick] = useState(0);
	const [off, setOff] = useState<Set<string>>(new Set()); // unchecked = rejected (items) / not adopted yet (names)
	const show = useSnack((s) => s.show);
	const pm = usePayMethods();
	const fid = fieldId || fields[0]?.id || '';
	// Recomputed when inputs change or after an action (tick); repos read synchronously.
	const s = useMemo(() => (fid && menu ? shiftSummary(fid, menu.id) : null), [fid, menu, tick, closes, people]); // eslint-disable-line react-hooks/exhaustive-deps
	const names = useMemo(() => (fid ? newNamesFrom(fid) : []), [fid, tick, people]); // eslint-disable-line react-hooks/exhaustive-deps
	const mainPeople = people.filter((p) => p.origin_device_id !== fid);
	const done = closes.filter((c) => c.field_id === fid && c.menu_id === menu?.id);

	if (!fields.length) return <EmptyState icon={ClipboardCheck} text="No Field phones yet. Pair one in More → Field phones." />;
	const act = (fn: () => void, msg: string) => { try { fn(); setTick((t) => t + 1); show(msg); } catch (e) { notify((e as Error).message); } };
	const flip = (id: string) => setOff((o) => { const n = new Set(o); if (n.has(id)) n.delete(id); else n.add(id); return n; });
	// On = add as a new customer; off = rejected, its sales and bayad go under Walk-in. "Same as …" merges right away.
	const nameOn = (n: (typeof names)[number]) => !off.has(n.id);
	const accept = async () => {
		if (!menu || !s) return;
		const rejected = s.pending.filter((i) => off.has(i.id)).length;
		if (rejected && !(await confirm(`Reject ${rejected}?`, 'Unchecked items will not count. You can restore them below.', 'Accept the rest'))) return;
		act(() => acceptShift(fid, menu.id, new Set(s.pending.filter((i) => !off.has(i.id)).map((i) => i.id)), names.filter(nameOn).map((n) => n.id), names.filter((n) => !nameOn(n)).map((n) => n.id)), 'Shift accepted');
		setOff(new Set());
	};

	return (
		<>
			<Choices value={fid} onChange={setFieldId} options={fields.map((f) => ({ value: f.id, label: f.label }))} />
			<Txt variant="caption" className="text-muted">Only what this Field phone has synced shows here. Sync first.</Txt>
			{s ? (
				<>
					<SectionTitle>Sold by this phone</SectionTitle>
					{s.items.filter((i) => i.sold).map((i) => (
						<Card key={i.menuItemId} className="flex-row justify-between items-center">
							<Txt variant="heading" className="flex-1">{i.name}</Txt>
							<Txt style={{ fontVariant: ['tabular-nums'] }}>{i.sold} sold</Txt>
						</Card>
					))}
					<Card className="flex-row justify-between"><Txt>Walk-in sales</Txt><Money>{peso(s.salesValue)}</Money></Card>
					<SectionTitle>Collected (not yet accepted)</SectionTitle>
					<Card className="gap-2">
						{Object.entries(s.byMethod).map(([m, v]) => <View key={m} className="flex-row justify-between"><Txt>{pm.label(m)}</Txt><Money>{peso(v)}</Money></View>)}
						<View className="flex-row justify-between border-t border-border pt-2"><Txt variant="heading">Total</Txt><Money>{peso(s.collected)}</Money></View>
					</Card>
					<SectionTitle>To accept</SectionTitle>
					<Txt variant="caption" className="text-muted">Checked = counts. Unchecked = rejected (does not count; you can restore it).</Txt>
					{s.pending.length === 0 ? <Txt className="text-muted">Nothing new from this phone.</Txt> : s.pending.map((i) => (
						<Card key={i.id}>
							<Toggle label={i.label} value={!off.has(i.id)} onChange={() => flip(i.id)} hint={[i.food, i.dupe ? (i.table === 'order_lines' ? `⚠ ${i.dupe}. Keep the right one.` : `⚠ Also done by ${i.dupe}. Keep one.`) : ''].filter(Boolean).join('\n') || undefined} />
						</Card>
					))}
				</>
			) : null}
			<SectionTitle>New names from this phone</SectionTitle>
			{names.length === 0 ? <Txt className="text-muted">None to review.</Txt> : names.map((n) => {
				const dupes = likelyDuplicates(n, mainPeople);
				return (
					<Card key={n.id} className="gap-2">
						<Toggle label={n.name} value={nameOn(n)} onChange={() => flip(n.id)} hint={nameOn(n) ? 'Will be added as a new customer on accept' : 'Rejected: goes under Walk-in on accept'} />
						{dupes.map((d) => <Button key={d.id} small variant="secondary" label={`Same as ${d.name}`} onPress={() => act(() => mergeInto(n.id, d.id), `Merged into ${d.name}`)} />)}
						<Button small variant="tertiary" label="New customer" onPress={() => act(() => adoptCustomer(n.id), `Added ${n.name}`)} />
					</Card>
				);
			})}
			{s ? <Button label="Accept shift" onPress={accept} disabled={!s.pending.length && !names.length} /> : null}
			{done.length ? (
				<>
					<SectionTitle>Accepted</SectionTitle>
					{done.map((c) => (
						<Card key={c.id} className="gap-2">
							<View className="flex-row justify-between items-center">
								<Txt variant="caption" className="text-muted">{toManilaInput(c.accepted_at ?? c.updated_at).replace('T', ' ')}</Txt>
								<Button small variant="tertiary" label="Undo accept" onPress={async () => { if (await confirm('Undo accept?', 'Everything from this accept goes back to "To accept".', 'Undo')) act(() => undoAccept(c.id), 'Accept undone'); }} />
							</View>
							{rejectedOf(c.summary_json).map((r) => (
								<View key={r.correctionId} className="flex-row justify-between items-center gap-2">
									<Txt className="flex-1 text-muted line-through">{r.label}</Txt>
									<Button small variant="secondary" label="Restore" onPress={() => act(() => restoreRejected(r.correctionId, r.table, r.id), 'Restored')} />
								</View>
							))}
						</Card>
					))}
				</>
			) : null}
		</>
	);
}
