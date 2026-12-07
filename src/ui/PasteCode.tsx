import { useState } from 'react';
import { View } from 'react-native';
import { Field } from './bits';
import { Button } from './Button';

/** Paste a code's text instead of scanning (web preview, emulators, broken camera). One code per line. */
export function PasteCode({ onScan }: { onScan: (text: string) => void }) {
	const [t, setT] = useState('');
	return (
		<View className="gap-2">
			<Field label="Paste code text" value={t} onChangeText={setT} multiline autoCapitalize="none" />
			<Button variant="secondary" label="Use this code" onPress={() => { for (const line of t.split('\n')) if (line.trim()) onScan(line.trim()); setT(''); }} disabled={!t.trim()} />
		</View>
	);
}
