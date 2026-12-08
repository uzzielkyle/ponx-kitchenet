import { type ReactNode } from 'react';
import { Pressable, Switch, TextInput, View, type TextInputProps } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { LucideIcon } from 'lucide-react-native';
import { Txt } from './Txt';
import { Button } from './Button';
import { useColors } from './useColors';
import { useFieldMode } from './role';
import { MARK_PATHS } from '../theme/brand';
import { peso } from '../domain/money.ts';

export function Card({ children, className = '', onPress }: { children: ReactNode; className?: string; onPress?: () => void }) {
	const cls = `bg-surface border border-border rounded-card p-4 ${className}`;
	return onPress ? <Pressable onPress={onPress} className={`${cls} active:bg-primary-tint`}>{children}</Pressable> : <View className={cls}>{children}</View>;
}

export type Status = 'paid' | 'partial' | 'unpaid' | 'credit' | 'kulang';
const chip: Record<Status, [string, string]> = {
	paid: ['Paid', 'bg-success-tint text-success-ink'],
	partial: ['Partial', 'bg-warning-tint text-warning-ink'],
	unpaid: ['Unpaid', 'bg-danger-tint text-danger-ink'],
	credit: ['Credit', 'bg-primary-tint text-primary'],
	kulang: ['Kulang', 'bg-warning-tint text-warning-ink'],
};
export function Chip({ status, label }: { status: Status; label?: string }) {
	const [text, cls] = chip[status];
	const [bg, fg] = cls.split(' ');
	return (
		<View className={`${bg} rounded-full px-3 py-1 self-start`}>
			<Txt variant="caption" className={`${fg} font-semibold`}>{label ?? text}</Txt>
		</View>
	);
}

export function PricePill({ centavos }: { centavos: number }) {
	return (
		<View className="bg-primary rounded-full px-3 py-0.5 self-start">
			<Txt variant="label" className="text-on-primary font-semibold" style={{ fontVariant: ['tabular-nums'] }}>{peso(centavos)}</Txt>
		</View>
	);
}

export function Field({ label, hint, ...p }: TextInputProps & { label: string; hint?: string }) {
	const c = useColors();
	const field = useFieldMode();
	return (
		<View className="gap-1">
			<Txt variant="label">{label}</Txt>
			<TextInput
				placeholderTextColor={c.muted}
				className="border border-border rounded-input bg-surface-raised px-3 text-text font-sans"
				style={{ minHeight: field ? 56 : 48, fontSize: field ? 18 : 16 }}
				accessibilityLabel={label}
				{...p}
			/>
			{hint ? <Txt variant="caption" className="text-muted">{hint}</Txt> : null}
		</View>
	);
}

export function Toggle({ label, value, onChange, hint }: { label: string; value: boolean; onChange: (v: boolean) => void; hint?: string }) {
	const c = useColors();
	return (
		<Pressable onPress={() => onChange(!value)} className="flex-row items-center justify-between min-h-12 gap-3" accessibilityRole="switch" accessibilityState={{ checked: value }}>
			<View className="flex-1">
				<Txt>{label}</Txt>
				{hint ? <Txt variant="caption" className="text-muted">{hint}</Txt> : null}
			</View>
			<Switch value={value} onValueChange={onChange} trackColor={{ true: c.primary, false: c.border }} thumbColor={c.bg} />
		</Pressable>
	);
}

/** Two-to-four option segmented control. */
export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
	return (
		<View className="flex-row bg-surface border border-border rounded-input p-1 gap-1">
			{options.map((o) => (
				<Pressable key={o.value} onPress={() => onChange(o.value)} accessibilityRole="button" accessibilityState={{ selected: o.value === value }}
					className={`flex-1 min-h-10 items-center justify-center rounded-lg ${o.value === value ? 'bg-primary' : ''}`}>
					<Txt variant="label" className={o.value === value ? 'text-on-primary font-semibold' : 'text-text'}>{o.label}</Txt>
				</Pressable>
			))}
		</View>
	);
}

export function Mark({ size = 24, color }: { size?: number; color?: string }) {
	const c = useColors();
	return (
		<Svg width={size} height={size} viewBox="0 0 64 64" fill="none">
			{MARK_PATHS.map((p) => <Path key={p.d} d={p.d} stroke={color ?? c.primary} strokeWidth={p.w} strokeLinecap="round" strokeLinejoin="round" />)}
		</Svg>
	);
}

export function Wordmark() {
	return (
		<View className="flex-row items-center gap-2">
			<Mark size={32} />
			<Txt variant="heading" className="font-semibold">{"Ponx's Kitche"}<Txt variant="heading" className="text-primary font-semibold">Net</Txt></Txt>
		</View>
	);
}

export function EmptyState({ icon: Icon, text, action, onAction }: { icon: LucideIcon; text: string; action?: string; onAction?: () => void }) {
	const c = useColors();
	return (
		<View className="items-center gap-4 py-12 px-6">
			<Icon size={40} color={c.muted} strokeWidth={1.75} />
			<Txt className="text-muted text-center">{text}</Txt>
			{action && onAction ? <Button label={action} onPress={onAction} /> : null}
		</View>
	);
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
	return (
		<View className="flex-row items-center justify-between mt-4 mb-2">
			<Txt variant="heading">{children}</Txt>
			{right}
		</View>
	);
}

/** Wrapping single-choice pills (for longer option lists than Segmented). */
export function Choices<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
	return (
		<View className="flex-row flex-wrap gap-2">
			{options.map((o) => {
				const on = o.value === value;
				return (
					<Pressable key={o.value} onPress={() => onChange(o.value)} accessibilityRole="radio" accessibilityState={{ checked: on }}
						className={`min-h-11 px-4 justify-center rounded-full border ${on ? 'bg-primary border-primary' : 'bg-surface border-border'}`}>
						<Txt variant="label" className={on ? 'text-on-primary font-semibold' : 'text-text'}>{o.label}</Txt>
					</Pressable>
				);
			})}
		</View>
	);
}

/** − qty + with large targets. */
export function Stepper({ value, onChange, max, label }: { value: number; onChange: (v: number) => void; max?: number; label: string }) {
	const c = useColors();
	const btn = (d: -1 | 1) => {
		const disabled = d < 0 ? value <= 0 : max !== undefined && value >= max;
		return (
			<Pressable onPress={() => onChange(value + d)} onLongPress={d < 0 ? () => onChange(0) : undefined} disabled={disabled} accessibilityRole="button" accessibilityLabel={`${d < 0 ? 'Less' : 'More'} ${label}`} accessibilityHint={d < 0 ? 'Hold to set to zero' : undefined}
				className="w-12 h-12 rounded-input bg-primary-tint items-center justify-center" style={{ opacity: disabled ? 0.4 : 1 }}>
				<Txt variant="title" className="text-primary" style={{ color: c.primary }}>{d < 0 ? '−' : '+'}</Txt>
			</Pressable>
		);
	};
	return (
		<View className="flex-row items-center gap-2">
			{btn(-1)}
			<Txt variant="heading" className="min-w-8 text-center" style={{ fontVariant: ['tabular-nums'] }}>{value}</Txt>
			{btn(1)}
		</View>
	);
}
