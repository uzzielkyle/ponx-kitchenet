import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitAcrossOrders, splitPrefill, splitProblem } from './split.ts';

test('splitPrefill: credit fully pays when it covers; else credit + the rest', () => {
	assert.deepEqual(splitPrefill(200, 500, 'cash'), [{ method: 'credit', amount: 200 }]);
	assert.deepEqual(splitPrefill(200, 150, 'cash'), [{ method: 'credit', amount: 150 }, { method: 'cash', amount: 50 }]);
	assert.deepEqual(splitPrefill(200, 0, 'cash'), [{ method: 'cash', amount: 200 }]);
	assert.deepEqual(splitPrefill(0, 0, 'cash'), [{ method: 'cash', amount: 0 }]);
});

test('splitProblem: amounts, credit limits', () => {
	assert.equal(splitProblem([{ method: 'cash', amount: 0 }], 0, 100), 'Enter the amount paid');
	assert.equal(splitProblem([{ method: 'credit', amount: 300 }], 200, 500), 'Not that much credit is left');
	assert.equal(splitProblem([{ method: 'credit', amount: 150 }], 200, 100), 'Credit can only cover what is due');
	assert.equal(splitProblem([{ method: 'credit', amount: 100 }, { method: 'gcash', amount: 300 }], 200, 200), null); // overpaying in money is fine
});

test('one bayad across picked orders: fills oldest first, credit before cash, extra stays on the last order', () => {
	assert.deepEqual(splitAcrossOrders([{ method: 'cash', amount: 500 }, { method: 'credit', amount: 100 }], [{ id: 'a', due: 300 }, { id: 'b', due: 200 }]), [
		{ orderId: 'a', method: 'credit', amount: 100 }, { orderId: 'a', method: 'cash', amount: 200 }, { orderId: 'b', method: 'cash', amount: 300 },
	]);
	assert.deepEqual(splitAcrossOrders([{ method: 'gcash', amount: 100 }], [{ id: 'a', due: 300 }, { id: 'b', due: 200 }]), [{ orderId: 'a', method: 'gcash', amount: 100 }]);
	assert.deepEqual(splitAcrossOrders([{ method: 'cash', amount: 100 }], []), []);
});
