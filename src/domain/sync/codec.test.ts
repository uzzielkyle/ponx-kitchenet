import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes as nodeRandom } from 'node:crypto';

import { AuthError, base45Decode, base45Encode, base64, ChunkReader, FrameReader, frame, newPairKey, open, QrCollector, seal, senderOf, toQrPages, toTextChunks, unbase64 } from './codec.ts';

const randomBytes = (n: number) => new Uint8Array(nodeRandom(n));

test('base45 round-trips (RFC 9285 vectors + random)', () => {
	assert.equal(base45Encode(new TextEncoder().encode('AB')), 'BB8');
	assert.equal(base45Encode(new TextEncoder().encode('Hello!!')), '%69 VD92EX0');
	for (const n of [0, 1, 2, 3, 1000]) {
		const b = randomBytes(n);
		assert.deepEqual(base45Decode(base45Encode(b)), b);
	}
	assert.throws(() => base45Decode('GGW'));
});

test('base64 round-trips', () => {
	for (const n of [0, 1, 2, 3, 4, 500]) { const b = randomBytes(n); assert.deepEqual(unbase64(base64(b)), b); }
});

test('seal/open: signed, optionally encrypted, tamper-evident', () => {
	const key = newPairKey();
	for (const enc of [false, true]) {
		const m = seal('dev-1', '{"hello":1}', key, enc);
		assert.equal(senderOf(m), 'dev-1');
		assert.equal(open(m, key, enc), '{"hello":1}');
		assert.throws(() => open(m, newPairKey(), enc), AuthError);
		const bad = m.slice(); bad[bad.length - 3] ^= 1;
		assert.throws(() => open(bad, key, enc), AuthError);
	}
	assert.ok(!new TextDecoder().decode(seal('d', 'secret-menu', key, true)).includes('secret'));
});

test('QR pages reassemble in any order, with duplicates', () => {
	const b = randomBytes(5000);
	const pages = toQrPages(b, 'ab12');
	assert.ok(pages.length > 1);
	const c = new QrCollector();
	let out: Uint8Array | null = null;
	for (const p of [...pages].reverse().concat(pages[0]!)) out = c.add(p) ?? out;
	assert.deepEqual(out, b);
});

test('TCP frames split across chunks', () => {
	const a = randomBytes(10), b = randomBytes(70_000);
	const wire = new Uint8Array([...frame(a), ...frame(b)]);
	const r = new FrameReader();
	const got = [...r.push(wire.subarray(0, 3)), ...r.push(wire.subarray(3, 50)), ...r.push(wire.subarray(50))];
	assert.deepEqual(got, [a, b]);
});

test('Nearby text chunks reassemble a 500 KB payload', () => {
	const b = randomBytes(500_000);
	const chunks = toTextChunks(b, 'm1');
	assert.ok(chunks.length > 20 && chunks.every((c) => c.length < 32_000));
	const r = new ChunkReader();
	let out: Uint8Array | null = null;
	for (const c of chunks.reverse()) out = r.push(c) ?? out;
	assert.deepEqual(out, b);
});
