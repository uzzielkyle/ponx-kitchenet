import { test } from 'node:test';
import assert from 'node:assert/strict';
import { balanceBefore, buildLedgers, canonicalizer, customerStatus, lineCharge, utangList, type LCorrection, type LOrder, type LPayment } from './index.ts';

const day = (d: number, h = 10) => new Date(Date.UTC(2026, 11, d, h)).toISOString();
const o = (id: string, cust: string, d: number, charge: number, cancelled = false, delivered = true): LOrder => ({ id, customerId: cust, at: day(d), number: id, charge, cancelled, delivered });
const p = (id: string, cust: string, d: number, amount: number, orderId: string | null = null, h = 12): LPayment => ({ id, customerId: cust, orderId, amount, at: day(d, h), number: id, method: 'cash' });
const base = { corrections: [] as LCorrection[], customers: [] };

test('lineCharge uses filled qty once set', () => {
	assert.equal(lineCharge({ qty: 3, filled_qty: null, unit_price: 100 }), 300);
	assert.equal(lineCharge({ qty: 3, filled_qty: 1, unit_price: 100 }), 100);
});

test('P3 gate: 3 menus with partial, advance and FIFO payments', () => {
	const orders = [o('A1', 'ana', 1, 30000), o('A2', 'ana', 2, 20000), o('A3', 'ana', 3, 15000), o('B1', 'ben', 1, 10000), o('B2', 'ben', 3, 12000)];
	const payments = [
		p('pa1', 'ana', 2, 10000),          // unlinked, partial → oldest (A1)
		p('pa2', 'ana', 3, 15000, 'A3'),    // linked → A3 paid
		p('pb1', 'ben', 1, 30000, null, 8), // advance before any order → credit pays B1 then B2
	];
	const L = buildLedgers({ ...base, orders, payments });
	const ana = L.get('ana')!;
	assert.equal(ana.balance, 30000 + 20000 + 15000 - 25000);
	assert.deepEqual([...ana.orders.values()].map((x) => [x.paid, x.status]), [[10000, 'partial'], [0, 'unpaid'], [15000, 'paid']]);
	assert.equal(ana.oldestUnpaidAt, day(1));
	const ben = L.get('ben')!;
	assert.equal(ben.balance, -8000);
	assert.equal(customerStatus(ben.balance), 'credit');
	assert.deepEqual([...ben.orders.values()].map((x) => x.status), ['paid', 'paid']);
	assert.deepEqual(ben.timeline.map((e) => e.running), [-30000, -20000, -8000]);
	assert.deepEqual(utangList(L).map((l) => l.customerId), ['ana']);
});

test('linked overpayment spills to older orders, then credit', () => {
	const L = buildLedgers({ ...base, orders: [o('1', 'c', 1, 5000), o('2', 'c', 2, 5000)], payments: [p('x', 'c', 2, 12000, '2')] });
	const c = L.get('c')!;
	assert.deepEqual([...c.orders.values()].map((x) => x.status), ['paid', 'paid']);
	assert.equal(c.balance, -2000);
});

test('cancelled orders and voided payments do not count', () => {
	const corrections: LCorrection[] = [{ id: 'v', targetTable: 'payments', targetId: 'bad', kind: 'void', amount: null, intoId: null, at: day(3), reason: 'wrong' }];
	const L = buildLedgers({ corrections, customers: [], orders: [o('1', 'c', 1, 5000), o('2', 'c', 2, 9000, true)], payments: [p('bad', 'c', 2, 5000)] });
	assert.equal(L.get('c')!.balance, 5000);
});

test('adjustments change the balance and show in the timeline', () => {
	const corrections: LCorrection[] = [{ id: 'a', targetTable: 'customers', targetId: 'c', kind: 'adjust', amount: -1000, intoId: null, at: day(2), reason: 'Discount' }];
	const c = buildLedgers({ corrections, customers: [], orders: [o('1', 'c', 1, 5000)], payments: [] }).get('c')!;
	assert.equal(c.balance, 4000);
	assert.equal(c.timeline[1]!.ref, 'Discount');
});

