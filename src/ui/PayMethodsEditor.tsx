import { useState } from 'react';
import { View } from 'react-native';
import { X } from 'lucide-react-native';
import { Button } from './Button';
import { Txt } from './Txt';
import { Field } from './bits';
import { usePayMethods } from './usePayMethods';
import { addPayMethod, archivePayMethod } from '../db/repos/payments';
import { notify } from '../platform/dialog';

/** Main Settings: the payment methods every phone offers (sent to Field phones on sync). */
export function PayMethodsEditor() {
	const { all } = usePayMethods();
	const [name, setName] = useState('');
	const add = () => { try { addPayMethod(name); setName(''); } catch (e) { notify((e as Error).message); } };
	const live = all.filter((m) => !m.archived);
	return (
		<View className="gap-2">
			{live.map((m) => (
				<View key={m.id} className="flex-row items-center justify-between min-h-12">
					<Txt>{m.label}</Txt>
					{live.length > 1 ? <Button small variant="tertiary" icon={X} label="Remove" onPress={() => archivePayMethod(m.id)} /> : null}
				</View>
			))}
			<View className="flex-row items-end gap-2">
				<View className="flex-1"><Field label="Add a method" value={name} onChangeText={setName} placeholder="e.g. Maya, BDO" onSubmitEditing={add} /></View>
				<Button label="Add" onPress={add} disabled={!name.trim()} />
			</View>
			<Txt variant="caption" className="text-muted">Field phones get this list on the next sync. Removing hides it; old bayad keep the name.</Txt>
		</View>
	);
}
