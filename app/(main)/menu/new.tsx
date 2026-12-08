import { useState } from 'react';
import { router } from 'expo-router';
import { useLiveQuery } from '@/ui/useLive';
import { Screen } from '@/ui/Screen';
import { Txt } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Choices } from '@/ui/bits';
import { MonthPicker } from '@/ui/MonthPicker';
import { notify } from '@/platform/dialog';
import { createMenu, menusQuery } from '@/db/repos/menus';
import { getSetting } from '@/db/repos/settings';
import { addDays, todayManila } from '@/domain/dates';
import { shortDate } from '@/domain/money';
import type { Aspect } from '@/domain/layout';

export default function NewMenu() {
	const [date, setDate] = useState(addDays(todayManila(), 1));
	const { data: menus } = useLiveQuery(menusQuery());
	const [copyFrom, setCopyFrom] = useState('');
	const existing = menus.find((m) => m.delivery_date === date);
	const create = () => {
		try {
			// Shape comes from Settings; change it later on the menu or its Preview.
			const id = createMenu(date, (getSetting('default_aspect') as Aspect | null) ?? '1:1', copyFrom || undefined);
			router.replace({ pathname: '/(main)/menu/[id]', params: { id } });
		} catch (e) { notify((e as Error).message); }
	};
	return (
		<Screen title="New menu" footer={existing ? <Button variant="secondary" label={`Open the ${shortDate(date)} menu`} onPress={() => router.replace({ pathname: '/(main)/menu/[id]', params: { id: existing.id } })} /> : <Button label="Create menu" onPress={create} />}>
			<Txt variant="label">Delivery date</Txt>
			<Txt className="text-muted">{shortDate(date)}</Txt>
			<MonthPicker value={date} onChange={setDate} min={todayManila()} marked={new Set(menus.map((m) => m.delivery_date))} />
			<Txt variant="caption" className="text-muted">A dot means that day already has a menu.</Txt>
			{existing ? <Txt className="text-warning-ink">There is already a menu for this day. Pick another date, or open that menu.</Txt> : null}
			<Txt variant="label">Start from</Txt>
			<Choices value={copyFrom} onChange={setCopyFrom}
				options={[{ value: '', label: 'Empty' }, ...menus.slice(0, 6).map((m) => ({ value: m.id, label: `Copy ${shortDate(m.delivery_date)}` }))]} />
		</Screen>
	);
}