test('merges (row field or correction) combine balances; cycles are safe', () => {
	const customers = [{ id: 'lisa', name: 'Lisa', mergedIntoId: 'liza' }, { id: 'liza', name: 'Liza', mergedIntoId: null }];
	const corrections: LCorrection[] = [{ id: 'm', targetTable: 'customers', targetId: 'fieldLiza', kind: 'merge', amount: null, intoId: 'liza', at: day(1), reason: null }];
	const L = buildLedgers({ customers, corrections, orders: [o('1', 'lisa', 1, 1000), o('2', 'fieldLiza', 1, 2000)], payments: [p('x', 'liza', 2, 500)] });
	assert.equal(L.get('liza')!.balance, 2500);
	assert.equal(L.has('lisa'), false);
	const loop = canonicalizer([{ id: 'a', name: 'a', mergedIntoId: 'b' }, { id: 'b', name: 'b', mergedIntoId: 'a' }], []);
	assert.ok(['a', 'b'].includes(loop('a')));
});

test('balanceBefore gives the previous balance for an order slip', () => {
	const c = buildLedgers({ ...base, orders: [o('1', 'c', 1, 5000), o('2', 'c', 3, 3000)], payments: [p('x', 'c', 2, 2000)] }).get('c')!;
	assert.equal(balanceBefore(c, '2'), 3000);
	assert.equal(balanceBefore(c, '1'), 0);
});

test('orders count toward utang only once delivered; money paid before delivery waits as credit', () => {
	const L = buildLedgers({
		orders: [o('o1', 'c', 1, 30000), o('o2', 'c', 2, 20000, false, false)],
		payments: [{ id: 'p1', customerId: 'c', orderId: 'o2', amount: 20000, at: day(2), number: 'p1', method: 'cash' }],
		corrections: [], customers: [],
	}).get('c')!;
	assert.equal(L.charges, 30000);
	assert.equal(L.balance, 10000);
	assert.equal(L.orders.has('o2'), false);
	assert.equal(L.orders.get('o1')?.status, 'partial');
	assert.equal(balanceBefore(L, 'o2'), 10000, 'slip for the undelivered order shows the current balance as previous');
});

const opening = (id: string, cust: string, amount: number, at = day(1, 0)): LCorrection => ({ id, targetTable: 'customers', targetId: cust, kind: 'opening', amount, intoId: null, at, reason: null });

test('opening utang is paid first (oldest), opening credit pays new orders, voided opening is ignored', () => {
	const L = buildLedgers({ ...base, corrections: [opening('op', 'ana', 50000)], orders: [o('A1', 'ana', 3, 20000)], payments: [p('pa', 'ana', 4, 50000)] });
	const ana = L.get('ana')!;
	assert.equal(ana.balance, 20000);
	assert.equal(ana.orders.get('op')!.status, 'paid', 'old utang paid before the newer order');
	assert.equal(ana.orders.get('A1')!.status, 'unpaid');
	assert.deepEqual(ana.timeline.map((e) => e.kind), ['opening', 'order', 'payment']);

	const ben = buildLedgers({ ...base, corrections: [opening('ob', 'ben', -15000)], orders: [o('B1', 'ben', 2, 10000)], payments: [] }).get('ben')!;
	assert.equal(ben.balance, -5000);
	assert.equal(ben.orders.get('B1')!.status, 'paid');

	const voided: LCorrection = { id: 'v', targetTable: 'corrections', targetId: 'op', kind: 'void', amount: null, intoId: null, at: day(5), reason: 'typo' };
	assert.equal(buildLedgers({ ...base, corrections: [opening('op', 'ana', 50000), voided], orders: [], payments: [] }).get('ana'), undefined);
});

