import { test } from 'node:test';
import assert from 'node:assert/strict';
import net from 'node:net';
import { FrameReader, frame, newPairKey, toQrPages, QrCollector, QR_MAX_PAGES } from './codec.ts';
import { Inbox, runFieldSession, serveMainSession, offerBytes, answerOffer, acceptAnswer, type Channel } from './session.ts';
import { MemStore } from './memstore.ts';

/** Wraps a node socket the same way src/sync/transports/lan.ts wraps react-native-tcp-socket. */
function channel(sock: net.Socket): Channel {
	const inbox = new Inbox();
	const reader = new FrameReader();
	sock.on('data', (d) => { for (const f of reader.push(new Uint8Array(d))) inbox.push(f); });
	sock.on('error', (e) => inbox.fail(e));
	sock.on('close', () => inbox.fail(new Error('Connection closed')));
	return {
		send: (b) => new Promise((res, rej) => sock.write(frame(b), (e) => (e ? rej(e) : res()))),
		next: (ms) => inbox.next(ms),
		close: () => sock.destroy(),
	};
}

function pair() {
	const key = newPairKey();
	const main = new MemStore('M', 'main', 'M');
	const field = new MemStore('F1', 'field', 'M');
	main.known.add('F1');
	main.write('menus', { id: 'm1', delivery_date: '2099-01-01' });
	main.write('menu_items', { id: 'mi1', menu_id: 'm1', price: 12000, notes: 'x'.repeat(500_000) }); // ~500 KB payload
	main.write('allocations', { id: 'a1', menu_item_id: 'mi1', field_id: 'F1', qty: 10 });
	field.write('payments', { id: 'p1', customer_id: 'c1', amount: 500 });
	return { key, main, field };
}

test('two instances sync over a real encrypted TCP connection (LAN transport)', async () => {
	const { key, main, field } = pair();
	const server = net.createServer();
	const served = new Promise<Awaited<ReturnType<typeof serveMainSession>>>((resolve, reject) => {
		server.on('connection', (s) => { serveMainSession(channel(s), main, main, (id) => (id === 'F1' ? key : null), true).then(resolve, reject).finally(() => s.end()); });
	});
	await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
	const { port } = server.address() as net.AddressInfo;

	for (let i = 0; i < 3; i++) {
		const sock = net.connect(port, '127.0.0.1');
		await new Promise((r) => sock.once('connect', r));
		const res = await runFieldSession(channel(sock), field, key, true);
		sock.destroy();
		if (i === 0) {
			assert.equal(res.sent, 1);
			assert.equal((await served).applied, 1);
			assert.equal(String(field.get('menu_items', 'mi1')?.notes).length, 500_000);
		} else assert.equal(res.applied + res.sent, 0, 're-sync over LAN is a no-op');
	}
	assert.equal(main.get('payments', 'p1')?.amount, 500);
	server.close();
});

test('a stranger with the wrong key cannot sync over LAN', async () => {
	const { main, field } = pair();
	const server = net.createServer();
	const served = new Promise<unknown>((resolve) => {
		server.on('connection', (s) => { serveMainSession(channel(s), main, main, () => newPairKey(), true).then(resolve, resolve).finally(() => s.destroy()); });
	});
	await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
	const sock = net.connect((server.address() as net.AddressInfo).port, '127.0.0.1');
	await new Promise((r) => sock.once('connect', r));
	await assert.rejects(runFieldSession(channel(sock), field, newPairKey(), true));
	assert.match(String(await served), /AuthError|signature|read/i);
	assert.equal(main.get('payments', 'p1'), undefined);
	server.close();
});

test('QR sync: offer pages → Main → answer pages → Field', () => {
	const key = newPairKey();
	const main = new MemStore('M', 'main', 'M');
	const field = new MemStore('F1', 'field', 'M');
	main.known.add('F1');
	main.write('menus', { id: 'm1', delivery_date: '2099-01-01' });
	field.write('payments', { id: 'p1', customer_id: 'c1', amount: 500 });
	const scan = (pages: string[]) => { const c = new QrCollector(); let b: Uint8Array | null = null; for (const p of pages) b = c.add(p) ?? b; return b!; };
	const offerPages = toQrPages(offerBytes(field, key), 'a1');
	const { reply } = answerOffer(scan(offerPages), main, main, () => key);
	const answerPages = toQrPages(reply, 'b2');
	assert.ok(offerPages.length <= QR_MAX_PAGES && answerPages.length <= QR_MAX_PAGES);
	acceptAnswer(scan(answerPages), field, key);
	assert.equal(main.get('payments', 'p1')?.amount, 500);
	assert.ok(field.get('menus', 'm1'));
	assert.equal(field.cursor('M').last_seq_acked, 1);
});

test('QR pages survive trimmed whitespace even when the data ends in a space', () => {
	// Find bytes whose base45 ends in a space ("…NM " in the field report), then trim every page like a paste box does.
	let bytes = new Uint8Array(0);
	// A page cut mid-stream can end in a space (page 1 of 2 in the report); try payloads until one does.
	for (let seed = 0; seed < 5000; seed++) {
		const b = Uint8Array.from({ length: 1200 }, (_, i) => (i * 31 + seed * 17 + ((i * seed) >> 3)) & 255);
		if (toQrPages(b, 'ab')[0]!.endsWith(' :')) { bytes = b; break; }
	}
	assert.ok(bytes.length, 'found a payload ending in a space');
	const c = new QrCollector();
	let out: Uint8Array | null = null;
	for (const p of toQrPages(bytes, 'ab')) out = c.add(`  ${p.trim()}  `);
	assert.deepEqual(out, bytes);
});
