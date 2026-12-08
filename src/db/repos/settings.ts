import { eq } from 'drizzle-orm';
import { db, type DB, type Tx } from '../client';
import { settings } from '../schema';

export type SettingKey =
	| 'role' | 'device_id' | 'device_label' | 'device_prefix' | 'main_id' | 'pair_key' | 'pin_hash'
	| 'business_name' | 'page_name' | 'contact_no' | 'logo_path' | 'collage_title' | 'collage_tagline' | 'collage_footer' | 'collage_style' | 'collage_pattern'
	| 'caption_header' | 'caption_item' | 'caption_footer' | 'default_aspect' | 'last_backup_at'
	| 'next_seq' | 'next_order_no' | 'next_payment_no' | 'field_counter'
	| 'lan_token' | 'lan_last' | 'balance_snapshot' | 'last_sync_at' | 'last_sync_via'
	| `qr_${string}` // this phone's QR image per payment method code (photos/…)
	| 'shift_ended_menu' // Field: id of the menu whose shift was ended (locks sell/deliver/collect)
	| 'field_text_scale' | 'sell_layout' | 'sell_group'; // Field display settings: '1' | '1.15' | '1.3'; 'list' | '2' | '3'

export function getSetting(key: SettingKey, tx: DB | Tx = db): string | null {
	return tx.select().from(settings).where(eq(settings.key, key)).get()?.value ?? null;
}

export function setSetting(key: SettingKey, value: string, tx: DB | Tx = db): void {
	tx.insert(settings).values({ key, value }).onConflictDoUpdate({ target: settings.key, set: { value } }).run();
}

/** Live single setting (for screens that must react when it changes). */
export const settingQuery = (key: SettingKey) => db.select().from(settings).where(eq(settings.key, key));

export function allSettings(): Partial<Record<SettingKey, string>> {
	return Object.fromEntries(db.select().from(settings).all().map((r) => [r.key, r.value]));
}

/** Atomically takes the next value of a counter stored in settings. */
export function takeCounter(key: 'next_seq' | 'next_order_no' | 'next_payment_no' | 'field_counter', tx: DB | Tx): number {
	const n = Number(getSetting(key, tx) ?? '1');
	setSetting(key, String(n + 1), tx);
	return n;
}
