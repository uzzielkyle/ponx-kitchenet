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

/** Background motif drawn behind a collage (src/render/patterns.ts). */
export type Motif = 'doodles' | 'banig' | 'wash' | 'none' | 'parol' | 'confetti' | 'hearts' | 'flowers' | 'stripes' | 'sunstars' | 'coins' | 'palms' | 'candles' | 'sun' | 'waves' | 'pencils';
export interface CollageTheme { bg: string; ink: string; muted: string; accent: string; onAccent: string; rule: string; tint: string; motif: Motif; motifColors: string[] }

const everyday = { bg: '#FFFFFF', ink: '#1C1A1F', muted: '#6B6672', accent: '#7C3AED', onAccent: '#FFFFFF', rule: '#E7E5EA', tint: '#F3EEFE' };
/** Collage occasion themes (decided 2026-12-08). Light backgrounds so text stays readable; keys = ThemeId. */
export const collageThemes = {
	plain: { ...everyday, motif: 'doodles', motifColors: ['#7C3AED', '#F59E0B', '#16A34A'] },
	christmas: { bg: '#FBF7F0', ink: '#1F2A1F', muted: '#56614F', accent: '#B91C1C', onAccent: '#FFFFFF', rule: '#E6DCCB', tint: '#F4EBDD', motif: 'parol', motifColors: ['#B91C1C', '#15803D', '#D4A017'] },
	newyear: { bg: '#FFFDF5', ink: '#1C1917', muted: '#5F5A52', accent: '#A16207', onAccent: '#FFFFFF', rule: '#EDE6D3', tint: '#FBF3DC', motif: 'confetti', motifColors: ['#D4A017', '#1E3A8A', '#DB2777'] },
	cny: { bg: '#FFF5F0', ink: '#3B0A0A', muted: '#73413A', accent: '#B91C1C', onAccent: '#FFFFFF', rule: '#F3D9CF', tint: '#FDE6DC', motif: 'coins', motifColors: ['#C1121F', '#D4A017'] },
	valentines: { bg: '#FFF5F7', ink: '#3A1020', muted: '#7A4A5C', accent: '#BE185D', onAccent: '#FFFFFF', rule: '#F6D9E2', tint: '#FCE4EC', motif: 'hearts', motifColors: ['#DB2777', '#F9A8D4'] },
	holyweek: { bg: '#FAF8F3', ink: '#2B2A26', muted: '#625E54', accent: '#6B4F3A', onAccent: '#FFFFFF', rule: '#E8E2D4', tint: '#EFE9DC', motif: 'palms', motifColors: ['#7C8B5A', '#B8A77A'] },
	summer: { bg: '#FFFBEB', ink: '#1F2937', muted: '#5B6270', accent: '#C2410C', onAccent: '#FFFFFF', rule: '#F3E6C4', tint: '#FEF0C7', motif: 'sun', motifColors: ['#F59E0B', '#38BDF8'] },
	mothers: { bg: '#FFF7F9', ink: '#3A2230', muted: '#76566A', accent: '#BE185D', onAccent: '#FFFFFF', rule: '#F4DCE5', tint: '#FCE7F0', motif: 'flowers', motifColors: ['#F472B6', '#A78BFA', '#FCD34D'] },
	fathers: { bg: '#F6F8FB', ink: '#0F1E33', muted: '#4A5568', accent: '#1E3A8A', onAccent: '#FFFFFF', rule: '#DCE3EE', tint: '#E3EAF5', motif: 'stripes', motifColors: ['#1E3A8A', '#C8A97E'] },
	independence: { bg: '#FFFFFF', ink: '#0B1F4D', muted: '#4A5872', accent: '#0038A8', onAccent: '#FFFFFF', rule: '#E2E8F3', tint: '#E8EEFA', motif: 'sunstars', motifColors: ['#FCD116', '#0038A8', '#CE1126'] },
	school: { bg: '#FFFEF7', ink: '#1F2937', muted: '#566070', accent: '#1D4ED8', onAccent: '#FFFFFF', rule: '#E6EAF2', tint: '#E8EEFB', motif: 'pencils', motifColors: ['#2563EB', '#F59E0B', '#EF4444'] },
	vacation: { bg: '#F0FBFF', ink: '#0C2A3A', muted: '#45606E', accent: '#0E7490', onAccent: '#FFFFFF', rule: '#D5EEF6', tint: '#DDF3FA', motif: 'waves', motifColors: ['#0EA5E9', '#14B8A6', '#F59E0B'] },
	undas: { bg: '#F7F6F3', ink: '#2A2A2A', muted: '#5E5B57', accent: '#57534E', onAccent: '#FFFFFF', rule: '#E4E1DB', tint: '#ECE9E3', motif: 'candles', motifColors: ['#A8A29E', '#F59E0B'] },
	birthday: { bg: '#FFFDF7', ink: '#1F1A2E', muted: '#5E5870', accent: '#7C3AED', onAccent: '#FFFFFF', rule: '#ECE7F5', tint: '#F3EEFE', motif: 'confetti', motifColors: ['#7C3AED', '#F59E0B', '#EC4899', '#10B981'] },
	wedding: { bg: '#FFFDF9', ink: '#2D2A26', muted: '#635D55', accent: '#8A5A00', onAccent: '#FFFFFF', rule: '#EEE6D8', tint: '#F6EFE2', motif: 'flowers', motifColors: ['#D6C3A5', '#E9D5DA', '#C4B5A0'] },
} satisfies Record<string, CollageTheme>;

/** Everyday backgrounds: the plain theme with a chosen motif and, for 'wash', soft corner colors. */
export const everydayMotifColors: Record<'doodles' | 'banig' | 'wash' | 'none', string[]> = {
	doodles: ['#7C3AED', '#F59E0B', '#16A34A'], banig: ['#C08A4B', '#7C3AED'], wash: ['#C4B5FD', '#FDE68A', '#A7F3D0'], none: [],
};

/** Solid dark everyday looks (decided 2026-12-08): one deep color, cream text, one accent, no motif. */
export const solidLooks = {
	plum: { bg: '#3A1C42', ink: '#F6EFE2', muted: '#CDBBD2', accent: '#E2C28A', onAccent: '#3A1C42', rule: '#6A4A70', tint: '#4C2A55', motif: 'none', motifColors: [] },
	aubergine: { bg: '#2A1733', ink: '#F6EFE2', muted: '#C3B3CC', accent: '#C9A7EB', onAccent: '#2A1733', rule: '#56405F', tint: '#3A2445', motif: 'none', motifColors: [] },
	charcoal: { bg: '#1E1C22', ink: '#F6EFE2', muted: '#BDB8C4', accent: '#A78BFA', onAccent: '#1E1C22', rule: '#46424D', tint: '#2C2931', motif: 'none', motifColors: [] },
} satisfies Record<string, CollageTheme>;
