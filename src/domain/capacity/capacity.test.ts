import { test } from 'node:test';
import assert from 'node:assert/strict';
import { allocate, demand, itemStats, kulangLines, kulangMessage, suggestReplacements, type CapItem, type CapLine } from './index.ts';

const t = (min: number) => new Date(Date.UTC(2026, 11, 7, 10, min)).toISOString();
const line = (id: string, item: string, qty: number, min: number, extra: Partial<CapLine> = {}): CapLine =>
	({ id, orderId: `o-${id}`, receivedAt: t(min), menuItemId: item, qty, resolution: null, ...extra });

test('TBD capacity leaves filled null and no kulang', () => {
	const f = allocate([{ id: 'a', capacity: null, allocated: 0 }], [line('1', 'a', 2, 0)]);
	assert.equal(f.get('1'), null);
	assert.equal(kulangLines([line('1', 'a', 2, 0)], f).length, 0);
});

test('FCFS by received_at, not insertion order; allocations reduce online capacity', () => {
	const items: CapItem[] = [{ id: 'a', capacity: 10, allocated: 4 }];
	const lines = [line('late', 'a', 3, 30), line('early', 'a', 4, 5), line('mid', 'a', 2, 10)];
	const f = allocate(items, lines);
	assert.equal(f.get('early'), 4);
	assert.equal(f.get('mid'), 2);
	assert.equal(f.get('late'), 0);
	const k = kulangLines(lines, f);
	assert.deepEqual(k.map((l) => [l.id, l.short]), [['late', 3]]);
});

test('ties on received_at break by order id, deterministic', () => {
	const items: CapItem[] = [{ id: 'a', capacity: 1, allocated: 0 }];
	const a = line('x', 'a', 1, 0, { orderId: 'o-b' }), b = line('y', 'a', 1, 0, { orderId: 'o-a' });
	assert.equal(allocate(items, [a, b]).get('y'), 1);
	assert.equal(allocate(items, [b, a]).get('y'), 1);
});

test('editing received_at earlier moves a late order ahead', () => {
	const items: CapItem[] = [{ id: 'a', capacity: 2, allocated: 0 }];
	const lines = [line('1', 'a', 2, 5), line('2', 'a', 2, 30)];
	assert.equal(allocate(items, lines).get('2'), 0);
	lines[1] = { ...lines[1]!, receivedAt: t(1) };
	assert.equal(allocate(items, lines).get('2'), 2);
	assert.equal(allocate(items, lines).get('1'), 0);
});

test('re-run keeps resolutions: removed frees servings, replaced is capped, replacement goes last', () => {
	const items: CapItem[] = [{ id: 'a', capacity: 3, allocated: 0 }, { id: 'b', capacity: 2, allocated: 0 }];
	const lines = [
		line('1', 'a', 3, 0),
		line('2', 'a', 2, 1, { resolution: 'replaced', replacedQty: 2 }),
		line('2r', 'b', 2, 1, { isReplacement: true, orderId: 'o-2' }),
		line('3', 'b', 1, 0),
		line('4', 'a', 1, 2, { resolution: 'removed' }),
	];
	const f = allocate(items, lines);
	assert.equal(f.get('2'), 0);
	assert.equal(f.get('4'), 0);
	assert.equal(f.get('3'), 1); // earlier original b-line is not bumped by the replacement
	assert.equal(f.get('2r'), 1);
	assert.equal(kulangLines(lines, f).map((l) => l.id).join(), '2r');
	// More cooked later: the replaced line still never refills.
	const f2 = allocate([{ id: 'a', capacity: 9, allocated: 0 }, items[1]!], lines);
	assert.equal(f2.get('2'), 0);
});

test('reduced lines keep their FCFS fill and leave the kulang queue', () => {
	const items: CapItem[] = [{ id: 'a', capacity: 1, allocated: 0 }];
	const lines = [line('1', 'a', 3, 0, { resolution: 'reduced' })];
	const f = allocate(items, lines);
	assert.equal(f.get('1'), 1);
	assert.equal(kulangLines(lines, f).length, 0);
});

test('allocation larger than cooked count gives zero online, not negative', () => {
	const f = allocate([{ id: 'a', capacity: 2, allocated: 5 }], [line('1', 'a', 1, 0)]);
	assert.equal(f.get('1'), 0);
});

test('P2 gate: 30 orders over 8 items with a shortfall resolve FCFS', () => {
	const items: CapItem[] = Array.from({ length: 8 }, (_, i) => ({ id: `i${i}`, capacity: i === 0 ? 10 : 20, allocated: i === 0 ? 2 : 0 }));
	const lines: CapLine[] = Array.from({ length: 30 }, (_, n) => line(`L${String(n).padStart(2, '0')}`, `i${n % 8}`, n % 8 === 0 ? 2 : 1, 59 - n));
	const f = allocate(items, lines);
	const i0 = lines.filter((l) => l.menuItemId === 'i0').sort((a, b) => a.receivedAt.localeCompare(b.receivedAt));
	assert.equal(i0.length, 4); // 4 orders × 2 = 8 wanted, 8 online
	assert.deepEqual(i0.map((l) => f.get(l.id)), [2, 2, 2, 2]);
	const short = { ...items[0]!, capacity: 7 };
	const f2 = allocate([short, ...items.slice(1)], lines);
	assert.deepEqual(i0.map((l) => f2.get(l.id)), [2, 2, 1, 0]); // earliest filled first
	assert.deepEqual(kulangLines(lines, f2).map((l) => l.id), [i0[2]!.id, i0[3]!.id]);
	const st = itemStats([short, ...items.slice(1)], lines, f2).get('i0')!;
	assert.deepEqual(st, { cooked: 7, allocated: 2, ordered: 8, filled: 5, remaining: 0 });
	assert.equal(demand(lines).get('i0'), 8);
});

test('suggestions rank same category, enough left, ±20% price, best seller, closest price', () => {
	const short = { menuItemId: 'adobo', price: 12000, categoryId: 'ulam', need: 2 };
	const c = (id: string, categoryId: string, price: number, remaining: number, isBestSeller = false) => ({ id, name: id, price, categoryId, remaining, isBestSeller });
	const r = suggestReplacements(short, [
		c('flan', 'dessert', 12000, 9),
		c('menudo', 'ulam', 13000, 1),
		c('kare', 'ulam', 20000, 5),
		c('afritada', 'ulam', 13000, 5),
		c('caldereta', 'ulam', 11000, 5, true),
		c('none', 'ulam', 12000, 0),
		c('adobo', 'ulam', 12000, 5),
	]);
	assert.deepEqual(r.map((x) => x.id), ['caldereta', 'afritada', 'kare']);
});

test('kulang message is polite Taglish with the price', () => {
	assert.equal(kulangMessage('Liza', 'Adobo', { name: 'Afritada', price: 13000 }), 'Hi Liza! Sorry po, ubos na ang Adobo. Pwede po palitan ng Afritada (₱130)?');
});
