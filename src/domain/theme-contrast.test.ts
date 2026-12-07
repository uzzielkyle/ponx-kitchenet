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
