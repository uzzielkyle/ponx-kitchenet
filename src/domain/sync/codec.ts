import { deflateSync, inflateSync, strFromU8, strToU8 } from 'fflate';
import { hmac } from '@noble/hashes/hmac.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes, randomBytes } from '@noble/hashes/utils.js';
import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';

export const newPairKey = () => bytesToHex(randomBytes(32));
export const newToken = () => bytesToHex(randomBytes(8));

export function mac(pairKey: string, text: string): string {
	return bytesToHex(hmac(sha256, hexToBytes(pairKey), strToU8(text)));
}

/** Constant-time compare of two hex MACs. */
export function macEqual(a: string, b: string): boolean {
	if (a.length !== b.length) return false;
	let d = 0;
	for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
	return d === 0;
}

const encKey = (pairKey: string) => sha256(strToU8(`kitchenet-lan:${pairKey}`));

/**
 * Wire format: utf8(sender id) 0x00 payload.
 * payload = deflate(JSON {body, mac}) — or, for LAN, nonce(24) ‖ XChaCha20-Poly1305(deflate(...)).
 * The sender id stays readable so the receiver can pick the pair key before verifying.
 */
export function seal(from: string, body: string, pairKey: string, encrypt: boolean): Uint8Array {
	let payload: Uint8Array = deflateSync(strToU8(JSON.stringify({ body, mac: mac(pairKey, body) })));
	if (encrypt) {
		const nonce = randomBytes(24);
		const ct = xchacha20poly1305(encKey(pairKey), nonce).encrypt(payload);
		payload = concat(nonce, ct);
	}
	return concat(strToU8(from), new Uint8Array([0]), payload);
}

export class AuthError extends Error {}

export function senderOf(bytes: Uint8Array): string {
	const i = bytes.indexOf(0);
	if (i <= 0) throw new AuthError('Malformed message');
	return strFromU8(bytes.subarray(0, i));
}

/** Verifies and returns the body. Throws AuthError on a wrong key, tampering or bad format. */
export function open(bytes: Uint8Array, pairKey: string, encrypted: boolean): string {
	let payload = bytes.subarray(bytes.indexOf(0) + 1);
	try {
		if (encrypted) payload = xchacha20poly1305(encKey(pairKey), payload.subarray(0, 24)).decrypt(payload.subarray(24));
		const env = JSON.parse(strFromU8(inflateSync(payload))) as { body?: unknown; mac?: unknown };
		if (typeof env.body !== 'string' || typeof env.mac !== 'string' || !macEqual(env.mac, mac(pairKey, env.body))) throw new AuthError('Bad signature');
		return env.body;
	} catch (e) {
		throw e instanceof AuthError ? e : new AuthError('Could not read message');
	}
}

export function concat(...parts: Uint8Array[]): Uint8Array {
	const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0));
	let o = 0;
	for (const p of parts) { out.set(p, o); o += p.length; }
	return out;
}

// ---- base45 (RFC 9285): QR alphanumeric mode packs it densely ----
const B45 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';

export function base45Encode(b: Uint8Array): string {
	let s = '';
	for (let i = 0; i < b.length; i += 2) {
		if (i + 1 < b.length) {
			let n = b[i]! * 256 + b[i + 1]!;
			const c = n % 45; n = (n - c) / 45;
			const d = n % 45; const e = (n - d) / 45;
			s += B45[c]! + B45[d]! + B45[e]!;
		} else {
			const n = b[i]!;
			s += B45[n % 45]! + B45[Math.floor(n / 45)]!;
		}
	}
	return s;
}

export function base45Decode(s: string): Uint8Array {
	const v = [...s].map((ch) => { const i = B45.indexOf(ch); if (i < 0) throw new Error('Bad base45'); return i; });
	const out: number[] = [];
	for (let i = 0; i < v.length; i += 3) {
		if (i + 2 < v.length) {
			const n = v[i]! + v[i + 1]! * 45 + v[i + 2]! * 2025;
			if (n > 65535) throw new Error('Bad base45');
			out.push(n >> 8, n & 255);
		} else if (i + 1 < v.length) {
			const n = v[i]! + v[i + 1]! * 45;
			if (n > 255) throw new Error('Bad base45');
			out.push(n);
		} else throw new Error('Bad base45');
	}
	return new Uint8Array(out);
}

// ---- QR pages: "KN1/4:<id>:<base45>:" ----
// The closing ":" protects data that ends in a space (base45 has spaces): pasting or chat apps trim it otherwise.
export const QR_PAGE_CHARS = 1400;
export const QR_MAX_PAGES = 8;

