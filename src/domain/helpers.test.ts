import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, daysBetween, todayManila, toManilaInput, fromManilaInput, clock, when } from './dates.ts';
import { wrapText } from './text.ts';
import { checkPin, hashPin, validPin } from './pin.ts';
import { parsePeso, centavosToInput } from './money.parse.ts';

test('dates: Manila today, addDays across month end, daysBetween', () => {
	assert.equal(todayManila(new Date('2026-12-07T17:00:00Z')), '2026-12-08'); // 1 AM Manila
	assert.equal(addDays('2026-12-31', 1), '2027-01-01');
	assert.equal(daysBetween('2026-12-01', '2026-12-08T10:00:00Z'), 7);
});

const m = (s: string) => s.length * 10;
test('wrapText: fits, wraps, and ellipsizes the last line', () => {
	assert.deepEqual(wrapText('Adobo', 100, 2, m), ['Adobo']);
	assert.deepEqual(wrapText('Pork Sinigang sa Miso', 140, 2, m), ['Pork Sinigang', 'sa Miso']);
	assert.deepEqual(wrapText('Pork Sinigang sa Miso', 140, 1, m), ['Pork Sinigang…']);
	assert.deepEqual(wrapText('Chicken Adobo', 70, 2, m), ['Chicken', 'Adobo']);
	const [one] = wrapText('Supercalifragilistic', 80, 1, m);
	assert.ok(one!.endsWith('…') && m(one!) <= 80);
});

test('pin: 4–6 digits, salted hash verifies', () => {
	assert.ok(validPin('1234') && !validPin('12a4') && !validPin('123'));
	const h = hashPin('2468');
	assert.ok(checkPin('2468', h));
	assert.ok(!checkPin('1357', h));
	assert.ok(!checkPin('2468', null));
	assert.notEqual(hashPin('2468'), h); // salted
});

test('parsePeso: exact centavos, rejects junk', () => {
	assert.equal(parsePeso('1,250'), 125000);
	assert.equal(parsePeso('₱99.5'), 9950);
	assert.equal(parsePeso('0.07'), 7);
	assert.equal(parsePeso('12.345'), null);
	assert.equal(parsePeso('-5'), null);
	assert.equal(parsePeso(''), null);
	assert.equal(centavosToInput(9950), '99.50');
	assert.equal(centavosToInput(12000), '120');
});

test('received-at editing round-trips through Manila time', () => {
	assert.equal(toManilaInput('2026-12-07T16:30:00.000Z'), '2026-12-08 00:30');
	assert.equal(fromManilaInput('2026-12-08 00:30'), '2026-12-07T16:30:00.000Z');
	assert.equal(fromManilaInput('2026-12-08 7:05'), '2026-12-07T23:05:00.000Z');
	assert.equal(fromManilaInput('2026-12-08 25:00'), null);
	assert.equal(fromManilaInput('yesterday'), null);
});

test('weekStart: Monday of the Mon–Sun week', async () => {
	const { weekStart } = await import('./dates.ts');
	assert.equal(weekStart('2026-12-08'), '2026-12-07'); // Tue → Mon
	assert.equal(weekStart('2026-12-07'), '2026-12-07'); // Mon
	assert.equal(weekStart('2026-12-13'), '2026-12-07'); // Sun stays in the same week
	assert.equal(weekStart('2027-01-01'), '2026-12-28'); // across the year
});

test('menuDeleteBlock: past never, today only an unposted draft with no orders, future always', async () => {
	const { menuDeleteBlock } = await import('./dates.ts');
	const t = '2026-12-08';
	assert.match(menuDeleteBlock({ delivery_date: '2026-12-07', status: 'draft' }, t, 0)!, /Past/);
	assert.equal(menuDeleteBlock({ delivery_date: t, status: 'draft' }, t, 0), null);
	assert.ok(menuDeleteBlock({ delivery_date: t, status: 'posted' }, t, 0));
	assert.ok(menuDeleteBlock({ delivery_date: t, status: 'draft' }, t, 1));
	assert.equal(menuDeleteBlock({ delivery_date: '2026-12-09', status: 'capacity_set' }, t, 5), null);
});

test('activeMenu: today unless ended, else the next upcoming; never past', async () => {
	const { activeMenu } = await import('./dates.ts');
	const m = (d: string, status = 'posted') => ({ delivery_date: d, status });
	const t = '2026-12-08';
	assert.equal(activeMenu([m('2026-12-07'), m('2026-12-10'), m(t), m('2026-12-09')], t)?.delivery_date, t);
	assert.equal(activeMenu([m(t, 'closed'), m('2026-12-10'), m('2026-12-09')], t)?.delivery_date, '2026-12-09');
	assert.equal(activeMenu([m('2026-12-07')], t), undefined);
});

test('monthGrid: Sunday-first weeks, padded, every day once', async () => {
	const { monthGrid } = await import('./dates.ts');
	const dec = monthGrid(2026, 12); // Dec 1 2026 is a Tuesday
	assert.deepEqual(dec[0]!.slice(0, 3), [null, null, '2026-12-01']);
	assert.equal(dec.flat().filter(Boolean).length, 31);
	assert.ok(dec.every((w) => w.length === 7));
	assert.equal(monthGrid(2028, 2).flat().filter(Boolean).length, 29); // leap year
});

test('12-hour times in Manila; date fields accept AM/PM or 24-hour', () => {
	assert.equal(clock('2026-12-08T08:35:00Z'), '4:35 PM');
	assert.equal(clock('2026-12-07T16:05:00Z'), '12:05 AM');
	assert.equal(clock('2026-12-08T04:00:00Z'), '12:00 PM');
	assert.equal(when('2026-12-08T01:07:00Z'), '2026-12-08 9:07 AM');
	assert.equal(fromManilaInput('2026-12-08 4:35 PM'), '2026-12-08T08:35:00.000Z');
	assert.equal(fromManilaInput('2026-12-08 12:05 am'), '2026-12-07T16:05:00.000Z');
	assert.equal(fromManilaInput('2026-12-08 16:35'), '2026-12-08T08:35:00.000Z');
	assert.equal(fromManilaInput('2026-12-08 13:00 PM'), null);
	assert.equal(fromManilaInput(when('2026-12-08T08:35:00Z')), '2026-12-08T08:35:00.000Z');
});
