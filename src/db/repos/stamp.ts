import { v7 } from 'uuid';
import { getSetting, takeCounter } from './settings';
import type { Tx } from '../client';

export const nowIso = () => new Date().toISOString();

/** Sync columns for a new row. Must run inside the same transaction as the write. */
export function stampNew(tx: Tx) {
	return { id: v7(), ...stampUpdate(tx) };
}

/** Sync columns for an update: a fresh seq so the change travels in the next sync. */
export function stampUpdate(tx: Tx) {
	const origin = getSetting('device_id', tx);
	if (!origin) throw new Error('Device is not set up');
	return { origin_device_id: origin, seq: takeCounter('next_seq', tx), updated_at: nowIso() };
}

/** "M-000123" / "F1-000045" (instructions §2). */
export function formatNumber(prefix: string, n: number): string {
	return `${prefix}-${String(n).padStart(6, '0')}`;
}