export function toQrPages(bytes: Uint8Array, id: string): string[] {
	const s = base45Encode(bytes);
	const n = Math.max(1, Math.ceil(s.length / QR_PAGE_CHARS));
	return Array.from({ length: n }, (_, i) => `KN${i + 1}/${n}:${id}:${s.slice(i * QR_PAGE_CHARS, (i + 1) * QR_PAGE_CHARS)}:`);
}

export function parseQrPage(text: string): { k: number; n: number; id: string; data: string } | null {
	const m = /^KN(\d+)\/(\d+):([0-9a-f]+):(.*):$/s.exec(text.trim());
	return m ? { k: Number(m[1]), n: Number(m[2]), id: m[3]!, data: m[4]! } : null;
}

/** Collects scanned pages (any order, duplicates ok). Returns bytes once all are in. */
export class QrCollector {
	private pages = new Map<number, string>();
	private id = '';
	n = 0;
	add(text: string): Uint8Array | null {
		const p = parseQrPage(text);
		if (!p) throw new Error('Not a KitcheNet sync code');
		if (p.id !== this.id) { this.pages.clear(); this.id = p.id; }
		this.n = p.n;
		this.pages.set(p.k, p.data);
		if (this.pages.size < p.n) return null;
		return base45Decode(Array.from({ length: p.n }, (_, i) => this.pages.get(i + 1) ?? '').join(''));
	}
	get have(): number { return this.pages.size; }
}

// ---- length-prefixed frames for TCP ----
export const MAX_FRAME = 8 * 1024 * 1024;

export function frame(bytes: Uint8Array): Uint8Array {
	const h = new Uint8Array(4);
	new DataView(h.buffer).setUint32(0, bytes.length);
	return concat(h, bytes);
}

export class FrameReader {
	private buf: Uint8Array = new Uint8Array(0);
	push(chunk: Uint8Array): Uint8Array[] {
		this.buf = concat(this.buf, chunk);
		const out: Uint8Array[] = [];
		while (this.buf.length >= 4) {
			const len = new DataView(this.buf.buffer, this.buf.byteOffset).getUint32(0);
			if (len > MAX_FRAME) throw new Error('Frame too large');
			if (this.buf.length < 4 + len) break;
			out.push(this.buf.slice(4, 4 + len));
			this.buf = this.buf.slice(4 + len);
		}
		return out;
	}
}

// ---- text chunks for Nearby (sendText only; byte payloads cap near 32 KB) ----
export const NEARBY_CHUNK = 24_000;

export function toTextChunks(bytes: Uint8Array, id: string): string[] {
	const s = base64(bytes);
	const n = Math.max(1, Math.ceil(s.length / NEARBY_CHUNK));
	return Array.from({ length: n }, (_, i) => `${id}|${i}|${n}|${s.slice(i * NEARBY_CHUNK, (i + 1) * NEARBY_CHUNK)}`);
}

export class ChunkReader {
	private parts = new Map<string, string[]>();
	push(text: string): Uint8Array | null {
		const [id, i, n, data] = text.split('|');
		if (!id || i === undefined || !n || data === undefined) throw new Error('Bad chunk');
		const arr = this.parts.get(id) ?? new Array<string>(Number(n));
		arr[Number(i)] = data;
		this.parts.set(id, arr);
		if (arr.filter((x) => x !== undefined).length < Number(n)) return null;
		this.parts.delete(id);
		return unbase64(arr.join(''));
	}
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export function base64(b: Uint8Array): string {
	let s = '';
	for (let i = 0; i < b.length; i += 3) {
		const n = (b[i]! << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
		s += B64[(n >> 18) & 63]! + B64[(n >> 12) & 63]! + (i + 1 < b.length ? B64[(n >> 6) & 63]! : '=') + (i + 2 < b.length ? B64[n & 63]! : '=');
	}
	return s;
}
export function unbase64(s: string): Uint8Array {
	const clean = s.replace(/=+$/, '');
	const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
	let o = 0;
	for (let i = 0; i < clean.length; i += 4) {
		const n = [0, 1, 2, 3].reduce((acc, k) => (acc << 6) | (i + k < clean.length ? B64.indexOf(clean[i + k]!) : 0), 0);
		if (o < out.length) out[o++] = (n >> 16) & 255;
		if (o < out.length) out[o++] = (n >> 8) & 255;
		if (o < out.length) out[o++] = n & 255;
	}
	return out;
}
