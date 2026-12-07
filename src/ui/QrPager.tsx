import { useEffect, useState } from 'react';
import { View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import * as Clipboard from 'expo-clipboard';
import { Txt } from './Txt';
import { Button } from './Button';

/** Shows one or more QR codes; multi-page sets advance by themselves ("1/4", "2/4"…). */
export function QrPager({ pages, size = 300 }: { pages: string[]; size?: number }) {
	const [i, setI] = useState(0);
	useEffect(() => {
		if (pages.length < 2) return;
		const t = setInterval(() => setI((x) => (x + 1) % pages.length), 1800);
		return () => clearInterval(t);
	}, [pages.length]);
	const k = i % Math.max(1, pages.length);
	return (
		<View className="items-center gap-2">
			<View className="bg-white p-4 rounded-card">
				<QRCode value={pages[k] ?? ''} size={size} ecl="L" />
			</View>
			{pages.length > 1 ? (
				<View className="flex-row items-center gap-3">
					<Button small variant="secondary" label="Back" onPress={() => setI((k - 1 + pages.length) % pages.length)} />
					<Txt variant="heading" style={{ fontVariant: ['tabular-nums'] }}>{k + 1}/{pages.length}</Txt>
					<Button small variant="secondary" label="Next" onPress={() => setI((k + 1) % pages.length)} />
				</View>
			) : null}
			{/* No camera (emulator, web): copy every page, one per line, and paste on the other phone. */}
			<Button small variant="tertiary" label="Copy code text" onPress={() => Clipboard.setStringAsync(pages.join('\n'))} />
		</View>
	);
}
