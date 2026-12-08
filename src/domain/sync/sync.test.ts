import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MemStore } from './memstore.ts';
import { handleAck, handleAnswer, handleOffer, makeOffer, type Msg } from './protocol.ts';

function setup() {
	const main = new MemStore('M', 'main', 'M');
	const f1 = new MemStore('F1', 'field', 'M');
	const f2 = new MemStore('F2', 'field', 'M');
	main.known.add('F1'); main.known.add('F2');
	main.write('categories', { id: 'cat', name: 'Ulam' });
	main.write('dishes', { id: 'd1', name: 'Adobo', category_id: 'cat', photo_path: 'photos/a.jpg' });
	main.write('menus', { id: 'm1', delivery_date: '2026-12-08' });
	main.write('menus', { id: 'old', delivery_date: '2026-11-01' });
	main.write('menu_items', { id: 'mi1', menu_id: 'm1', dish_id: 'd1', price: 12000 });
	main.write('menu_items', { id: 'miOld', menu_id: 'old', dish_id: 'd1', price: 11000 });
	main.write('allocations', { id: 'a1', menu_item_id: 'mi1', field_id: 'F1', qty: 10 });
	main.write('allocations', { id: 'a2', menu_item_id: 'mi1', field_id: 'F2', qty: 5 });
	main.write('customers', { id: 'c1', name: 'Liza' });
	main.write('orders', { id: 'o1', menu_id: 'm1', source: 'online', assigned_field_id: 'F1', customer_id: 'c1', audited_at: null });
	main.write('order_lines', { id: 'l1', order_id: 'o1', menu_item_id: 'mi1', qty: 2 });
	main.write('orders', { id: 'o2', menu_id: 'm1', source: 'online', assigned_field_id: 'F2', customer_id: 'c1' });
	main.minDate = '2026-12-07';
	main.balanceMap = { c1: 24000 };
	return { main, f1, f2 };
}

/** One live session: offer → answer → ack. Returns what each side applied. */
function sync(main: MemStore, field: MemStore) {
	const offer = makeOffer(field);
	const r1 = handleOffer(main, main, field.selfId, offer);
	if (r1.answer.type === 'reject') throw new Error(r1.answer.reason);
	const r2 = handleAnswer(field, r1.answer);
	handleAck(main, field.selfId, r2.ack);
	return { mainApplied: r1.applied, fieldApplied: r2.applied, rejected: [...r1.rejected, ...r2.rejected], offer, answer: r1.answer };
}

function fieldSells(f: MemStore) {
	f.write('customers', { id: 'c-new', name: 'Ben' });
	f.write('orders', { id: 'w1', menu_id: 'm1', source: 'walkin', customer_id: 'c-new', number: 'F1-000001' });
	f.write('order_lines', { id: 'wl1', order_id: 'w1', menu_item_id: 'mi1', qty: 1, filled_qty: 1 });
	f.write('payments', { id: 'p1', customer_id: 'c-new', order_id: 'w1', amount: 12000, method: 'cash' });
	f.write('delivery_events', { id: 'e1', order_id: 'o1', field_id: 'F1', kind: 'delivered' });
}

test('full loop: Field gets its slice, Main gets Field rows; re-sync is a no-op', () => {
	const { main, f1 } = setup();
	const first = sync(main, f1);
	assert.equal(first.rejected.length, 0);
	assert.equal(f1.get('dishes', 'd1')?.photo_path, null, 'photos never travel');
	assert.ok(f1.get('allocations', 'a1') && !f1.get('allocations', 'a2'), 'only its own allocation');
	assert.ok(f1.get('orders', 'o1') && f1.get('order_lines', 'l1') && f1.get('orders', 'o2'), 'every current order, no per-phone assignment');
	assert.ok(!f1.get('menus', 'old') && !f1.get('menu_items', 'miOld'), 'old menus stay home');
	assert.ok(!('audited_at' in f1.get('orders', 'o1')!), 'Main-local columns never travel');

	fieldSells(f1);
	const second = sync(main, f1);
	assert.equal(second.mainApplied, 5);
	assert.equal(main.get('payments', 'p1')?.amount, 12000);
	assert.equal(main.get('delivery_events', 'e1')?.order_id, 'o1');

	const again = sync(main, f1);
	assert.equal(again.mainApplied + again.fieldApplied, 0, 're-sync is a no-op');
	assert.equal((again.offer as Extract<Msg, { type: 'offer' }>).batch.rows.length, 0);
	assert.deepEqual(main.cursor('F1'), { last_seq_received: f1.seq, last_seq_acked: main.seq }); // acked = how far the peer has my rows
	assert.deepEqual(f1.cursor('M'), { last_seq_received: main.seq, last_seq_acked: f1.seq });
	assert.equal(f1.cursor('M').last_seq_received, main.seq);
});

