import { Image, View } from 'react-native';
import { photoUri } from '../platform/photos';
import { Mark } from './bits';

export function DishThumb({ path, size = 56 }: { path: string | null; size?: number }) {
	const uri = photoUri(path);
	return uri
		? <Image source={{ uri }} style={{ width: size, height: size, borderRadius: 12 }} accessibilityIgnoresInvertColors />
		: <View style={{ width: size, height: size }} className="rounded-input bg-primary-tint items-center justify-center"><View style={{ opacity: 0.3 }}><Mark size={size * 0.55} /></View></View>;
}
