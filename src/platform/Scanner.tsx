import { useRef, useState } from 'react';
import { View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { Txt } from '../ui/Txt';
import { Button } from '../ui/Button';
import { PasteCode } from '../ui/PasteCode';

/** Full-width QR scanner. Calls onScan for each distinct code. */
export function Scanner({ onScan }: { onScan: (text: string) => void }) {
	const [perm, request] = useCameraPermissions();
	const last = useRef('');
	const [paste, setPaste] = useState(false);
	if (paste) return <PasteCode onScan={onScan} />;
	const pasteLink = <Button variant="tertiary" label="Paste code instead" onPress={() => setPaste(true)} />;
	if (!perm) return pasteLink;
	if (!perm.granted) {
		return (
			<View className="gap-2 py-4">
				<Txt className="text-muted">The camera is needed to scan the code.</Txt>
				<Button label="Allow camera" onPress={request} />
				{pasteLink}
			</View>
		);
	}
	return (
		<View className="gap-2">
			<View className="rounded-card overflow-hidden" style={{ aspectRatio: 1 }}>
				<CameraView style={{ flex: 1 }} facing="back" barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
					onBarcodeScanned={(r) => { if (r.data !== last.current) { last.current = r.data; onScan(r.data); } }} />
			</View>
			{pasteLink}
		</View>
	);
}
