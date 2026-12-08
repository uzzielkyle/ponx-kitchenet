import { type ReactNode } from 'react';
import { ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Stack, useSegments } from 'expo-router';
import { Txt } from './Txt';
import { useFieldMode } from './role';
import { useColors } from './useColors';

/** Screen shell: title, padded scroll body, optional sticky footer (for the one primary button). */
export function Screen({ title, children, footer, scroll = true, headerRight }: {
	title: string; children: ReactNode; footer?: ReactNode; scroll?: boolean; headerRight?: () => ReactNode;
}) {
	const pad = useFieldMode() ? 'px-5' : 'px-4';
	const c = useColors();
	// Main/Field pages sit above the tab bar, which already clears Android's nav buttons; a second inset is the empty gap.
	const group = useSegments()[0];
	const inTabs = group === '(main)' || group === '(field)';
	return (
		<SafeAreaView edges={inTabs ? [] : ['bottom']} className="flex-1 bg-bg">
			<Stack.Screen options={{
				headerShown: true, title, ...(headerRight ? { headerRight } : {}), // else keep the layout's (Field: phone name)
				headerStyle: { backgroundColor: c.bg }, headerTintColor: c.text, headerShadowVisible: false,
				headerTitleStyle: { fontFamily: 'PlusJakartaSans_700Bold' },
			}} />
			{scroll
				? <ScrollView contentContainerClassName={`${pad} pb-8 gap-3`} keyboardShouldPersistTaps="handled">{children}</ScrollView>
				: <View className={`flex-1 ${pad}`}>{children}</View>}
			{footer ? <View className={`${pad} py-3 border-t border-border bg-bg`}>{footer}</View> : null}
		</SafeAreaView>
	);
}

export { Txt };
