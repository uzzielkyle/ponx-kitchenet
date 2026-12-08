import { View } from 'react-native';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { router } from 'expo-router';
import { HandCoins } from 'lucide-react-native';
import { Screen } from '@/ui/Screen';
import { Txt, Money } from '@/ui/Txt';
import { Card, EmptyState } from '@/ui/bits';
import { useLedger } from '@/ui/useLedger';
import { usePayMethods } from '@/ui/usePayMethods';
import { peso } from '@/domain/money';
import { toManilaInput } from '@/domain/dates';
import { MenuPicker } from '@/ui/MenuPicker';
import { usePickedMenu } from '@/state/menuPick';
import { menusQuery } from '@/db/repos/menus';

export default function Bayad() {
	const { payments, corrections, menuOf } = useLedger();
	const { data: menus } = useLiveQuery(menusQuery());
	const menu = usePickedMenu(menus);
	const pm = usePayMethods();
	// A menu's bayad (same rule as Day summary): paid on its delivery date, or paid later for one of its orders.
	const shown = payments.filter(({ payment: p }) => !menu || toManilaInput(p.paid_at).slice(0, 10) === menu.delivery_date || (!!p.order_id && menuOf.get(p.order_id) === menu.id));
	const voided = new Set(corrections.filter((c) => c.kind === 'void' && c.target_table === 'payments').map((c) => c.target_id));
	return (
		<Screen title="Bayad">
			<Txt variant="caption" className="text-muted">Record bayad from the order (Orders → the order), or from the customer&apos;s ledger for old utang.</Txt>
			<MenuPicker menus={menus} current={menu} />
			{shown.length === 0 ? <EmptyState icon={HandCoins} text="No bayad for this menu yet." /> : null}
			{shown.slice(0, 100).map(({ payment: p, customer }) => (
				<Card key={p.id} onPress={() => router.push({ pathname: '/(main)/bayad/[id]', params: { id: p.id } })} className="p-3">
					<View className="flex-row justify-between items-center gap-2">
						<Txt variant="heading" className={`flex-1 ${voided.has(p.id) ? 'line-through text-muted' : ''}`} numberOfLines={1}>{customer}</Txt>
						<Money>{peso(p.amount)}</Money>
					</View>
					<Txt variant="caption" className="text-muted">{p.number} · {pm.label(p.method)} · {toManilaInput(p.paid_at)}{voided.has(p.id) ? ' · Voided' : ''}</Txt>
				</Card>
			))}
		</Screen>
	);
}
