import { useEffect } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Redirect, Tabs } from 'expo-router';
import { AlertTriangle, CalendarDays, ClipboardList, HandCoins, Menu, Wallet } from 'lucide-react-native';
import { useApp } from '@/state/app';
import { useColors } from '@/ui/useColors';
import { TabIcon } from '@/ui/TabIcon';
import { ensurePayMethods } from '@/db/repos/payments';

export default function MainLayout() {
	const role = useApp((s) => s.role);
	const c = useColors();
	const insets = useSafeAreaInsets(); // fixed height would otherwise sit under Android's nav buttons
	useEffect(() => { if (role === 'main') ensurePayMethods(); }, [role]); // phones set up before methods were editable
	if (role !== 'main') return <Redirect href="/" />;
	return (
		<Tabs screenOptions={{
			popToTopOnBlur: true, // leaving a tab resets it to its first page
			headerShown: false, tabBarActiveTintColor: c.primary, tabBarInactiveTintColor: c.muted,
			tabBarStyle: { backgroundColor: c.bg, borderTopColor: c.border, height: 64 + insets.bottom, paddingBottom: 8 + insets.bottom },
			tabBarLabelStyle: { fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 12 },
		}}>
			<Tabs.Screen name="menu" options={{ title: 'Menu', tabBarIcon: ({ focused }) => <TabIcon icon={CalendarDays} focused={focused} /> }} />
			<Tabs.Screen name="orders" options={{ title: 'Orders', tabBarIcon: ({ focused }) => <TabIcon icon={ClipboardList} focused={focused} /> }} />
			<Tabs.Screen name="kulang" options={{ title: 'Kulang', tabBarIcon: ({ focused }) => <TabIcon icon={AlertTriangle} focused={focused} /> }} />
			<Tabs.Screen name="bayad" options={{ title: 'Bayad', tabBarIcon: ({ focused }) => <TabIcon icon={HandCoins} focused={focused} /> }} />
			<Tabs.Screen name="utang" options={{ title: 'Utang', tabBarIcon: ({ focused }) => <TabIcon icon={Wallet} focused={focused} /> }} />
			<Tabs.Screen name="more" options={{ title: 'More', tabBarIcon: ({ focused }) => <TabIcon icon={Menu} focused={focused} /> }} />
		</Tabs>
	);
}
