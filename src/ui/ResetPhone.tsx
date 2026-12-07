import { useState } from 'react';
import { View } from 'react-native';
import { Button } from './Button';
import { Field } from './bits';
import { Txt } from './Txt';
import { getSetting } from '../db/repos/settings';
import { checkPin } from '../domain/pin.ts';
import { confirm, notify } from '../platform/dialog';
import { wipePhone } from '../services/reset';

/** PIN-gated wipe, so the phone can be set up again in another role. */
export function ResetPhone({ warning }: { warning: string }) {
	const [pin, setPin] = useState('');
	const go = async () => {
		if (!checkPin(pin, getSetting('pin_hash') ?? '')) return notify('Wrong PIN');
		if (await confirm('Erase this phone?', warning, 'Erase')) await wipePhone();
	};
	return (
		<View className="gap-2">
			<Txt className="text-muted">{warning}</Txt>
			<Field label="PIN" value={pin} onChangeText={setPin} keyboardType="number-pad" secureTextEntry maxLength={6} />
			<Button variant="destructive" label="Erase this phone" onPress={go} disabled={pin.length < 4} />
		</View>
	);
}