test('double delivery: the same offer applied twice changes nothing the second time', () => {
	const { main, f1 } = setup();
	sync(main, f1);
	fieldSells(f1);
	const offer = makeOffer(f1);
	const a = handleOffer(main, main, 'F1', offer);
	const snapshot = JSON.stringify([...main.tables].map(([t, m]) => [t, [...m]]));
	const b = handleOffer(main, main, 'F1', offer);
	assert.equal(a.applied, 5);
	assert.equal(b.applied, 0);
	assert.equal(JSON.stringify([...main.tables].map(([t, m]) => [t, [...m]])), snapshot);
	// The answer arriving twice at the Field is just as harmless.
	assert.equal(handleAnswer(f1, a.answer).applied >= 0, true);
	assert.equal(handleAnswer(f1, a.answer).applied, 0);
});

test('out-of-order batches: newer seq wins and the cursor never jumps a gap', () => {
	const { main, f1 } = setup();
	sync(main, f1);
	f1.write('customers', { id: 'cx', name: 'Old name' });            // seq 1
	const early = makeOffer(f1);
	f1.write('customers', { id: 'cx', name: 'New name' });            // seq 2
	f1.write('payments', { id: 'px', customer_id: 'cx', amount: 500 }); // seq 3
	const late = makeOffer(f1) as Extract<Msg, { type: 'offer' }>;
	const lateOnly: Msg = { ...late, batch: { ...late.batch, seq_from: 2, rows: late.batch.rows.filter((w) => w.r.seq >= 2) } };

	handleOffer(main, main, 'F1', lateOnly);
	assert.equal(main.get('customers', 'cx')?.name, 'New name');
	assert.equal(main.cursor('F1').last_seq_received, 0, 'gap at seq 1: cursor stays');
	handleOffer(main, main, 'F1', early);
	assert.equal(main.get('customers', 'cx')?.name, 'New name', 'stale seq 1 does not overwrite seq 2');
	assert.equal(main.cursor('F1').last_seq_received, 1);
	sync(main, f1);
	assert.equal(main.cursor('F1').last_seq_received, 3, 'next sync closes the gap');
});

test('interrupted transfers: a lost answer or lost ack resolves on the next sync', () => {
	const { main, f1 } = setup();
	sync(main, f1);
	fieldSells(f1);
	// 1) Offer reaches Main, the answer never reaches the Field.
	handleOffer(main, main, 'F1', makeOffer(f1));
	assert.equal(f1.cursor('M').last_seq_acked, 0);
	// 2) Field retries: it resends everything not acked; Main ignores duplicates and answers.
	const retry = sync(main, f1);
	assert.equal(retry.mainApplied, 0);
	assert.equal(f1.cursor('M').last_seq_acked, f1.seq);
	// 3) Main changes something; answer applied at Field but its ack is lost.
	main.write('menu_items', { id: 'mi1', menu_id: 'm1', dish_id: 'd1', price: 13000 });
	const r = handleOffer(main, main, 'F1', makeOffer(f1));
	handleAnswer(f1, r.answer);
	assert.equal(f1.get('menu_items', 'mi1')?.price, 13000);
	const next = sync(main, f1);
	assert.equal(next.fieldApplied, 0, 'Field’s hello already says it has it');
});

