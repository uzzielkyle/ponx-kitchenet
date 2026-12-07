import { Pressable, View } from 'react-native';
import type { LucideIcon } from 'lucide-react-native';
import { Txt } from './Txt';
import { useFieldMode } from './role';
import { useColors } from './useColors';

type Variant = 'primary' | 'secondary' | 'tertiary' | 'destructive';

const box: Record<Variant, string> = {
	primary: 'bg-primary active:bg-primary-pressed',
	secondary: 'bg-primary-tint',
	tertiary: '',
	destructive: 'border border-danger bg-bg',
};
const ink: Record<Variant, string> = {
	primary: 'text-on-primary', secondary: 'text-primary', tertiary: 'text-primary', destructive: 'text-danger-ink',
};

export function Button({ label, onPress, variant = 'primary', icon: Icon, disabled, className = '', small, a11y }: {
	label: string; a11y?: string; onPress: () => void; variant?: Variant; icon?: LucideIcon; disabled?: boolean; className?: string; small?: boolean;
}) {
	const field = useFieldMode();
	const c = useColors();
	const color = { primary: c['on-primary'], secondary: c.primary, tertiary: c.primary, destructive: c['danger-ink'] }[variant];
	const h = field ? 56 : small ? 40 : 48; // Field phone: 56px minimum target (branding §3)
	return (
		<Pressable
			accessibilityRole="button"
			accessibilityLabel={a11y ?? label}
			accessibilityState={{ disabled }}
			onPress={onPress}
			disabled={disabled}
			style={{ minHeight: h, opacity: disabled ? 0.45 : 1 }}
			className={`rounded-input px-4 flex-row items-center justify-center ${box[variant]} ${className}`}
		>
			<View className="flex-row items-center gap-2">
				{Icon ? <Icon size={field ? 26 : 20} color={color} strokeWidth={1.75} /> : null}
				{label ? <Txt variant="label" className={`font-semibold ${ink[variant]}`}>{label}</Txt> : null}
			</View>
		</Pressable>
	);
}
