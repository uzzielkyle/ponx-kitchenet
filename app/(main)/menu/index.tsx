import { View } from 'react-native';
import { router } from 'expo-router';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { CalendarDays, Plus, ShieldAlert } from 'lucide-react-native';
import { BusinessHeader } from '@/ui/BusinessHeader';
import { Screen } from '@/ui/Screen';
import { Txt } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Card, EmptyState } from '@/ui/bits';
import { useColors } from '@/ui/useColors';
import { menusQuery } from '@/db/repos/menus';
import { backupDue } from '@/db/repos/backupInfo';
import { shortDate } from '@/domain/money';

const STATUS = { draft: 'Draft', posted: 'Posted', capacity_set: 'Cooked count set', closed: 'Closed' } as const;

export default function Menus() {
	const { data: menus } = useLiveQuery(menusQuery());
	const c = useColors();
	const add = () => router.push('/(main)/menu/new');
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
				: menus.map((m) => (
					<Card key={m.id} onPress={() => router.push({ pathname: '/(main)/menu/[id]', params: { id: m.id } })}>
						<View className="flex-row justify-between items-center">
							<Txt variant="heading">{shortDate(m.delivery_date)}</Txt>
							<Txt variant="label" className={m.status === 'draft' ? 'text-muted' : 'text-primary'}>{STATUS[m.status]}</Txt>
						</View>
					</Card>
				))}
		</Screen>
	);
}
