import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Pressable, View } from 'react-native';
import { Txt } from '@/ui/Txt';
import { Redirect, Tabs, router } from 'expo-router';
import { ChevronLeft, HandCoins, Menu, ShoppingBag, Truck } from 'lucide-react-native';
import { useApp } from '@/state/app';
import { useColors } from '@/ui/useColors';
import { TabIcon } from '@/ui/TabIcon';
import { FieldModeContext, TextScaleContext } from '@/ui/role';
import { useLiveQuery } from '@/ui/useLive';
import { settingQuery } from '@/db/repos/settings';

export default function FieldLayout() {
	const role = useApp((s) => s.role);
	const c = useColors();
	const insets = useSafeAreaInsets(); // fixed height would otherwise sit under Android's nav buttons
	const { data: ts } = useLiveQuery(settingQuery('field_text_scale'));
	const scale = Number(ts[0]?.value ?? '1') || 1;
	// This phone's name as Main knows it (sync, Audit), on every page (decided 2026-12-08).
	const { data: lbl } = useLiveQuery(settingQuery('device_label'));
	const { data: pfx } = useLiveQuery(settingQuery('device_prefix'));
	const account = [lbl[0]?.value, pfx[0]?.value].filter(Boolean).join(' · ');
	if (role !== 'field') return <Redirect href="/" />;
	return (
		<FieldModeContext.Provider value>
		<TextScaleContext.Provider value={scale}>
			<Tabs screenOptions={{
			popToTopOnBlur: true, // leaving a tab resets it to its first page
				headerShown: true, headerStyle: { backgroundColor: c.bg }, headerTintColor: c.text, headerShadowVisible: false,
				headerTitleStyle: { fontFamily: 'PlusJakartaSans_700Bold', fontSize: 22 },
				headerRight: () => (account ? <View className="mr-4 px-3 py-1 rounded-full bg-primary-tint" accessibilityLabel={`This phone: ${account}`}><Txt variant="label" className="text-primary">{account}</Txt></View> : null),
				tabBarActiveTintColor: c.primary, tabBarInactiveTintColor: c.muted,
				tabBarStyle: { backgroundColor: c.bg, borderTopColor: c.border, height: 72 + insets.bottom, paddingBottom: 10 + insets.bottom },
				tabBarLabelStyle: { fontFamily: 'PlusJakartaSans_600SemiBold', fontSize: 14 },
			}}>
				<Tabs.Screen name="sell" options={{ title: 'Sell', tabBarIcon: ({ focused }) => <TabIcon icon={ShoppingBag} focused={focused} /> }} />
				<Tabs.Screen name="orders" options={{ title: 'Orders', tabBarIcon: ({ focused }) => <TabIcon icon={Truck} focused={focused} /> }} />
				<Tabs.Screen name="benta" options={{ title: 'Benta', tabBarIcon: ({ focused }) => <TabIcon icon={HandCoins} focused={focused} /> }} />
				<Tabs.Screen name="sync" options={{ title: 'Sync', href: null, // opened from More
					headerLeft: () => <Pressable onPress={() => router.navigate('/(field)/more')} accessibilityRole="button" accessibilityLabel="Back to More" className="w-14 h-14 items-center justify-center"><ChevronLeft size={28} color={c.text} /></Pressable> }} />
				<Tabs.Screen name="customers" options={{ title: 'Customers', href: null, // opened from More
					headerLeft: () => <Pressable onPress={() => router.navigate('/(field)/more')} accessibilityRole="button" accessibilityLabel="Back to More" className="w-14 h-14 items-center justify-center"><ChevronLeft size={28} color={c.text} /></Pressable> }} />
				<Tabs.Screen name="more" options={{ title: 'More', tabBarIcon: ({ focused }) => <TabIcon icon={Menu} focused={focused} /> }} />
			</Tabs>
		</TextScaleContext.Provider>
		</FieldModeContext.Provider>
	);
}
