import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collageText } from './collageText.ts';

const base = { deliveryDate: '2026-12-09', business: "Aling Ponx's", page: 'Ponx Kitchen PH', contact: '0917 123 4567', settings: {} };

test('defaults fill the date and footer', () => {
	const t = collageText(base);
	assert.equal(t.title, 'Menu for Wednesday, December 9');
	assert.equal(t.footer, 'Ponx Kitchen PH · 0917 123 4567');
	assert.equal(t.business, "Aling Ponx's");
});

test('per post beats Settings, Settings beats default, empty Settings hides the line', () => {
	const t = collageText({ ...base, settings: { title: 'Ulam ngayong {weekday}', tagline: '' }, post: { title: 'Pasko Special!', tagline: '  ' } });
	assert.equal(t.title, 'Pasko Special!');
	assert.equal(t.tagline, '', 'blank per-post falls back to Settings, which is empty');
	assert.equal(collageText({ ...base, settings: { title: 'Ulam ngayong {weekday}' } }).title, 'Ulam ngayong Wednesday');
});

test('footer drops separators around missing parts', () => {
	assert.equal(collageText({ ...base, contact: '' }).footer, 'Ponx Kitchen PH');
	assert.equal(collageText({ ...base, settings: { footer: 'Order via {page} · {contact} · Salamat!' }, page: '' }).footer, 'Order via · 0917 123 4567 · Salamat!');
});
