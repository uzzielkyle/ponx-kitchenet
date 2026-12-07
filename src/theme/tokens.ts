/** Single source for UI colors (NativeWind via CSS vars) and Skia renderers. */
export const palette = {
	light: {
		bg: '#FFFFFF', surface: '#FAFAFA', 'surface-raised': '#FFFFFF', border: '#E7E5EA',
		text: '#1C1A1F', muted: '#6B6672',
		primary: '#7C3AED', 'primary-pressed': '#6D28D9', 'primary-tint': '#F3EEFE', 'on-primary': '#FFFFFF',
		success: '#16A34A', warning: '#D97706', danger: '#DC2626',
		// Text-on-tint variants: the brand status fills are below 4.5:1 as text on white.
		'success-ink': '#15803D', 'warning-ink': '#B45309', 'danger-ink': '#B91C1C',
		'success-tint': '#ECFDF3', 'warning-tint': '#FEF6E7', 'danger-tint': '#FEF2F2',
	},
	dark: {
		bg: '#121014', surface: '#1C1A1F', 'surface-raised': '#252229', border: '#34303A',
		text: '#F4F2F7', muted: '#A19BAA',
		primary: '#A78BFA', 'primary-pressed': '#8B5CF6', 'primary-tint': '#2A1F47', 'on-primary': '#121014',
		success: '#4ADE80', warning: '#FBBF24', danger: '#F87171',
		'success-ink': '#4ADE80', 'warning-ink': '#FBBF24', 'danger-ink': '#F87171',
		'success-tint': '#14291C', 'warning-tint': '#2E2410', 'danger-tint': '#301818',
	},
} as const;

export type ColorToken = keyof typeof palette.light;
export type Scheme = keyof typeof palette;

/** Generated images (collage, receipts) are always light. */
export const imageColors = palette.light;

export const radius = { card: 16, input: 12, photo: 24 } as const;
export const space = [4, 8, 12, 16, 24, 32, 48] as const;

export const fonts = {
	regular: 'PlusJakartaSans_400Regular',
	medium: 'PlusJakartaSans_500Medium',
	semibold: 'PlusJakartaSans_600SemiBold',
	bold: 'PlusJakartaSans_700Bold',
} as const;

/** [size, lineHeight] in px. Field phone adds +2 to every size. */
export const typeScale = {
	display: [28, 34], title: [22, 28], heading: [18, 24], body: [16, 24], label: [14, 20], caption: [12, 16],
} as const;

/** Text/background pairs that must reach WCAG AA 4.5:1. */
export const textPairs: readonly [ColorToken, ColorToken][] = [
	['text', 'bg'], ['text', 'surface'], ['text', 'surface-raised'],
	['muted', 'bg'], ['muted', 'surface'],
	['primary', 'bg'], ['primary', 'primary-tint'], ['on-primary', 'primary'],
	['success-ink', 'success-tint'], ['warning-ink', 'warning-tint'], ['danger-ink', 'danger-tint'],
	['success-ink', 'bg'], ['warning-ink', 'bg'], ['danger-ink', 'bg'],
];

export function contrast(a: string, b: string): number {
	const lum = (hex: string) => {
		const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
			.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
		return 0.2126 * c[0]! + 0.7152 * c[1]! + 0.0722 * c[2]!;
	};
	const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p) as [number, number];
	return (x + 0.05) / (y + 0.05);
}
