import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Redirect, Tabs } from 'expo-router';
import { HandCoins, RefreshCw, ShoppingBag, Truck } from 'lucide-react-native';
import { useApp } from '@/state/app';
import { useColors } from '@/ui/useColors';
import { TabIcon } from '@/ui/TabIcon';
import { FieldModeContext } from '@/ui/role';

export default function FieldLayout() {
	const role = useApp((s) => s.role);
	const c = useColors();
	const insets = useSafeAreaInsets(); // fixed height would otherwise sit under Android's nav buttons
	if (role !== 'field') return <Redirect href="/" />;
	return (
		<FieldModeContext.Provider value>
			<Tabs screenOptions={{
			popToTopOnBlur: true, // leaving a tab resets it to its first page
				headerShown: true, headerStyle: { backgroundColor: c.bg }, headerTintColor: c.text, headerShadowVisible: false,
				headerTitleStyle: { fontFamily: 'PlusJakartaSans_700Bold', fontSize: 22 },
				tabBarActiveTintColor: c.primary, tabBarInactiveTintColor: c.muted,
				tabBarStyle: { backgroundColor: c.bg, borderTopColor: c.border, height: 72 + insets.bottom, paddingBottom: 10 + insets.bottom },
				tabBarLabelStyle: { fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14 },
			}}>
				<Tabs.Screen name="sell" options={{ title: 'Sell', tabBarIcon: ({ focused }) => <TabIcon icon={ShoppingBag} focused={focused} /> }} />
				<Tabs.Screen name="orders" options={{ title: 'Orders', tabBarIcon: ({ focused }) => <TabIcon icon={Truck} focused={focused} /> }} />
				<Tabs.Screen name="benta" options={{ title: 'Benta', tabBarIcon: ({ focused }) => <TabIcon icon={HandCoins} focused={focused} /> }} />
				<Tabs.Screen name="sync" options={{ title: 'Sync', tabBarIcon: ({ focused }) => <TabIcon icon={RefreshCw} focused={focused} /> }} />
			</Tabs>
		</FieldModeContext.Provider>
	);
}
