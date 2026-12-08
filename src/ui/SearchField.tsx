import { View } from 'react-native';
import { X } from 'lucide-react-native';
import { Field } from './bits';
import { Button } from './Button';

/** Search box with a Clear button (decided 2026-12-08). */
export function SearchField({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
	return (
		<View className="flex-row items-end gap-2">
			<View className="flex-1"><Field label="Search" value={value} onChangeText={onChange} placeholder={placeholder} autoCorrect={false} /></View>
			{value ? <Button variant="secondary" icon={X} label="Clear" onPress={() => onChange('')} /> : null}
		</View>
	);
}
