import { View } from 'react-native';
import { Screen } from '@/ui/Screen';
import { Money, Txt } from '@/ui/Txt';
import { Card, SectionTitle } from '@/ui/bits';
import { Button } from '@/ui/Button';
import { confirm } from '@/platform/dialog';
import { MenuPicker } from '@/ui/MenuPicker';
import { endShift, useField } from '@/ui/useField';
import { usePayMethods } from '@/ui/usePayMethods';
import { peso } from '@/domain/money';
import { todayManila, toManilaInput } from '@/domain/dates';

/** End-of-shift numbers for this phone. Main audits the same figures after sync. */
export default function Summary() {
	const { menus, menu, rows, sold, pays, today: todayMenu, locked } = useField();
	const end = async () => { if (todayMenu && (await confirm('End shift?', 'Sell, Deliver and Collect lock until the next menu arrives. Sync stays open.', 'End shift'))) endShift(todayMenu.id); };
	const today = todayManila();
	const todays = pays.filter((p) => toManilaInput(p.payment.paid_at).slice(0, 10) === today);
	const pm = usePayMethods();
	const codes = [...new Set([...pm.options.map((m) => m.value), ...todays.map((p) => p.payment.method)])];
	const byMethod = codes.map((value) => ({ value, label: pm.label(value), total: todays.filter((p) => p.payment.method === value).reduce((t, p) => t + p.payment.amount, 0) }));
	const collected = byMethod.reduce((t, m) => t + m.total, 0);
	const salesValue = sold.filter((s) => s.order.menu_id === menu?.id).reduce((t, s) => t + (s.line.filled_qty ?? s.line.qty) * s.line.unit_price, 0);
	return (
		<Screen title="Summary" footer={todayMenu && !locked ? <Button variant="secondary" label="End shift" onPress={end} /> : undefined}>
			{locked ? <Txt className="text-warning-ink">Shift ended. Sync so Main can audit.</Txt> : null}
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
