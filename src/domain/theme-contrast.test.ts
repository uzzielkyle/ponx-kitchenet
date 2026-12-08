import { test } from 'node:test';
import assert from 'node:assert/strict';
import { palette, textPairs, contrast } from '../theme/tokens.ts';

for (const scheme of ['light', 'dark'] as const) {
	test(`${scheme}: text pairs reach 4.5:1`, () => {
		for (const [fg, bg] of textPairs) {
			const r = contrast(palette[scheme][fg], palette[scheme][bg]);
			assert.ok(r >= 4.5, `${scheme} ${fg} on ${bg} = ${r.toFixed(2)}`);
		}
	});
}

test('collage themes: text on background and price badges reach 4.5:1', async () => {
	const { collageThemes } = await import('../theme/tokens.ts');
	const { THEME_IDS } = await import('./theme/index.ts');
	for (const id of THEME_IDS) {
		const t = collageThemes[id];
		for (const [fg, bg, name] of [[t.ink, t.bg, 'ink'], [t.muted, t.bg, 'muted'], [t.onAccent, t.accent, 'badge'], [t.ink, t.tint, 'card']] as const) {
			assert.ok(contrast(fg, bg) >= 4.5, `${id} ${name} = ${contrast(fg, bg).toFixed(2)}`);
		}
	}
});
