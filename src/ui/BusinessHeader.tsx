import { Image, View } from 'react-native';
import { Txt } from './Txt';
import { Wordmark } from './bits';
import { useBrand } from '../state/brand';

/** The business's own logo + name once a logo is uploaded; the app wordmark until then. */
export function BusinessHeader() {
	const { logo, business } = useBrand();
	if (!logo) return <Wordmark />;
	return (
		<View className="flex-row items-center gap-3">
			<Image source={{ uri: logo }} style={{ width: 44, height: 44 }} resizeMode="contain" accessibilityLabel="Business logo" />
			<Txt variant="heading">{business}</Txt>
		</View>
	);
}
