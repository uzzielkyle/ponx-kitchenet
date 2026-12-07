import type { Config } from 'tailwindcss';
import { palette, radius, fonts } from './src/theme/tokens.ts';

// Colors resolve through CSS vars set in app/_layout.tsx, so light/dark follow the system.
const colors = Object.fromEntries(Object.keys(palette.light).map((k) => [k, `var(--${k})`]));

export default {
	// Theme follows the system via CSS vars in app/_layout.tsx, not dark: variants. 'media' makes NativeWind's web runtime throw
	// "Cannot manually set color scheme" when its stylesheet loads late (dev server).
	darkMode: 'class',
	content: ['./app/**/*.{ts,tsx}', './src/**/*.{ts,tsx}'],
	presets: [require('nativewind/preset')],
	theme: {
		extend: {
			colors,
			borderRadius: { card: `${radius.card}px`, input: `${radius.input}px` },
			fontFamily: { sans: [fonts.regular], medium: [fonts.medium], semibold: [fonts.semibold], bold: [fonts.bold] },
			fontSize: {
				display: ['28px', '34px'], title: ['22px', '28px'], heading: ['18px', '24px'],
				body: ['16px', '24px'], label: ['14px', '20px'], caption: ['12px', '16px'],
			},
		},
	},
} satisfies Config;
