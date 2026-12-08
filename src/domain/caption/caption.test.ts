import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildCaption, buildCaptions, fill, type CaptionItem } from './index.ts';

const items: CaptionItem[] = [
	{ id: 'a', name: 'Adobo', price: 12000, categoryName: 'Ulam', categoryOrder: 0, isBestSeller: false, isHighlight: false },
	{ id: 'b', name: 'Sinigang', price: 13500, categoryName: 'Ulam', categoryOrder: 0, isBestSeller: true, isHighlight: true },
	{ id: 'c', name: 'Leche Flan', price: 6000, categoryName: 'Dessert', categoryOrder: 2, isBestSeller: false, isHighlight: false },
];
const base = { deliveryDate: '2026-12-08', items, business: "Ponx's KitcheNet" };

test('caption: header with weekday and long date, categories in order, best sellers first', () => {
	const c = buildCaption(base);
	assert.match(c, /^Good morning po! ☀️ Menu natin for Tuesday, December 8/);
	const lines = c.split('\n');
	const ulam = lines.indexOf('ULAM');
	assert.equal(lines[ulam + 1], ' • Sinigang ★ – ₱135');
	assert.equal(lines[ulam + 2], ' • Adobo – ₱120');
	assert.ok(lines.indexOf('DESSERT') > ulam);
	assert.match(c, /Salamat po 💜 — Ponx's KitcheNet$/);
});

test('caption: highlights line comes first', () => {
	const lines = buildCaption(base).split('\n');
	assert.equal(lines[2], '⭐ Highlights: Sinigang');
	assert.ok(lines.indexOf('ULAM') > 2);
});

test('caption: hides prices when showPrice is false', () => {
	const c = buildCaption({ ...base, showPrice: false });
	assert.ok(!c.includes('₱'));
	assert.match(c, / • Adobo$/m);
});

test('caption: custom template and unknown placeholders survive', () => {
	assert.equal(fill('{a}-{zz}', { a: 'x' }), 'x-{zz}');
	const c = buildCaption({ ...base, template: { header: 'Menu {date}', item: '- {name} {price}', footer: 'Salamat {business}' } });
	assert.match(c, /^Menu December 8/);
	assert.match(c, /- Adobo ₱120/);
	assert.match(c, /Salamat Ponx's KitcheNet$/);
});

test('captions per page include only that page\'s items', () => {
	const r = buildCaptions(base, [['a', 'b'], ['c']]);
	assert.ok(r.pages[0]!.includes('Adobo') && !r.pages[0]!.includes('Leche'));
	assert.ok(r.pages[1]!.includes('Leche') && !r.pages[1]!.includes('Highlights'));
	assert.ok(r.full.includes('Leche') && r.full.includes('Adobo'));
});

test('caption: occasion greeting on top; everyday has none', async () => {
	const { buildCaption, OCCASION_GREETING } = await import('./index.ts');
	const base = { deliveryDate: '2026-12-24', business: 'Ponx', items: [] };
	assert.equal(buildCaption({ ...base, occasion: 'christmas' }).split('\n')[0], OCCASION_GREETING.christmas);
	assert.equal(buildCaption({ ...base, occasion: 'plain' }), buildCaption(base));
});
