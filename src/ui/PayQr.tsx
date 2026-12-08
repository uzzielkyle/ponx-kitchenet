import { useState } from 'react';
import { Image, Modal, Pressable, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { ImagePlus, Trash2 } from 'lucide-react-native';
import { Button } from './Button';
import { Txt } from './Txt';
import { getSetting, setSetting } from '../db/repos/settings';
import type { Method } from '../db/repos/payments';
import { photoUri, saveLogo } from '../platform/photos';
import { notify } from '../platform/dialog';

/** Methods that can have a QR (cash has none). "Other" holds a bank QR. Each phone keeps its own. */
const QR_METHODS = [{ value: 'gcash', label: 'GCash' }, { value: 'maya', label: 'Maya' }, { value: 'other', label: 'Other / bank' }] as const;
type QrMethod = (typeof QR_METHODS)[number]['value'];
const key = (m: QrMethod) => `qr_${m}` as const;
const qrUri = (m: Method) => (m === 'cash' ? null : photoUri(getSetting(key(m)) || null));

/** Upload / change / remove this phone's payment QR images (Main Settings, Field Sync). */
export function PayQrSettings() {
	const [, bump] = useState(0);
	const pick = async (m: QrMethod) => {
		const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
		if (r.canceled || !r.assets[0]) return;
		try { setSetting(key(m), await saveLogo(r.assets[0].uri)); bump((n) => n + 1); } catch (e) { notify('Could not use that image', String(e)); }
	};
	return (
		<View className="gap-3">
			<Txt variant="caption" className="text-muted">Screenshots of your GCash, Maya or bank QR. Tapping that method when taking bayad shows it big so the customer can scan.</Txt>
			{QR_METHODS.map((m) => {
				const uri = qrUri(m.value);
				return (
					<View key={m.value} className="flex-row items-center gap-2">
						{uri ? <Image source={{ uri }} style={{ width: 56, height: 56 }} resizeMode="contain" accessibilityLabel={`${m.label} QR`} /> : null}
						<Button className="flex-1" small variant="secondary" icon={ImagePlus} label={uri ? `Change ${m.label} QR` : `Upload ${m.label} QR`} onPress={() => pick(m.value)} />
						{uri ? <Button small variant="destructive" icon={Trash2} label="Remove" onPress={() => { setSetting(key(m.value), ''); bump((n) => n + 1); }} /> : null}
					</View>
				);
			})}
		</View>
	);
}

/** Wraps a method picker's onChange: picking a method that has a QR also shows it full-screen. Render `sheet` once. */
export function usePayQr(onChange: (m: Method) => void) {
	const [shown, setShown] = useState<string | null>(null);
	const pick = (m: Method) => { onChange(m); setShown(qrUri(m)); };
	const sheet = (
		<Modal visible={!!shown} transparent={false} animationType="fade" onRequestClose={() => setShown(null)}>
			<Pressable className="flex-1 bg-white items-center justify-center p-4" onPress={() => setShown(null)} accessibilityLabel="Close QR">
				{shown ? <Image source={{ uri: shown }} style={{ width: '100%', height: '85%' }} resizeMode="contain" /> : null}
				<Txt className="text-muted">Tap to close</Txt>
			</Pressable>
		</Modal>
	);
	return { pick, sheet };
}
