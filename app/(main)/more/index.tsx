import { View } from 'react-native';
import { router, type Href } from 'expo-router';
import { BookOpen, ChevronRight, ClipboardCheck, RefreshCw, Settings, Smartphone, Users, type LucideIcon } from 'lucide-react-native';
import { Screen } from '@/ui/Screen';
import { Txt } from '@/ui/Txt';
import { Card } from '@/ui/bits';
import { useColors } from '@/ui/useColors';

const LINKS: [string, string, LucideIcon, Href][] = [
	['Customers', 'Add customers and their old utang or credit', Users, '/(main)/more/customers'],
	['Glossary', 'Dishes, photos and prices', BookOpen, '/(main)/more/glossary'],
	['Field phones', 'Pair, allocate, revoke', Smartphone, '/(main)/more/fields'],
	['Sync', 'Exchange data with a Field phone', RefreshCw, '/(main)/more/sync'],
	['Audit', 'Check and accept each Field phone’s day', ClipboardCheck, '/(main)/more/audit'],
	['Settings', 'Business info, caption, backup, PIN', Settings, '/(main)/more/settings'],
];

export default function More() {
	const c = useColors();
	return (
		<Screen title="More">
			{LINKS.map(([title, sub, Icon, href]) => (
				<Card key={title} onPress={() => router.push(href)} className="p-3">
					<View className="flex-row items-center gap-3">
						<Icon size={24} color={c.primary} strokeWidth={1.75} />
						<View className="flex-1"><Txt variant="heading">{title}</Txt><Txt variant="caption" className="text-muted">{sub}</Txt></View>
						<ChevronRight size={20} color={c.muted} />
					</View>
				</Card>
			))}
		</Screen>
	);
}
