import { View } from 'react-native';
import { router } from 'expo-router';
import { useLiveQuery } from '@/ui/useLive';
import { useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, Plus, ShieldAlert } from 'lucide-react-native';
import { BusinessHeader } from '@/ui/BusinessHeader';
import { Screen } from '@/ui/Screen';
import { Txt } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Card, EmptyState, SectionTitle } from '@/ui/bits';
import { useColors } from '@/ui/useColors';
import { menusQuery } from '@/db/repos/menus';
import { backupDue } from '@/db/repos/backupInfo';
import { shortDate } from '@/domain/money';
import { addDays, todayManila, weekStart } from '@/domain/dates';

const STATUS = { draft: 'Not posted', posted: 'Posted', capacity_set: 'Posted · prepared count set', closed: 'Day ended' } as const;

export default function Menus() {
	const { data: menus } = useLiveQuery(menusQuery());
	const c = useColors();
	const add = () => router.push('/(main)/menu/new');
	const thisWeek = weekStart(todayManila());
	const [week, setWeek] = useState(thisWeek);
	const end = addDays(week, 6);
	const shown = menus.filter((m) => m.delivery_date >= week && m.delivery_date <= end);
	// On the current week, later menus (e.g. Monday's, made on Sunday) stay visible.
	const upcoming = week === thisWeek ? menus.filter((m) => m.delivery_date > end) : [];
	const card = (m: (typeof menus)[number]) => (
		<Card key={m.id} onPress={() => router.push({ pathname: '/(main)/menu/[id]', params: { id: m.id } })}>
			<View className="flex-row justify-between items-center">
				<Txt variant="heading">{shortDate(m.delivery_date)}</Txt>
				<Txt variant="label" className={m.status === 'draft' ? 'text-muted' : 'text-primary'}>{STATUS[m.status]}</Txt>
			</View>
		</Card>
	);
	return (
		<Screen title="Menu" footer={<Button label="New menu" icon={Plus} onPress={add} />}>
			<View className="py-2"><BusinessHeader /></View>
			{menus.length > 0 && backupDue() ? (
				<Card onPress={() => router.push('/(main)/more/settings')} className="bg-warning-tint border-warning">
					<View className="flex-row gap-3 items-center">
						<ShieldAlert size={24} color={c['warning-ink']} strokeWidth={1.75} />
						<Txt className="flex-1 text-warning-ink">No backup in the last 7 days. Tap to back up now.</Txt>
					</View>
				</Card>
			) : null}
			{menus.length === 0
				? <EmptyState icon={CalendarDays} text="No menus yet. Make tomorrow's menu from your glossary." />
				: <>
					<View className="flex-row items-center gap-2">
						<Button small variant="secondary" icon={ChevronLeft} label="" a11y="Previous week" onPress={() => setWeek(addDays(week, -7))} />
						<View className="flex-1 items-center">
							<Txt variant="heading">{shortDate(week)} – {shortDate(end)}</Txt>
							{week === thisWeek ? <Txt variant="caption" className="text-muted">This week</Txt> : null}
						</View>
						<Button small variant="secondary" icon={ChevronRight} label="" a11y="Next week" onPress={() => setWeek(addDays(week, 7))} />
					</View>
					{week !== thisWeek ? <Button small variant="tertiary" label="Back to this week" onPress={() => setWeek(thisWeek)} /> : null}
					{upcoming.length ? <><SectionTitle>Upcoming</SectionTitle>{upcoming.map(card)}<SectionTitle>This week</SectionTitle></> : null}
					{shown.length ? shown.map(card) : <Txt className="text-muted text-center py-6">No menus this week.</Txt>}
				</>}
		</Screen>
	);
}
