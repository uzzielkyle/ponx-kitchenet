import { Redirect, Tabs } from 'expo-router';
import { BookOpen, CalendarDays, Settings } from 'lucide-react-native';
import { useApp } from '@/state/app';
import { useColors } from '@/ui/useColors';
import { TabIcon } from '@/ui/TabIcon';

export default function MainLayout() {
	const role = useApp((s) => s.role);
	const c = useColors();
	if (role !== 'main') return <Redirect href="/" />;
	return (
		<Tabs screenOptions={{
			headerShown: false, tabBarActiveTintColor: c.primary, tabBarInactiveTintColor: c.muted,
			tabBarStyle: { backgroundColor: c.bg, borderTopColor: c.border, height: 64, paddingBottom: 8 },
			tabBarLabelStyle: { fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12 },
		}}>
			<Tabs.Screen name="menu" options={{ title: 'Menu', tabBarIcon: ({ focused }) => <TabIcon icon={CalendarDays} focused={focused} /> }} />
			<Tabs.Screen name="glossary" options={{ title: 'Glossary', tabBarIcon: ({ focused }) => <TabIcon icon={BookOpen} focused={focused} /> }} />
			<Tabs.Screen name="settings" options={{ title: 'Settings', tabBarIcon: ({ focused }) => <TabIcon icon={Settings} focused={focused} /> }} />
		</Tabs>
	);
}
