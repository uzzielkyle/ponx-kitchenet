import { View } from 'react-native';
import { router } from 'expo-router';
import { HandCoins, Plus } from 'lucide-react-native';
import { Screen } from '@/ui/Screen';
import { Txt, Money } from '@/ui/Txt';
import { Button } from '@/ui/Button';
import { Card, EmptyState } from '@/ui/bits';
import { useLedger } from '@/ui/useLedger';
import { METHODS } from '@/db/repos/payments';
import { peso } from '@/domain/money';
import { toManilaInput } from '@/domain/dates';

export default function Bayad() {
	const { payments, corrections } = useLedger();
	const voided = new Set(corrections.filter((c) => c.kind === 'void' && c.target_table === 'payments').map((c) => c.target_id));
	return (
		<Screen title="Bayad" footer={<Button label="Record bayad" icon={Plus} onPress={() => router.push('/(main)/bayad/new')} />}>
			{payments.length === 0 ? <EmptyState icon={HandCoins} text="No payments yet. Record one when a customer pays." /> : null}
			{payments.slice(0, 100).map(({ payment: p, customer }) => (
				<Card key={p.id} onPress={() => router.push({ pathname: '/(main)/bayad/[id]', params: { id: p.id } })} className="p-3">
					<View className="flex-row justify-between items-center gap-2">
						<Txt variant="heading" className={`flex-1 ${voided.has(p.id) ? 'line-through text-muted' : ''}`} numberOfLines={1}>{customer}</Txt>
						<Money>{peso(p.amount)}</Money>
					</View>
					<Txt variant="caption" className="text-muted">{p.number} · {METHODS.find((m) => m.value === p.method)?.label} · {toManilaInput(p.paid_at)}{voided.has(p.id) ? ' · Voided' : ''}</Txt>
				</Card>
			))}
		</Screen>
	);
}
