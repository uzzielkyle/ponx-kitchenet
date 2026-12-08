import { AuthError, open, seal, senderOf } from './codec.ts';
import { handleAck, handleAnswer, handleOffer, makeOffer, type Msg, type Rejected, type SliceSource, type SyncStore } from './protocol.ts';

/** A bidirectional byte-message pipe (TCP frames, Nearby text chunks, or a test loopback). */
export interface Channel {
	send(bytes: Uint8Array): Promise<void>;
	next(timeoutMs: number): Promise<Uint8Array>;
	close(): void;
}

/** Queue-backed `next()` for transports that deliver messages by callback. */
export class Inbox {
	private q: Uint8Array[] = [];
	private waiters: ((b: Uint8Array) => void)[] = [];
	private failed: Error | null = null;
	push(b: Uint8Array) { const w = this.waiters.shift(); if (w) w(b); else this.q.push(b); }
	fail(e: Error) { this.failed = e; for (const w of this.waiters.splice(0)) w(new Uint8Array(0)); }
	next(timeoutMs: number): Promise<Uint8Array> {
		if (this.q.length) return Promise.resolve(this.q.shift()!);
		if (this.failed) return Promise.reject(this.failed);
		return new Promise((resolve, reject) => {
			const t = setTimeout(() => reject(new Error('Timed out waiting for the other phone')), timeoutMs);
			this.waiters.push((b) => { clearTimeout(t); if (this.failed) reject(this.failed); else resolve(b); });
		});
	}
}

export interface SessionResult { sent: number; applied: number; rejected: Rejected[]; balances?: Record<string, number>; mainAck?: number; audited?: string[] }

const TIMEOUT = 30_000;

/** Field side of one live session. */
export async function runFieldSession(ch: Channel, store: SyncStore, pairKey: string, encrypt: boolean): Promise<SessionResult> {
	const offer = makeOffer(store);
	await ch.send(seal(store.selfId, JSON.stringify(offer), pairKey, encrypt));
	const reply = await ch.next(TIMEOUT);
	if (senderOf(reply) !== store.mainId) throw new AuthError('Reply is not from our Main phone');
	const res = handleAnswer(store, JSON.parse(open(reply, pairKey, encrypt)) as Msg);
	await ch.send(seal(store.selfId, JSON.stringify(res.ack), pairKey, encrypt));
	return { sent: offer.type === 'offer' ? offer.batch.rows.length : 0, applied: res.applied, rejected: res.rejected, balances: res.balances, mainAck: res.mainAck, audited: res.audited };
}

/**
 * Main side of one live session. `keyFor` returns the pair key of a known Field phone (even if revoked,
 * so the rejection can be signed and shown on the Field phone), or null for strangers.
 */
export async function serveMainSession(ch: Channel, store: SyncStore, src: SliceSource, keyFor: (id: string) => string | null, encrypt: boolean): Promise<SessionResult & { fieldId: string }> {
	const first = await ch.next(TIMEOUT);
	const fieldId = senderOf(first);
	const key = keyFor(fieldId);
	if (!key) throw new AuthError('Unknown phone tried to sync');
	const offer = JSON.parse(open(first, key, encrypt)) as Msg;
	const r = handleOffer(store, src, fieldId, offer);
	await ch.send(seal(store.selfId, JSON.stringify(r.answer), key, encrypt));
	if (r.answer.type === 'reject') throw new Error(r.answer.reason);
	try {
		const ack = await ch.next(TIMEOUT);
		handleAck(store, fieldId, JSON.parse(open(ack, key, encrypt)) as Msg);
	} catch {
		// A lost ack is harmless: the next hello carries the same information.
	}
	return { fieldId, sent: r.answer.type === 'answer' ? r.answer.batch.rows.length : 0, applied: r.applied, rejected: r.rejected };
}

/** QR (no live channel): Main turns a scanned offer into answer bytes in one step. */
export function answerOffer(bytes: Uint8Array, store: SyncStore, src: SliceSource, keyFor: (id: string) => string | null): { reply: Uint8Array; fieldId: string; applied: number; rejected: Rejected[] } {
	const fieldId = senderOf(bytes);
	const key = keyFor(fieldId);
	if (!key) throw new AuthError('This code is from a phone that is not paired');
	const r = handleOffer(store, src, fieldId, JSON.parse(open(bytes, key, false)) as Msg);
	return { reply: seal(store.selfId, JSON.stringify(r.answer), key, false), fieldId, applied: r.applied, rejected: r.rejected };
}

export function offerBytes(store: SyncStore, pairKey: string): Uint8Array {
	return seal(store.selfId, JSON.stringify(makeOffer(store)), pairKey, false);
}

export function acceptAnswer(bytes: Uint8Array, store: SyncStore, pairKey: string) {
	if (senderOf(bytes) !== store.mainId) throw new AuthError('This code is not from our Main phone');
	return handleAnswer(store, JSON.parse(open(bytes, pairKey, false)) as Msg);
}