test('orderDeltas: replace = − one dish, + another; removal keeps the charged price; no change writes nothing', async () => {
	const { orderDeltas } = await import('./index.ts');
	const lines = [{ menuItemId: 'a', served: 3, unitPrice: 100 }, { menuItemId: 'a', served: -1, unitPrice: 100 }, { menuItemId: 'b', served: 1, unitPrice: 50 }];
	const d = orderDeltas(lines, { a: 0, b: 1, c: 2 }, (id) => (id === 'c' ? 80 : 999));
	assert.deepEqual(d, [{ menuItemId: 'a', qty: -2, unitPrice: 100 }, { menuItemId: 'c', qty: 2, unitPrice: 80 }]);
	assert.throws(() => orderDeltas([], { x: 1 }, () => undefined), /not found/);
});

test('credit: advance bayad is tracked as credit, then as credit used by the later order', () => {
	const L = buildLedgers({
		customers: [{ id: 'c', name: 'Ana', mergedIntoId: null }], corrections: [],
		payments: [
			{ id: 'p1', customerId: 'c', orderId: null, amount: 500, at: '2026-12-01T00:00:00Z', number: 'M-1', method: 'cash' },
			{ id: 'p2', customerId: 'c', orderId: null, amount: 300, at: '2026-12-03T00:00:00Z', number: 'M-2', method: 'cash' },
		],
		orders: [{ id: 'o1', customerId: 'c', at: '2026-12-02T00:00:00Z', number: 'M-9', charge: 700, cancelled: false, delivered: true }],
	}).get('c')!;
	assert.equal(L.balance, -100);
	assert.deepEqual(L.allocs.map((a) => [a.paymentId, a.amount, a.credit]), [['p1', 500, true], ['p2', 200, false]]);
	assert.equal(L.toCredit.get('p1'), 500); // all of it came in before any order
	assert.equal(L.toCredit.get('p2'), 100); // 200 paid utang, 100 left over
});

test('kulangOpen: short unresolved own line is open until resolved or a Field change exists', async () => {
	const { kulangOpen } = await import('./index.ts');
	const short = { id: 'a', origin_device_id: 'M', qty: 3, filled_qty: 2, resolution: null };
	assert.equal(kulangOpen([short], 'M'), true);
	assert.equal(kulangOpen([{ ...short, resolution: 'reduced' }], 'M'), false);
	const change = { id: 'f', origin_device_id: 'F1', qty: -1, filled_qty: -1, resolution: null };
	assert.equal(kulangOpen([short, change], 'M'), false);
	assert.equal(kulangOpen([short, change], 'M', new Set(['f'])), true); // Mom rejected the Field change
	assert.equal(kulangOpen([{ ...short, filled_qty: 3 }], 'M'), false);
});

test('credit method: not money in; points existing credit at the chosen order', () => {
	const pay = (id: string, amount: number, at: string, method = 'cash', orderId: string | null = null): LPayment => ({ id, customerId: 'c', orderId, amount, at, number: id, method });
	const ord = (id: string, charge: number, at: string): LOrder => ({ id, customerId: 'c', at, number: id, charge, cancelled: false, delivered: true });
	const L = buildLedgers({
		customers: [{ id: 'c', name: 'Ana', mergedIntoId: null }], corrections: [],
		payments: [pay('adv', 300, '2026-12-01T00:00:00Z'), pay('use', 200, '2026-12-05T00:00:00Z', 'credit', 'o2')],
		orders: [ord('o1', 200, '2026-12-02T00:00:00Z'), ord('o2', 200, '2026-12-03T00:00:00Z')],
	}).get('c')!;
	assert.equal(L.payments, 300); // the credit "payment" adds no money
	assert.equal(L.balance, 100);
	assert.equal(L.orders.get('o2')!.status, 'paid'); // credit went where Mom pointed it
	assert.equal(L.orders.get('o1')!.paid, 100);
	assert.ok(!L.timeline.some((e) => e.ref === 'use'));
});
