import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { ChevronLeft, ChevronRight } from 'lucide-react-native';
import { Txt } from './Txt';
import { Button } from './Button';
import { monthGrid } from '@/domain/dates';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

/**
 * Month calendar. Days before `min` are off; `marked` days get a dot (e.g. a menu already exists).
 * Built from house parts so it also works in the web preview.
 */
export function MonthPicker({ value, onChange, min, marked }: { value: string; onChange: (iso: string) => void; min?: string; marked?: Set<string> }) {
	const [ym, setYm] = useState(() => [Number(value.slice(0, 4)), Number(value.slice(5, 7))] as [number, number]);
	const [y, m] = ym;
	const step = (d: number) => setYm(([yy, mm]) => (mm + d < 1 ? [yy - 1, 12] : mm + d > 12 ? [yy + 1, 1] : [yy, mm + d]));
	return (
		<View className="gap-2">
			<View className="flex-row items-center gap-2">
				<Button variant="secondary" icon={ChevronLeft} label="" a11y="Previous month" onPress={() => step(-1)} />
				<Txt variant="heading" className="flex-1 text-center">{MONTHS[m - 1]} {y}</Txt>
				<Button variant="secondary" icon={ChevronRight} label="" a11y="Next month" onPress={() => step(1)} />
			</View>
			<View className="flex-row">
				{['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, i) => <Txt key={i} variant="caption" className="flex-1 text-center text-muted">{d}</Txt>)}
			</View>
			{monthGrid(y, m).map((week, w) => (
				<View key={w} className="flex-row">
					{week.map((iso, i) => {
						if (!iso) return <View key={i} className="flex-1 h-12" />;
						const off = !!min && iso < min;
						const on = iso === value;
						return (
							<Pressable key={iso} disabled={off} onPress={() => onChange(iso)} accessibilityRole="button" accessibilityState={{ selected: on, disabled: off }}
								accessibilityLabel={`${MONTHS[m - 1]} ${Number(iso.slice(8))}${marked?.has(iso) ? ', has a menu' : ''}`}
								className={`flex-1 h-12 items-center justify-center rounded-input ${on ? 'bg-primary' : ''}`} style={{ opacity: off ? 0.35 : 1 }}>
								<Txt className={on ? 'text-on-primary font-semibold' : ''}>{Number(iso.slice(8))}</Txt>
								{marked?.has(iso) ? <View className={`w-1.5 h-1.5 rounded-full ${on ? 'bg-on-primary' : 'bg-primary'}`} /> : null}
							</Pressable>
						);
					})}
				</View>
			))}
		</View>
	);
}
