import { useState } from 'react';
import { router } from 'expo-router';
import { Screen } from '@/ui/Screen';
import { Txt } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Card, Field } from '@/ui/bits';
import { Scanner } from '@/platform/Scanner';
import { applyPairing, parsePairing, type PairPayload } from '@/db/repos/fields';
import { validPin } from '@/domain/pin';
import { useApp } from '@/state/app';
import { notify } from '@/platform/dialog';

export default function Pair() {
	const [p, setP] = useState<PairPayload | null>(null);
	const [err, setErr] = useState('');
	const [pin, setPin] = useState({ a: '', b: '' });
	const refresh = useApp((s) => s.refresh);
	const onScan = (text: string) => {
		try { setP(parsePairing(text)); setErr(''); } catch (e) { setErr((e as Error).message); }
	};
	const finish = () => {
		if (!p) return;
		if (!validPin(pin.a)) return notify('PIN must be 4 to 6 digits');
		if (pin.a !== pin.b) return notify('PINs do not match');
		applyPairing(p, pin.a);
		refresh();
		router.replace('/(field)/sync');
	};
	if (!p) {
		return (
			<Screen title="Pair with Main">
				<Txt className="text-muted">On the Main phone: More → Field phones → Add Field phone. Scan the code it shows.</Txt>
				<Scanner onScan={onScan} />
				{err ? <Txt className="text-danger-ink">{err}</Txt> : null}
			</Screen>
		);
	}
	return (
		<Screen title="Pair with Main" footer={<Button label="Finish pairing" onPress={finish} />}>
			<Card className="gap-1">
				<Txt variant="heading">{p.label} · {p.prefix}</Txt>
				<Txt className="text-muted">Field phone of {p.business}</Txt>
			</Card>
			<Field label="PIN for this phone (4–6 digits)" value={pin.a} onChangeText={(a) => setPin({ ...pin, a })} keyboardType="number-pad" secureTextEntry maxLength={6} hint="Needed to reset or re-pair this phone" />
			<Field label="Repeat PIN" value={pin.b} onChangeText={(b) => setPin({ ...pin, b })} keyboardType="number-pad" secureTextEntry maxLength={6} />
			<Txt variant="caption" className="text-muted">Next: sync once to get today’s menu and your allocation.</Txt>
		</Screen>
	);
}
