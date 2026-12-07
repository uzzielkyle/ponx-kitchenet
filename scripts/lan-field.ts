/**
 * One-phone LAN test: this laptop plays a Field phone against the real Main phone.
 *   1. Phone: More → Field phones → Add "Laptop" → Copy code text → save as pair.json
 *   2. Phone: More → Sync → Copy code text (LAN) → save as lan.json   (laptop on the phone's hotspot or same Wi-Fi)
 *   3. node --experimental-strip-types scripts/lan-field.ts pair.json lan.json
 * It syncs, sells one walk-in from its allocation with a cash payment, marks a delivery, and syncs again.
 * Then check the phone: Audit (Laptop), Bayad, Orders "Delivered (Field)".
 */
import fs from 'node:fs';
import net from 'node:net';
import { randomUUID } from 'node:crypto';
import { FrameReader, frame } from '../src/domain/sync/codec.ts';
import { Inbox, runFieldSession, type Channel } from '../src/domain/sync/session.ts';
import { MemStore } from '../src/domain/sync/memstore.ts';

const [pairFile, lanFile] = process.argv.slice(2);
if (!pairFile || !lanFile) { console.error('usage: lan-field.ts pair.json lan.json'); process.exit(1); }
const pair = JSON.parse(fs.readFileSync(pairFile, 'utf8')) as { field_id: string; main_id: string; pair_key: string; prefix: string };
const lan = JSON.parse(fs.readFileSync(lanFile, 'utf8')) as { ip: string; port: number; token: string };
const host = process.env.HOST ?? lan.ip;
const field = new MemStore(pair.field_id, 'field', pair.main_id);

function connect(): Promise<Channel> {
	return new Promise((resolve, reject) => {
		const sock = net.connect(lan.port, host, () => {
			const inbox = new Inbox();
			const reader = new FrameReader();
			sock.on('data', (d) => { for (const f of reader.push(new Uint8Array(d))) inbox.push(f); });
			sock.on('close', () => inbox.fail(new Error('closed')));
			const ch: Channel = {
				send: (b) => new Promise((res, rej) => sock.write(frame(b), (e) => (e ? rej(e) : res()))),
				next: (ms) => inbox.next(ms),
				close: () => sock.destroy(),
			};
			ch.send(new TextEncoder().encode(lan.token)).then(() => resolve(ch), reject);
		});
		sock.once('error', reject);
	});
}
async function sync(label: string) {
	const ch = await connect();
	try {
		const r = await runFieldSession(ch, field, pair.pair_key, true);
		console.log(`${label}: sent ${r.sent}, received ${r.applied}, refused ${r.rejected.length}`, r.rejected);
	} finally { ch.close(); }
}

console.log(`Connecting to ${host}:${lan.port}…`);
await sync('sync 1');
for (const [t, m] of field.tables) console.log(`  ${t}: ${m.size}`);
const alloc = field.all('allocations')[0];
const item = alloc && field.get('menu_items', String(alloc.menu_item_id));
if (!item) { console.log('No allocation for this phone yet. Set "For Laptop" in Orders → Demand and cooked count, then rerun.'); process.exit(0); }
const now = new Date().toISOString();
const n = (k: string) => `${pair.prefix}-9${String(Date.now() % 1e5).padStart(5, '0')}${k}`; // test numbers, distinct from the app's
field.write('customers', { id: randomUUID(), name: 'Laptop Walk-in', name_normalized: 'laptop walk-in', merged_into_id: null, updated_at: now, deleted_at: null });
const cust = field.all('customers').find((c) => c.origin_device_id === field.selfId)!;
const orderId = randomUUID();
field.write('orders', { id: orderId, number: n(''), menu_id: item.menu_id, customer_id: cust.id, source: 'walkin', received_at: now, note: null, assigned_field_id: field.selfId, status: 'delivered', updated_at: now, deleted_at: null });
field.write('order_lines', { id: randomUUID(), order_id: orderId, menu_item_id: item.id, qty: 1, unit_price: item.price, filled_qty: 1, resolution: null, replaced_by_line_id: null, updated_at: now, deleted_at: null });
field.write('payments', { id: randomUUID(), number: n('P'), customer_id: cust.id, order_id: orderId, amount: item.price, method: 'cash', reference: null, paid_at: now, updated_at: now, deleted_at: null });
const assigned = field.all('orders').find((o) => o.origin_device_id === pair.main_id);
if (assigned) field.write('delivery_events', { id: randomUUID(), order_id: assigned.id, field_id: field.selfId, kind: 'delivered', at: now, updated_at: now, deleted_at: null });
await sync('sync 2');
await sync('sync 3 (should be 0/0)');
