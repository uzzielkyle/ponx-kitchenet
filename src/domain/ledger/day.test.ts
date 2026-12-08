import { test } from 'node:test';
import assert from 'node:assert/strict';
import { daySummary, type DayOrder } from './day.ts';

const o = (id: string, p: Partial<DayOrder>): DayOrder => ({ id, number: id, customer: 'Nena', device: 'M', source: 'online', cancelled: false, delivered: true, lines: [{ menuItemId: 'a', qty: 2, filled: null, unitPrice: 100 }], ...p });

test('day summary: sales and collections per phone, prepared vs sold, deliveries, utang added', () => {
	const s = daySummary({
		date: '2026-12-08',
		items: [{ id: 'a', name: 'Adobo', prepared: 10 }],
		orders: [
			o('o1', {}),
			o('o2', { delivered: false, customer: 'Ben' }),
			o('o3', { cancelled: true }),
			o('w1', { source: 'walkin', device: 'F1', lines: [{ menuItemId: 'a', qty: 3, filled: 3, unitPrice: 100 }] }),
		],
		payments: [
			{ id: 'p1', device: 'F1', method: 'cash', amount: 300, day: '2026-12-08', orderId: 'w1' },
			{ id: 'p2', device: 'M', method: 'gcash', amount: 50, day: '2026-12-09', orderId: 'o1' }, // paid a later day: counts on that day, not here
			{ id: 'p3', device: 'M', method: 'cash', amount: 999, day: '2026-12-07', orderId: null }, // another day
		],
		unpaid: new Map([['o1', 150], ['o2', 200], ['w1', 0]]),
	});
	assert.equal(s.byDevice.get('M')!.preorders, 200);
	assert.equal(s.byDevice.get('F1')!.walkins, 300);
	assert.equal(s.byDevice.get('F1')!.byMethod.get('cash'), 300);
	assert.equal(s.byDevice.get('M')?.collected ?? 0, 0);
	assert.deepEqual(s.dishes, [{ name: 'Adobo', prepared: 10, sold: 5 }]);
	assert.deepEqual([s.delivered.length, s.undelivered.length, s.cancelled.length], [1, 1, 1]);
	assert.deepEqual(s.utang, [{ customer: 'Nena', amount: 150 }], 'undelivered orders add no utang');
});
