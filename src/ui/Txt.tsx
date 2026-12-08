import { Text, type TextProps } from 'react-native';
import { useContext } from 'react';
import { TextScaleContext, useFieldMode } from './role';
import { palette } from '../theme/tokens';

// A caller's color class must replace the default: NativeWind resolves two text colors by stylesheet order, not class order.
const colorClass = new RegExp(`(^|\\s)text-(${Object.keys(palette.light).join('|')})(\\s|$)`);

const variants = {
	display: ['text-display font-bold', 'text-[30px] leading-[36px] font-bold'],
	title: ['text-title font-bold', 'text-[24px] leading-[30px] font-bold'],
	heading: ['text-heading font-semibold', 'text-[20px] leading-[26px] font-semibold'],
	body: ['text-body font-sans', 'text-[18px] leading-[26px] font-sans'],
	label: ['text-label font-medium', 'text-[16px] leading-[22px] font-medium'],
	caption: ['text-caption font-medium', 'text-[14px] leading-[18px] font-medium'],
} as const;

export type TxtVariant = keyof typeof variants;
// Field px sizes [font, line] per variant, for the text size setting.
const fieldPx: Record<TxtVariant, [number, number]> = { display: [30, 36], title: [24, 30], heading: [20, 26], body: [18, 26], label: [16, 22], caption: [14, 18] };

export function Txt({ variant = 'body', className = '', style, ...p }: TextProps & { variant?: TxtVariant; className?: string }) {
	const field = useFieldMode();
	const scale = useContext(TextScaleContext);
	const [fs, lh] = fieldPx[variant];
	const scaled = field && scale !== 1 ? [{ fontSize: Math.round(fs * scale), lineHeight: Math.round(lh * scale) }, style] : style;
	return <Text className={`${colorClass.test(className) ? '' : 'text-text '}${variants[variant][field ? 1 : 0]} ${className}`} style={scaled} {...p} />;
}

/** Prices: tabular numbers, SemiBold. */
export function Money({ className = '', ...p }: TextProps & { className?: string }) {
	return <Txt variant="body" className={`font-semibold ${className}`} style={{ fontVariant: ['tabular-nums'] }} {...p} />;
}
