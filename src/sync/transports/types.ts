import { Inbox, type Channel } from '../../domain/sync/session.ts';

/** One connection to the other phone. Same shape for Nearby and LAN (instructions §4). */
export interface SyncTransport {
	readonly kind: 'nearby' | 'lan';
	send(bytes: Uint8Array): Promise<void>;
	onReceive(cb: (bytes: Uint8Array) => void): void;
	onClose(cb: (err?: Error) => void): void;
	close(): void;
}

export function toChannel(t: SyncTransport): Channel {
	const inbox = new Inbox();
	t.onReceive((b) => inbox.push(b));
	t.onClose((e) => inbox.fail(e ?? new Error('The other phone disconnected')));
	return { send: (b) => t.send(b), next: (ms) => inbox.next(ms), close: () => t.close() };
}

/** Main side: accepts incoming Field connections until stopped. */
export interface Host { stop(): void }
