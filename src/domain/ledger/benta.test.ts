import { test } from 'node:test';
import assert from 'node:assert/strict';
import { bentaLedger } from './benta.ts';

test('benta ledger: walk-ins numbered in time order, their at-sale bayad folded in; later bayad, credit and deliveries are own lines', () => {
	const t = (h: number) => `2026-12-08T0${h}:00:00Z`;
	const lines = bentaLedger(
		[
			{ id: 'w2', number: 'F1-000002', device: 'F1', at: t(3), customer: 'Nena', total: 300 },
			{ id: 'w1', number: 'F1-000001', device: 'F1', at: t(1), customer: 'Walk-in', total: 120 },
		],
		[{ id: 'e1', orderId: 'o1', number: 'M-000001', device: 'F1', at: t(2), customer: 'Tess', total: 320 }],
		[
			{ id: 'p1', number: 'F1-000001', device: 'F1', at: t(1), customer: 'Walk-in', amount: 120, method: 'cash', orderId: 'w1' },  // at sale
			{ id: 'p2', number: 'F1-000002', device: 'F1', at: t(4), customer: 'Nena', amount: 100, method: 'gcash', orderId: 'w2' },    // later
			{ id: 'p3', number: 'F1-000003', device: 'F1', at: t(5), customer: 'Ana', amount: 500, method: 'cash', orderId: null },      // advance
			{ id: 'p4', number: 'M-000004', device: 'M', at: t(6), customer: 'Ben', amount: 200, method: 'cash', orderId: null, toCredit: 0 }, // old utang
		],
	);
	assert.deepEqual(lines.map((l) => l.title), ['Walk-in 1', 'Pre-order · Tess', 'Walk-in 2 · Nena', 'Bayad · Nena', 'Credit · Ana', 'Bayad · Ben']);
	const w1 = lines[0]!;
	assert.ok(w1.kind === 'walkin' && w1.paidAtSale.map((p) => p.id).join() === 'p1');
});
