import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { Screen } from '@/ui/Screen';
import { Txt } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Choices, Segmented } from '@/ui/bits';
import { createMenu, menusQuery } from '@/db/repos/menus';
import { getSetting } from '@/db/repos/settings';
import { addDays, todayManila } from '@/domain/dates';
import { shortDate } from '@/domain/money';
import type { Aspect } from '@/domain/layout';

export default function NewMenu() {
	const [date, setDate] = useState(addDays(todayManila(), 1));
	const [aspect, setAspect] = useState<Aspect>((getSetting('default_aspect') as Aspect) ?? '1:1');
	const { data: menus } = useLiveQuery(menusQuery());
	const [copyFrom, setCopyFrom] = useState('');
	const create = () => {
		const id = createMenu(date, aspect, copyFrom || undefined);
		router.replace({ pathname: '/(main)/menu/[id]', params: { id } });
	};
	return (
		<Screen title="New menu" footer={<Button label="Create menu" onPress={create} />}>
			<Txt variant="label">Delivery date</Txt>
			<View className="flex-row items-center gap-3">
				<Button variant="secondary" icon={ChevronLeft} label="" a11y="Previous day" onPress={() => setDate(addDays(date, -1))} />
				<Txt variant="title" className="flex-1 text-center">{shortDate(date)}</Txt>
				<Button variant="secondary" icon={ChevronRight} label="" a11y="Next day" onPress={() => setDate(addDays(date, 1))} />
			</View>
			<Txt variant="label">Collage shape</Txt>
			<Segmented value={aspect} onChange={setAspect} options={[{ value: '1:1', label: 'Square 1:1' }, { value: '3:4', label: 'Portrait 3:4' }]} />
			<Txt variant="label">Start from</Txt>
			<Choices value={copyFrom} onChange={setCopyFrom}
				options={[{ value: '', label: 'Empty' }, ...menus.slice(0, 6).map((m) => ({ value: m.id, label: `Copy ${shortDate(m.delivery_date)}` }))]} />
		</Screen>
	);
}
