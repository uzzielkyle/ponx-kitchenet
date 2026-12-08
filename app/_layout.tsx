import '../src/platform/polyfills';
import '../global.css';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useColorScheme, View } from 'react-native';
import { vars } from 'nativewind';
import {
	useFonts, PlusJakartaSans_400Regular, PlusJakartaSans_500Medium,
	PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold,
} from '@expo-google-fonts/plus-jakarta-sans';
import { useEffect, useState } from 'react';
import { initDb } from '@/db/client';
import { palette } from '@/theme/tokens';
import { useApp } from '@/state/app';
import { useBrand } from '@/state/brand';
import { Snackbar } from '@/ui/snackbar';
import { Txt } from '@/ui/Txt';

SplashScreen.preventAutoHideAsync();

const toVars = (p: Record<string, string>) => vars(Object.fromEntries(Object.entries(p).map(([k, v]) => [`--${k}`, v])));
const themeVars = { light: toVars(palette.light), dark: toVars(palette.dark) };

function Boot({ onReady }: { onReady: () => void }) {
	const refresh = useApp((s) => s.refresh);
	const refreshBrand = useBrand((s) => s.refresh);
	useEffect(() => { refresh(); refreshBrand(); onReady(); }, [refresh, refreshBrand, onReady]);
	return <Stack screenOptions={{ headerShown: false }} />;
}

const hideSplash = () => { SplashScreen.hideAsync(); };

export default function RootLayout() {
	const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
	const [fontsLoaded] = useFonts({
		PlusJakartaSans_400Regular, PlusJakartaSans_500Medium, PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold,
	});
	const [dbError, setDbError] = useState<string | null>(null);
	const [dbOpen, setDbOpen] = useState(false);
	useEffect(() => {
		initDb().then(() => setDbOpen(true), (e: unknown) => {
			const msg = e instanceof Error && e.cause ? `${e.message}\n${String(e.cause)}` : String(e);
			// Web preview: the database file can be open in one tab only.
			setDbError(/Access Handle/.test(msg) ? 'KitcheNet is already open in another tab. Close that tab, then reload this one.'
				// Expo's own port lacks the COOP/COEP headers SQLite needs; only the `mise run web` proxy adds them.
				: /SharedArrayBuffer/.test(msg) ? 'This address cannot run the database. Run "mise run web" and open http://localhost:8099 instead.'
				: msg);
		});
	}, []);
	useEffect(() => { if (dbError) hideSplash(); }, [dbError]);
	if (!fontsLoaded || (!dbOpen && !dbError)) return null;
	return (
		<View style={[themeVars[scheme], { flex: 1 }]} className="bg-bg">
			{dbError
				? <View className="flex-1 items-center justify-center p-6"><Txt variant="heading">Could not open the database</Txt><Txt className="text-muted">{dbError}</Txt></View>
				: <Boot onReady={hideSplash} />}
			<Snackbar />
		</View>
	);
}
