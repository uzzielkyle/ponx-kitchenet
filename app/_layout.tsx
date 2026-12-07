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
import { useMigrations } from 'drizzle-orm/expo-sqlite/migrator';
import migrations from '../drizzle/migrations';
import { db, initDb } from '@/db/client';
import { palette } from '@/theme/tokens';
import { useApp } from '@/state/app';
import { Snackbar } from '@/ui/snackbar';
import { Txt } from '@/ui/Txt';

SplashScreen.preventAutoHideAsync();

const toVars = (p: Record<string, string>) => vars(Object.fromEntries(Object.entries(p).map(([k, v]) => [`--${k}`, v])));
const themeVars = { light: toVars(palette.light), dark: toVars(palette.dark) };

function Boot({ onReady }: { onReady: () => void }) {
	const mig = useMigrations(db, migrations);
	const refresh = useApp((s) => s.refresh);
	useEffect(() => {
		if (mig.success) refresh();
		if (mig.success || mig.error) onReady();
	}, [mig.success, mig.error, refresh, onReady]);
	if (mig.error) return <View className="flex-1 items-center justify-center p-6"><Txt variant="heading">Database error</Txt><Txt className="text-muted">{mig.error.message}</Txt></View>;
	return mig.success ? <Stack screenOptions={{ headerShown: false }} /> : null;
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
		initDb().then(() => setDbOpen(true), (e: unknown) => setDbError(String(e)));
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
