import { View } from 'react-native';
import { Txt } from './Txt';
import { useLiveQuery } from './useLive';
import { useColors } from './useColors';
import { settingQuery } from '@/db/repos/settings';

/** Field header look, with this phone's name as Main knows it (sync, Audit) on the right (decided 2026-12-08). */
export function useFieldHeader() {
	const c = useColors();
	const { data: lbl } = useLiveQuery(settingQuery('device_label'));
	const { data: pfx } = useLiveQuery(settingQuery('device_prefix'));
	const account = [lbl[0]?.value, pfx[0]?.value].filter(Boolean).join(' · ');
	return {
		headerStyle: { backgroundColor: c.bg }, headerTintColor: c.text, headerShadowVisible: false,
		headerTitleStyle: { fontFamily: 'PlusJakartaSans_700Bold', fontSize: 22 },
		headerRight: () => (account ? <View className="mr-4 px-3 py-1 rounded-full bg-primary-tint" accessibilityLabel={`This phone: ${account}`}><Txt variant="label" className="text-primary">{account}</Txt></View> : null),
	};
}
