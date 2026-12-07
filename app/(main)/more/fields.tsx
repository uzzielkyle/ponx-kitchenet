import { useState } from 'react';
import { View } from 'react-native';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { Plus, QrCode, ShieldOff, Smartphone } from 'lucide-react-native';
import { Screen } from '@/ui/Screen';
import { Txt } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Card, EmptyState, Field, SectionTitle } from '@/ui/bits';
import { QrPager } from '@/ui/QrPager';
import { addFieldPhone, devicesQuery, pairPayloadFor, revokeFieldPhone, type PairPayload } from '@/db/repos/fields';
import { confirm, notify } from '@/platform/dialog';
import { toManilaInput } from '@/domain/dates';

export default function Fields() {
	const { data: list } = useLiveQuery(devicesQuery());
	const [label, setLabel] = useState('');
	const [qr, setQr] = useState<PairPayload | null>(null);
	const add = () => {
		try { setQr(addFieldPhone(label)); setLabel(''); } catch (e) { notify((e as Error).message); }
	};
	const revoke = async (id: string, name: string) => {
		if (await confirm(`Remove ${name}?`, 'It can no longer sync. Its synced sales stay in your books.', 'Remove')) revokeFieldPhone(id, true);
	};
	return (
		<Screen title="Field phones">
			{qr ? (
				<Card className="gap-3 items-center">
					<Txt variant="heading">Pair {qr.label}</Txt>
					<Txt className="text-muted text-center">On the Field phone: open KitcheNet → Field phone → scan this code. Keep it private: it holds the phone’s key.</Txt>
					<QrPager pages={[JSON.stringify(qr)]} size={280} />
					<Button variant="secondary" label="Done" onPress={() => setQr(null)} />
				</Card>
			) : (
				<>
					<Field label="New Field phone name" value={label} onChangeText={setLabel} placeholder="Papa" />
					<Button icon={Plus} label="Add Field phone" onPress={add} />
				</>
			)}
			<SectionTitle>Paired</SectionTitle>
			{list.filter((d) => d.role === 'field').length === 0 ? <EmptyState icon={Smartphone} text="No Field phones yet. Add one, then scan its code on that phone." /> : null}
			{list.filter((d) => d.role === 'field').map((d) => (
				<Card key={d.id} className="gap-2">
					<View className="flex-row items-center justify-between">
						<Txt variant="heading">{d.label}</Txt>
						<Txt variant="caption" className={d.revoked_at ? 'text-danger-ink' : 'text-success-ink'}>{d.revoked_at ? 'Removed' : 'Active'}</Txt>
					</View>
					<Txt variant="caption" className="text-muted">Paired {toManilaInput(d.paired_at)}</Txt>
					{d.revoked_at
						? <Button small variant="secondary" label="Allow again" onPress={() => revokeFieldPhone(d.id, false)} />
						: (
							<View className="flex-row gap-2">
								<Button className="flex-1" small variant="secondary" icon={QrCode} label="Show code" onPress={() => setQr(pairPayloadFor(d.id))} />
								<Button className="flex-1" small variant="destructive" icon={ShieldOff} label="Remove" onPress={() => revoke(d.id, d.label)} />
							</View>
						)}
				</Card>
			))}
		</Screen>
	);
}
