import '../global.css';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useColorScheme, View } from 'react-native';
import { vars } from 'nativewind';
import {
	useFonts, PlusJakartaSans_400Regular, PlusJakartaSans_500Medium,
	PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold,
} from '@expo-google-fonts/plus-jakarta-sans';
import { useEffect } from 'react';
import { palette } from '@/theme/tokens';

SplashScreen.preventAutoHideAsync();

const themeVars = {
	light: vars(Object.fromEntries(Object.entries(palette.light).map(([k, v]) => [`--${k}`, v]))),
	dark: vars(Object.fromEntries(Object.entries(palette.dark).map(([k, v]) => [`--${k}`, v]))),
};

export default function RootLayout() {
	const scheme = useColorScheme() === 'dark' ? 'dark' : 'light';
	const [loaded] = useFonts({
		PlusJakartaSans_400Regular, PlusJakartaSans_500Medium, PlusJakartaSans_600SemiBold, PlusJakartaSans_700Bold,
	});
	useEffect(() => { if (loaded) SplashScreen.hideAsync(); }, [loaded]);
	if (!loaded) return null;
	return (
		<View style={[themeVars[scheme], { flex: 1 }]} className="bg-bg">
			<Stack screenOptions={{ headerShown: false }} />
		</View>
	);
}