test('a throw mid-apply rolls back the whole batch', () => {
	const { main, f1 } = setup();
	sync(main, f1);
	fieldSells(f1);
	const offer = makeOffer(f1);
	const put = main.put.bind(main);
	let n = 0;
	main.put = (t, r) => { if (++n === 3) throw new Error('disk full'); put(t, r); };
	assert.throws(() => handleOffer(main, main, 'F1', offer));
	main.put = put;
	assert.equal(main.get('customers', 'c-new'), undefined);
	assert.equal(main.cursor('F1').last_seq_received, 0);
	assert.equal(sync(main, f1).mainApplied, 5);
});

test('revoked or unknown devices are rejected before anything is applied', () => {
	const { main, f1 } = setup();
	fieldSells(f1);
	main.revoked.add('F1');
	const r = handleOffer(main, main, 'F1', makeOffer(f1));
	assert.equal(r.answer.type, 'reject');
	assert.equal(main.get('payments', 'p1'), undefined);
	const stranger = new MemStore('X', 'field', 'M');
	assert.equal(handleOffer(main, main, 'X', makeOffer(stranger)).answer.type, 'reject');
	const otherMain = new MemStore('F9', 'field', 'OTHER');
	main.known.add('F9');
	assert.equal(handleOffer(main, main, 'F9', makeOffer(otherMain)).answer.type, 'reject');
	assert.throws(() => handleAnswer(f1, { type: 'reject', reason: 'This Field phone was removed. Pair it again.' }), /removed/);
});

test('ownership violations are dropped and reported, the rest applies', () => {
	const { main, f1, f2 } = setup();
	sync(main, f1);
	f1.write('orders', { id: 'fake-online', menu_id: 'm1', source: 'online' });           // only walk-ins
	f1.write('order_lines', { id: 'steal', order_id: 'fake-online', menu_item_id: 'mi1', qty: 9 }); // line on a refused order
	f1.write('delivery_events', { id: 'ev', order_id: 'o2', field_id: 'F2' });            // mark for another phone
	f1.write('payments', { id: 'ok', customer_id: 'c1', amount: 100 });                     // allowed
	const offer = makeOffer(f1) as Extract<Msg, { type: 'offer' }>;
	assert.ok(!offer.batch.rows.some((w) => w.t === 'menu_items'), 'a Field never offers Main tables');
	offer.batch.rows.push({ t: 'menu_items', r: { id: 'evil', origin_device_id: 'F1', seq: 50, menu_id: 'm1', price: 1 } }); // Main-owned table
	offer.batch.rows.push({ t: 'payments', r: { id: 'forged', origin_device_id: 'F2', seq: 99, amount: 1 } }); // claims another origin
	offer.batch.rows.push({ t: 'orders', r: { ...main.get('orders', 'o1')!, origin_device_id: 'F1', seq: 999, source: 'walkin' } }); // takeover attempt
	const r = handleOffer(main, main, 'F1', offer);
	assert.equal(r.applied, 1);
	assert.deepEqual(r.rejected.map((x) => x.id).sort(), ['ev', 'evil', 'fake-online', 'forged', 'o1', 'steal']);
	assert.equal(main.get('menu_items', 'evil'), undefined);
	assert.equal(main.get('orders', 'o1')?.source, 'online');
	// And the Field refuses rows that are not Main's.
	const bad: Msg = { ...(r.answer as Extract<Msg, { type: 'answer' }>) };
	(bad as Extract<Msg, { type: 'answer' }>).batch = { ...(bad as Extract<Msg, { type: 'answer' }>).batch, rows: [{ t: 'payments', r: { id: 'p', origin_device_id: 'M', seq: 1 } }, { t: 'menus', r: { id: 'mx', origin_device_id: 'F2', seq: 1 } }] };
	const fr = handleAnswer(f2, bad);
	assert.equal(fr.applied, 0);
	assert.equal(fr.rejected.length, 2);
});

