import { View } from 'react-native';
import { CalendarDays, Star } from 'lucide-react-native';
import { Screen } from '@/ui/Screen';
import { Money, Txt } from '@/ui/Txt';
import { Card, EmptyState } from '@/ui/bits';
import { MenuPicker } from '@/ui/MenuPicker';
import { useField } from '@/ui/useField';
import { useColors } from '@/ui/useColors';
import { peso, weekday, shortDate } from '@/domain/money';

export default function FieldMenu() {
	const { menus, menu, rows } = useField();
	const c = useColors();
	if (!menu) return <Screen title="Menu"><EmptyState icon={CalendarDays} text="No menu yet. Sync with the Main phone." /></Screen>;
	return (
		<Screen title="Menu">
			<MenuPicker menus={menus} current={menu} />
			<Txt variant="title">{weekday(menu.delivery_date)}, {shortDate(menu.delivery_date)}</Txt>
			{rows.map((r) => (
				<Card key={r.id} className="flex-row items-center gap-2">
					{r.is_best_seller ? <Star size={22} color={c.warning} fill={c.warning} accessibilityLabel="Best seller" /> : null}
					<Txt variant="heading" className="flex-1">{r.name}</Txt>
					<View className="items-end"><Money>{peso(r.price)}</Money><Txt variant="caption" className="text-muted">{r.alloc} for you</Txt></View>
				</Card>
			))}
		</Screen>
	);
}
