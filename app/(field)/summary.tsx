import { View } from 'react-native';
import { Screen } from '@/ui/Screen';
import { Money, Txt } from '@/ui/Txt';
import { Card, SectionTitle } from '@/ui/bits';
import { MenuPicker } from '@/ui/MenuPicker';
import { useField } from '@/ui/useField';
import { METHODS } from '@/db/repos/payments';
import { peso } from '@/domain/money';
import { todayManila, toManilaInput } from '@/domain/dates';

/** End-of-shift numbers for this phone. Main audits the same figures after sync. */
export default function Summary() {
	const { menus, menu, rows, sold, pays } = useField();
	const today = todayManila();
	const todays = pays.filter((p) => toManilaInput(p.payment.paid_at).slice(0, 10) === today);
	const byMethod = METHODS.map((m) => ({ ...m, total: todays.filter((p) => p.payment.method === m.value).reduce((t, p) => t + p.payment.amount, 0) }));
	const collected = byMethod.reduce((t, m) => t + m.total, 0);
	const salesValue = sold.filter((s) => s.order.menu_id === menu?.id).reduce((t, s) => t + (s.line.filled_qty ?? s.line.qty) * s.line.unit_price, 0);
	return (
		<Screen title="Summary">
			<MenuPicker menus={menus} current={menu} />
			<SectionTitle>Servings</SectionTitle>
			{rows.map((r) => (
				<Card key={r.id} className="flex-row justify-between items-center">
					<Txt variant="heading" className="flex-1">{r.name}</Txt>
					<Txt style={{ fontVariant: ['tabular-nums'] }}>{r.sold} sold · brought {r.alloc}</Txt>
				</Card>
			))}
			<Card className="flex-row justify-between"><Txt variant="heading">Walk-in sales</Txt><Money>{peso(salesValue)}</Money></Card>
			<SectionTitle>Collected today</SectionTitle>
			<Card className="gap-2">
				{byMethod.map((m) => (
					<View key={m.value} className="flex-row justify-between"><Txt>{m.label}</Txt><Money>{peso(m.total)}</Money></View>
				))}
				<View className="flex-row justify-between border-t border-border pt-2"><Txt variant="heading">Total</Txt><Money>{peso(collected)}</Money></View>
			</Card>
			<Txt variant="caption" className="text-muted">Count the cash against “Cash”. Sync before handing over so Main can audit.</Txt>
		</Screen>
	);
}
