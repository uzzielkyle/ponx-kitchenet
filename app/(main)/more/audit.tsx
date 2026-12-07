import { useMemo, useState } from 'react';
import { View } from 'react-native';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { ClipboardCheck } from 'lucide-react-native';
import { Screen } from '@/ui/Screen';
import { Money, Txt } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Card, Choices, EmptyState, SectionTitle } from '@/ui/bits';
import { MenuPicker } from '@/ui/MenuPicker';
import { useSnack } from '@/ui/snackbar';
import { fieldDevicesQuery } from '@/db/repos/capacity';
import { menusQuery } from '@/db/repos/menus';
import { customersQuery } from '@/db/repos/customers';
import { acceptShift, adoptCustomer, mergeInto, newNamesFrom, shiftClosesQuery, shiftSummary } from '@/db/repos/audit';
import { METHODS } from '@/db/repos/payments';
import { usePickedMenu } from '@/state/menuPick';
import { likelyDuplicates } from '@/domain/names';
import { peso } from '@/domain/money';
import { confirm, notify } from '@/platform/dialog';
import { toManilaInput } from '@/domain/dates';

export default function Audit() {
	const { data: fields } = useLiveQuery(fieldDevicesQuery());
	const { data: menus } = useLiveQuery(menusQuery());
	const { data: people } = useLiveQuery(customersQuery());
	const { data: closes } = useLiveQuery(shiftClosesQuery());
	const menu = usePickedMenu(menus);
	const [fieldId, setFieldId] = useState('');
	const [tick, setTick] = useState(0);
	const show = useSnack((s) => s.show);
	const fid = fieldId || fields[0]?.id || '';
	// Recomputed when inputs change or after an action (tick); repos read synchronously.
	const s = useMemo(() => (fid && menu ? shiftSummary(fid, menu.id) : null), [fid, menu, tick, closes, people]); // eslint-disable-line react-hooks/exhaustive-deps
	const names = useMemo(() => (fid ? newNamesFrom(fid) : []), [fid, tick, people]); // eslint-disable-line react-hooks/exhaustive-deps
	const mainPeople = people.filter((p) => p.origin_device_id !== fid);
	const done = closes.filter((c) => c.field_id === fid && c.menu_id === menu?.id);

	if (!fields.length) return <Screen title="Audit"><EmptyState icon={ClipboardCheck} text="No Field phones yet. Pair one in More → Field phones." /></Screen>;
	const act = (fn: () => void, msg: string) => { try { fn(); setTick((t) => t + 1); show(msg); } catch (e) { notify((e as Error).message); } };
	const accept = async () => {
		if (!menu || !s) return;
		if (names.length && !(await confirm('New names not reviewed', 'Accept anyway? You can merge them later in Utang.', 'Accept'))) return;
		act(() => acceptShift(fid, menu.id), 'Shift accepted');
	};

	return (
		<Screen title="Audit" footer={s && menu ? <Button label="Accept shift" onPress={accept} disabled={!s.orderIds.length && !s.paymentIds.length} /> : undefined}>
			<Choices value={fid} onChange={setFieldId} options={fields.map((f) => ({ value: f.id, label: f.label }))} />
			<MenuPicker menus={menus} current={menu} />
			<Txt variant="caption" className="text-muted">Only what this Field phone has synced shows here. Sync first.</Txt>
			{s ? (
				<>
					<SectionTitle>Sold vs given</SectionTitle>
					{s.items.filter((i) => i.allocated || i.sold).map((i) => (
						<Card key={i.menuItemId} className="flex-row justify-between items-center">
							<Txt variant="heading" className="flex-1">{i.name}</Txt>
							<Txt style={{ fontVariant: ['tabular-nums'] }} className={i.sold > i.allocated ? 'text-warning-ink' : ''}>{i.sold} sold of {i.allocated} · {i.sold > i.allocated ? `${i.sold - i.allocated} more than given` : `${i.unsold} not sold`}</Txt>
						</Card>
					))}
					<Card className="flex-row justify-between"><Txt>Walk-in sales</Txt><Money>{peso(s.salesValue)}</Money></Card>
					<SectionTitle>Collected (not yet accepted)</SectionTitle>
					<Card className="gap-2">
						{METHODS.map((m) => <View key={m.value} className="flex-row justify-between"><Txt>{m.label}</Txt><Money>{peso(s.byMethod[m.value])}</Money></View>)}
						<View className="flex-row justify-between border-t border-border pt-2"><Txt variant="heading">Total</Txt><Money>{peso(s.collected)}</Money></View>
					</Card>
					<Txt className="text-muted">{s.deliveries} deliveries marked by this phone.</Txt>
				</>
			) : null}
			<SectionTitle>New names from this phone</SectionTitle>
			{names.length === 0 ? <Txt className="text-muted">None to review.</Txt> : names.map((n) => {
				const dupes = likelyDuplicates(n, mainPeople);
				return (
					<Card key={n.id} className="gap-2">
						<Txt variant="heading">{n.name}</Txt>
						{dupes.map((d) => <Button key={d.id} small variant="secondary" label={`Same as ${d.name}`} onPress={() => act(() => mergeInto(n.id, d.id), `Merged into ${d.name}`)} />)}
						<Button small variant="tertiary" label="New customer" onPress={() => act(() => adoptCustomer(n.id), `Added ${n.name}`)} />
					</Card>
				);
			})}
			{done.length ? (
				<>
					<SectionTitle>Accepted</SectionTitle>
					{done.map((c) => <Txt key={c.id} variant="caption" className="text-muted">{toManilaInput(c.accepted_at ?? c.updated_at).replace('T', ' ')}</Txt>)}
				</>
			) : null}
		</Screen>
	);
}
