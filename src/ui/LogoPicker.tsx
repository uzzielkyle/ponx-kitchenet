import { useState } from 'react';
import { Image, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { ImagePlus, Trash2 } from 'lucide-react-native';
import { Button } from './Button';
import { Txt } from './Txt';
import { setSetting } from '../db/repos/settings';
import { saveLogo } from '../platform/photos';
import { notify } from '../platform/dialog';
import { useBrand } from '../state/brand';

/** Upload / change / remove the business logo (used on the collage, receipts and app screens). */
export function LogoPicker() {
	const { logo, refresh } = useBrand();
	const [busy, setBusy] = useState(false);
	const pick = async () => {
		const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 });
		if (r.canceled || !r.assets[0]) return;
		setBusy(true);
		try { setSetting('logo_path', await saveLogo(r.assets[0].uri)); refresh(); } catch (e) { notify('Could not use that image', String(e)); } finally { setBusy(false); }
	};
	return (
		<View className="gap-2">
			<Txt variant="label">Logo</Txt>
			{logo
				? <View className="items-center p-4 rounded-card border border-border bg-white"><Image source={{ uri: logo }} style={{ width: 160, height: 160 }} resizeMode="contain" accessibilityLabel="Business logo" /></View>
				: <Txt variant="caption" className="text-muted">No logo yet. A square PNG with a transparent background looks best.</Txt>}
			<View className="flex-row gap-2">
				<Button className="flex-1" variant="secondary" icon={ImagePlus} label={busy ? 'Saving…' : logo ? 'Change logo' : 'Upload logo'} onPress={pick} disabled={busy} />
				{logo ? <Button variant="destructive" icon={Trash2} label="Remove" onPress={() => { setSetting('logo_path', ''); refresh(); }} /> : null}
			</View>
		</View>
	);
}
