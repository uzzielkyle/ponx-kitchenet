import { eq } from 'drizzle-orm';
import { db } from '../db/client';
import { devices } from '../db/schema';
import { getSetting, setSetting } from '../db/repos/settings';
import { newToken } from '../domain/sync/codec.ts';
import { runFieldSession, serveMainSession, type SessionResult } from '../domain/sync/session.ts';
import { pairKeyFor, sqliteStore } from './sqliteStore';
import { toChannel, type Host, type SyncTransport } from './transports/types';
import { connectLan, hostLan } from './transports/lan';
import { connectNearby, hostNearby, nearbyReady } from './transports/nearby';

export interface BalanceSnapshot { at: string; mainAck: number; balances: Record<string, number>; audited?: string[] }

export function balanceSnapshot(): BalanceSnapshot {
	try { return JSON.parse(getSetting('balance_snapshot') ?? '') as BalanceSnapshot; } catch { return { at: '', mainAck: 0, balances: {} }; }
}

function recordFieldResult(r: SessionResult, via: string) {
	if (r.balances) setSetting('balance_snapshot', JSON.stringify({ at: new Date().toISOString(), mainAck: r.mainAck ?? 0, balances: r.balances, audited: r.audited ?? [] } satisfies BalanceSnapshot));
	setSetting('last_sync_at', new Date().toISOString());
	setSetting('last_sync_via', via);
}

async function fieldSession(t: SyncTransport, encrypt: boolean): Promise<SessionResult> {
	const key = getSetting('pair_key');
	if (!key) throw new Error('This phone is not paired');
	const ch = toChannel(t);
	try { return await runFieldSession(ch, sqliteStore(), key, encrypt); } finally { ch.close(); }
}

/** `ips`: every address of the Main phone (hotspot first); `ip` alone in codes from older versions. */
export interface LanInfo { ip: string; ips?: string[]; port: number; token: string }

/** Field: Nearby first, then the last LAN address. Throws with a reason so the UI can offer QR. */
export async function fieldSyncAuto(log: (s: string) => void): Promise<SessionResult & { via: string }> {
	const mainId = getSetting('main_id') ?? '';
	const why: string[] = [];
	const notReady = await nearbyReady();
	if (!notReady) {
		try {
			log('Looking for the Main phone nearby…');
			const t = await connectNearby(mainId, getSetting('device_label') ?? 'Field');
			log('Connected. Syncing…');
			const r = await fieldSession(t, false);
			recordFieldResult(r, 'Nearby');
			return { ...r, via: 'Nearby' };
		} catch (e) { why.push(`Nearby: ${(e as Error).message}`); }
	} else why.push(notReady);
	const last = getSetting('lan_last');
	if (last) {
		try {
			const info = JSON.parse(last) as LanInfo;
			log(`Trying LAN ${info.ip}…`);
			const r = await fieldSyncLan(info);
			return { ...r, via: 'LAN' };
		} catch (e) { why.push(`LAN: ${(e as Error).message}`); }
	}
	throw new Error(why.join('\n'));
}

/** Tries each of Main's addresses until one connects; remembers the one that worked first. */
export async function fieldSyncLan(info: LanInfo): Promise<SessionResult> {
	const tries = [...new Set([info.ip, ...(info.ips ?? [])])];
	let t: SyncTransport | null = null;
	let ip = info.ip;
	const errors: string[] = [];
	for (const a of tries) {
		try { t = await connectLan(a, info.port, info.token); ip = a; break; } catch (e) { errors.push(`${a}: ${(e as Error).message}`); }
	}
	if (!t) throw new Error(`Could not reach the Main phone (${errors.join('; ')})`);
	const r = await fieldSession(t, true);
	setSetting('lan_last', JSON.stringify({ ...info, ip, ips: [ip, ...tries.filter((a) => a !== ip)] }));
	recordFieldResult(r, 'LAN');
	return r;
}

export function recordQrSync(r: { balances: Record<string, number>; mainAck: number; audited?: string[] }) {
	recordFieldResult({ sent: 0, applied: 0, rejected: [], balances: r.balances, mainAck: r.mainAck, audited: r.audited }, 'QR');
}

// ---------- Main ----------

export function lanToken(): string {
	let t = getSetting('lan_token');
	if (!t) { t = newToken(); setSetting('lan_token', t); }
	return t;
}

export interface MainEvent { at: string; text: string; ok: boolean }

/** Main: host Nearby and LAN together while the Sync screen is open. One session at a time per connection. */
export async function startMainHosting(onEvent: (e: MainEvent) => void): Promise<{ stop: () => void; lan: LanInfo | null; nearby: boolean; problems: string[] }> {
	const mainId = getSetting('device_id') ?? '';
	const hosts: Host[] = [];
	const problems: string[] = [];
	const serve = (t: SyncTransport) => {
		const ch = toChannel(t);
		serveMainSession(ch, sqliteStore(), sqliteStore(), pairKeyFor, t.kind === 'lan')
			.then((r) => onEvent({ at: new Date().toISOString(), ok: true, text: `${labelOf(r.fieldId)} synced over ${t.kind === 'lan' ? 'LAN' : 'Nearby'}: received ${r.applied}, sent ${r.sent}${r.rejected.length ? `, refused ${r.rejected.length}` : ''}` }))
			.catch((e: Error) => onEvent({ at: new Date().toISOString(), ok: false, text: `Sync failed: ${e.message}` }))
			.finally(() => ch.close());
	};
	let lan: LanInfo | null = null;
	try {
		const h = await hostLan(lanToken(), serve);
		hosts.push(h);
		lan = { ip: h.ip, ips: h.ips, port: h.port, token: lanToken() };
	} catch (e) { problems.push(`LAN: ${(e as Error).message}`); }
	let nearby = false;
	const notReady = await nearbyReady();
	if (notReady) problems.push(notReady);
	else {
		try { hosts.push(await hostNearby(mainId, serve)); nearby = true; } catch (e) { problems.push(`Nearby: ${(e as Error).message}`); }
	}
	return { stop: () => hosts.forEach((h) => h.stop()), lan, nearby, problems };
}

function labelOf(id: string): string {
	return db.select().from(devices).where(eq(devices.id, id)).get()?.label ?? 'A Field phone';
}
