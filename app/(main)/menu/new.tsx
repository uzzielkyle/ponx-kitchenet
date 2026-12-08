import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useLiveQuery } from '@/ui/useLive';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { Screen } from '@/ui/Screen';
import { Txt } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Choices } from '@/ui/bits';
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
			<View className="flex-row items-center gap-3">
				<Button variant="secondary" icon={ChevronLeft} label="" a11y="Previous day" onPress={() => setDate(addDays(date, -1))} />
				<Txt variant="title" className="flex-1 text-center">{shortDate(date)}</Txt>
				<Button variant="secondary" icon={ChevronRight} label="" a11y="Next day" onPress={() => setDate(addDays(date, 1))} />
			</View>
			{existing ? <Txt className="text-warning-ink">There is already a menu for this day. Pick another date, or open that menu.</Txt> : null}
			<Txt variant="label">Start from</Txt>
			<Choices value={copyFrom} onChange={setCopyFrom}
				options={[{ value: '', label: 'Empty' }, ...menus.slice(0, 6).map((m) => ({ value: m.id, label: `Copy ${shortDate(m.delivery_date)}` }))]} />
		</Screen>
	);
}
