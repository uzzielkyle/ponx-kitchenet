import { useState } from 'react';
import { View } from 'react-native';
import { router } from 'expo-router';
import { Crown, Truck } from 'lucide-react-native';
import { Screen } from '@/ui/Screen';
import { Txt } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Card, Field, Wordmark } from '@/ui/bits';
import { setupMain } from '@/db/repos/device';
import { seedDemo, seedFieldDemo } from '@/db/repos/demo';
import { validPin } from '@/domain/pin';
import { useApp } from '@/state/app';
import { useBrand } from '@/state/brand';
import { useColors } from '@/ui/useColors';
import { confirm, notify } from '@/platform/dialog';

export default function Setup() {
	const [step, setStep] = useState<'pick' | 'main'>('pick');
	const [f, setF] = useState({ business: "Ponx's KitcheNet", pageName: "Ponx's KitcheNet", contact: '', pin: '', pin2: '' });
	const refresh = useApp((s) => s.refresh);
	const refreshBrand = useBrand((s) => s.refresh);
	const c = useColors();
	const set = (k: keyof typeof f) => (v: string) => setF({ ...f, [k]: v });

	if (step === 'pick') {
		return (
			<Screen title="Set up this phone">
				<View className="items-center py-6"><Wordmark /></View>
				<Txt className="text-muted">{"Choose this phone's job. You can only change it later with the PIN."}</Txt>
				<Card onPress={() => setStep('main')}>
					<View className="flex-row gap-3 items-center">
						<Crown size={28} color={c.primary} strokeWidth={1.75} />
						<View className="flex-1"><Txt variant="heading">Main phone</Txt><Txt className="text-muted">Menus, orders, bayad, utang, audit. Only one per business.</Txt></View>
					</View>
				</Card>
				<Card onPress={() => router.push('/pair')}>
					<View className="flex-row gap-3 items-center">
						<Truck size={28} color={c.primary} strokeWidth={1.75} />
						<View className="flex-1"><Txt variant="heading">Field phone</Txt><Txt className="text-muted">Deliver, sell walk-in, collect bayad. Scan the pairing QR from the Main phone.</Txt></View>
					</View>
				</Card>
				{__DEV__ ? <Button variant="tertiary" label="Try with demo data" onPress={async () => {
					if (!(await confirm('Load demo data?', 'Sets this phone up as Main with sample dishes, menus, orders and utang. PIN is 1234. Erase the phone later (Settings) to start for real.', 'Load demo'))) return;
					seedDemo();
					refresh();
					refreshBrand();
					router.replace('/(main)/menu');
				}} /> : null /* demo data: dev builds only */}
				{__DEV__ ? <Button variant="tertiary" label="Try as Field phone (demo data)" onPress={async () => {
					if (!(await confirm('Load Field demo?', 'Sets this phone up as the Field phone "Papa" with today\'s menu, pre-orders and a few sales, as if it had just synced. Erase the phone later to start for real.', 'Load demo'))) return;
					seedFieldDemo();
					refresh();
					refreshBrand();
					router.replace('/(field)/sell');
				}} /> : null}
			</Screen>
		);
	}

	const save = () => {
		if (!validPin(f.pin)) return notify('PIN must be 4 to 6 digits');
		if (f.pin !== f.pin2) return notify('PINs do not match');
		setupMain(f);
		refresh();
		refreshBrand();
		router.replace('/(main)/menu');
	};
	return (
		<Screen title="Main phone" footer={<Button label="Finish setup" onPress={save} />}>
			<Field label="Business name" value={f.business} onChangeText={set('business')} />
			<Field label="Facebook page name" value={f.pageName} onChangeText={set('pageName')} hint="Shown in the collage footer" />
			<Field label="Contact number" value={f.contact} onChangeText={set('contact')} keyboardType="phone-pad" placeholder="0917 123 4567" />
			<Field label="PIN (4–6 digits)" value={f.pin} onChangeText={set('pin')} keyboardType="number-pad" secureTextEntry maxLength={6} hint="Needed to change role or restore a backup" />
			<Field label="Repeat PIN" value={f.pin2} onChangeText={set('pin2')} keyboardType="number-pad" secureTextEntry maxLength={6} />
		</Screen>
	);
}
