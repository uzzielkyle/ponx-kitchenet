import { asc, eq } from 'drizzle-orm';
import { v7 } from 'uuid';
import { db } from '../client';
import { devices } from '../schema';
import { getSetting, setSetting, takeCounter } from './settings';
import { newPairKey } from '../../domain/sync/codec.ts';
import { hashPin, validPin } from '../../domain/pin.ts';
import { nowIso } from './stamp';

export const devicesQuery = () => db.select().from(devices).orderBy(asc(devices.paired_at));

export interface PairPayload { t: 'kn-pair'; v: 1; main_id: string; field_id: string; label: string; prefix: string; pair_key: string; business: string }

/** Main: enrolls a Field phone and returns what its pairing QR carries (includes the secret pair key). */
export function addFieldPhone(label: string): PairPayload {
	const name = label.trim();
	if (!name) throw new Error('Give the Field phone a name, e.g. "Papa"');
	return db.transaction((tx) => {
		const n = takeCounter('field_counter', tx);
		const p: PairPayload = {
			t: 'kn-pair', v: 1, main_id: getSetting('device_id', tx) ?? '', field_id: v7(), label: name, prefix: `F${n}`,
			pair_key: newPairKey(), business: getSetting('business_name', tx) ?? "Ponx's KitcheNet",
		};
		tx.insert(devices).values({ id: p.field_id, label: name, role: 'field', pair_key: p.pair_key, paired_at: nowIso() }).run();
		return p;
	});
}

export function pairPayloadFor(id: string): PairPayload | null {
	const d = db.select().from(devices).where(eq(devices.id, id)).get();
	if (!d || d.revoked_at) return null;
	const n = devicesQuery().all().filter((x) => x.role === 'field').findIndex((x) => x.id === id) + 1;
	return { t: 'kn-pair', v: 1, main_id: getSetting('device_id') ?? '', field_id: d.id, label: d.label, prefix: `F${n}`, pair_key: d.pair_key, business: getSetting('business_name') ?? '' };
}

/** Blocks all future syncs from this phone. */
export function revokeFieldPhone(id: string, revoked: boolean): void {
	db.update(devices).set({ revoked_at: revoked ? nowIso() : null }).where(eq(devices.id, id)).run();
}

export function parsePairing(text: string): PairPayload {
	let p: Partial<PairPayload>;
	try { p = JSON.parse(text) as Partial<PairPayload>; } catch { throw new Error('This is not a KitcheNet pairing code'); }
	if (p.t !== 'kn-pair' || !p.main_id || !p.field_id || !p.pair_key || !/^[0-9a-f]{64}$/.test(p.pair_key) || !p.prefix) throw new Error('This is not a KitcheNet pairing code');
	return p as PairPayload;
}

/** Field: becomes a Field phone of that Main. */
export function applyPairing(p: PairPayload, pin: string): void {
	if (!validPin(pin)) throw new Error('PIN must be 4 to 6 digits');
	db.transaction((tx) => {
		setSetting('device_id', p.field_id, tx);
		setSetting('main_id', p.main_id, tx);
		setSetting('pair_key', p.pair_key, tx);
		setSetting('device_label', p.label, tx);
		setSetting('device_prefix', p.prefix, tx);
		setSetting('business_name', p.business, tx);
		setSetting('pin_hash', hashPin(pin), tx);
		setSetting('role', 'field', tx);
	});
}