test('every Field phone gets every order; a cancelled order leaves all of them', () => {
	const { main, f1, f2 } = setup();
	sync(main, f1); sync(main, f2);
	assert.ok(f1.get('orders', 'o1') && f2.get('orders', 'o1') && f2.get('order_lines', 'l1'));
	main.write('orders', { id: 'o1', status: 'cancelled' });
	sync(main, f1); sync(main, f2);
	assert.equal(f1.get('orders', 'o1'), undefined);
	assert.equal(f2.get('order_lines', 'l1'), undefined);
	assert.ok(f1.get('orders', 'o2'), 'other orders stay');
});

test('10 sequential syncs with changes on both sides stay consistent', () => {
	const { main, f1 } = setup();
	for (let i = 0; i < 10; i++) {
		f1.write('payments', { id: `p${i}`, customer_id: 'c1', amount: 100 * (i + 1) });
		main.write('menu_items', { id: 'mi1', menu_id: 'm1', dish_id: 'd1', price: 12000 + i });
		const s = sync(main, f1);
		assert.equal(s.rejected.length, 0);
	}
	assert.equal(main.all('payments').length, 10);
	assert.equal(f1.get('menu_items', 'mi1')?.price, 12009);
	assert.equal(sync(main, f1).mainApplied + sync(main, f1).fieldApplied, 0);
});

test("payment methods: Main's list reaches every Field phone; a Field phone cannot send its own", () => {
	const { main, f1 } = setup();
	main.write('pay_methods', { id: 'pm1', code: 'cash', label: 'Cash', sort_order: 0 });
	f1.write('pay_methods', { id: 'pmF', code: 'x', label: 'Mine', sort_order: 0 });
	const r = sync(main, f1);
	assert.equal(f1.get('pay_methods', 'pm1')?.label, 'Cash');
	assert.ok(!main.get('pay_methods', 'pmF'), 'Field rows of this table are never offered or applied');
	assert.equal(r.rejected.length, 0);
});

test('a Field phone may change a Main pre-order with its own +/− lines, not a walk-in of another phone', () => {
	const { main, f1, f2 } = setup();
	sync(main, f1); sync(main, f2);
	f2.write('orders', { id: 'w2', menu_id: 'm1', source: 'walkin', customer_id: 'c1', number: 'F2-000001' });
	sync(main, f2);
	f1.write('order_lines', { id: 'chg', order_id: 'o1', menu_item_id: 'mi1', qty: -1, unit_price: 12000, filled_qty: -1 });
	f1.write('order_lines', { id: 'bad', order_id: 'w2', menu_item_id: 'mi1', qty: 1, unit_price: 12000, filled_qty: 1 });
	const r = sync(main, f1);
	assert.equal(main.get('order_lines', 'chg')?.qty, -1);
	assert.ok(!main.get('order_lines', 'bad'));
	assert.deepEqual(r.rejected.map((x) => x.id), ['bad']);
});

test('a Field phone cannot undo (delete) a row Main already accepted in Audit; unaccepted ones it can', () => {
	const { main, f1 } = setup();
	fieldSells(f1);
	f1.write('orders', { id: 'w2', menu_id: 'm1', source: 'walkin', customer_id: 'c-new', number: 'F1-000002' });
	sync(main, f1);
	main.get('orders', 'w1')!.audited_at = '2026-12-08T10:00:00Z'; // accepted in Audit (Main-local)
	f1.write('orders', { ...f1.get('orders', 'w1')!, deleted_at: '2026-12-08T11:00:00Z' });
	f1.write('orders', { ...f1.get('orders', 'w2')!, deleted_at: '2026-12-08T11:00:00Z' });
	const r = sync(main, f1);
	assert.deepEqual(r.rejected.map((x) => x.id), ['w1']);
	assert.equal(main.get('orders', 'w1')?.deleted_at ?? null, null);
	assert.ok(main.get('orders', 'w2')?.deleted_at);
});
