import { and, eq, getTableColumns, gt, gte, isNotNull, isNull, ne, sql } from 'drizzle-orm';
import { db } from '../db/client';
import { delivery_events, devices, menus, order_lines, orders, payments, peer_cursors, syncTables } from '../db/schema';
import { getSetting } from '../db/repos/settings';
import { allCustomersQuery, ledgerOrderRowsQuery, toLedgerInput } from '../db/repos/ledger';
import { correctionsQuery } from '../db/repos/payments';
import { deliveryEventsQuery } from '../db/repos/field';
import { buildLedgers, canonicalizer } from '../domain/ledger/index.ts';
import { sliceForField, type Cursor, type Row, type SliceSource, type SyncStore, type Table, type WireRow } from '../domain/sync/protocol.ts';
import { addDays, todayManila } from '../domain/dates.ts';

const TABLES = Object.keys(syncTables) as Table[];
const tbl = (t: Table) => syncTables[t];
const columns = (t: Table) => new Set(Object.keys(getTableColumns(tbl(t))));

/** Only known columns of the target table get written (peer data is untrusted shape-wise). */
function clean(t: Table, row: Row): Record<string, unknown> {
	const cols = columns(t);
	return Object.fromEntries(Object.entries(row).filter(([k]) => cols.has(k) && k !== 'audited_at'));
}

/** Menus from yesterday on travel to Field phones; older ones stay on Main. */
export const sliceMinDate = () => addDays(todayManila(), -1);

export function sqliteStore(): SyncStore & SliceSource {
	const selfId = getSetting('device_id') ?? '';
	const role = (getSetting('role') as 'main' | 'field') ?? 'field';
	const mainId = getSetting('main_id') ?? '';
	const get = (t: Table, id: string) => db.select().from(tbl(t)).where(eq(tbl(t).id, id)).get() as Row | undefined;
	const linesOf = (orderId: string) => db.select().from(order_lines).where(eq(order_lines.order_id, orderId)).all() as unknown as Row[];

	return {
		selfId, role, mainId,
		get,
		put(t, row) {
			const values = clean(t, row);
			const { id: _id, ...set } = values;
			db.insert(tbl(t)).values(values as never).onConflictDoUpdate({ target: tbl(t).id, set: set as never }).run();
		},
		remove(t, id) { db.delete(tbl(t)).where(eq(tbl(t).id, id)).run(); },
		ownRowsAfter(seq) {
			const out: WireRow[] = [];
			for (const t of TABLES) {
				for (const r of db.select().from(tbl(t)).where(and(eq(tbl(t).origin_device_id, selfId), gt(tbl(t).seq, seq))).all()) out.push({ t, r: r as unknown as Row });
			}
			return out.sort((a, b) => a.r.seq - b.r.seq);
		},
		maxOwnSeq: () => Number(getSetting('next_seq') ?? '1') - 1,
		cursor(peer): Cursor {
			const c = db.select().from(peer_cursors).where(eq(peer_cursors.peer_id, peer)).get();
			return { last_seq_received: c?.last_seq_received ?? 0, last_seq_acked: c?.last_seq_acked ?? 0 };
		},
		setCursor(peer, c) {
			db.insert(peer_cursors).values({ peer_id: peer, ...c }).onConflictDoUpdate({ target: peer_cursors.peer_id, set: c }).run();
		},
		tx: (fn) => db.transaction(() => fn()),
		mainOrderIds: () => role === 'field' ? db.select({ id: orders.id }).from(orders).where(eq(orders.origin_device_id, mainId)).all().map((r) => r.id) : [],
		lineIdsOf: (orderId) => linesOf(orderId).map((l) => l.id),

		// --- Main only ---
		sliceRows(fieldId, afterSeq) {
			const changed: WireRow[] = [];
			for (const t of TABLES) {
				for (const r of db.select().from(tbl(t)).where(and(eq(tbl(t).origin_device_id, selfId), gt(tbl(t).seq, afterSeq))).all()) changed.push({ t, r: r as unknown as Row });
			}
			return sliceForField(changed, fieldId, sliceMinDate(), { get, linesOf });
		},
		scopeOrders(fieldId) {
			return db.select({ id: orders.id }).from(orders).innerJoin(menus, eq(menus.id, orders.menu_id))
				.where(and(eq(orders.origin_device_id, selfId), eq(orders.source, 'online'), sql`${menus.delivery_date} >= ${sliceMinDate()}`, isNull(orders.deleted_at), ne(orders.status, 'cancelled')))
				.all().map((r) => r.id);
		},
		/**
		 * Per customer of this phone's deliveries: balance WITHOUT those deliveries ("previous balance").
		 * The Field phone adds each delivery's own amount, so the total is right before and after delivery.
		 */
		balances(fieldId) {
			const ids = new Set(this.scopeOrders(fieldId));
			if (!ids.size) return {};
			const marked = new Set(deliveryEventsQuery().all().map((e) => e.order_id));
			const input = toLedgerInput(ledgerOrderRowsQuery().all(), db.select().from(payments).where(isNull(payments.deleted_at)).all(), correctionsQuery().all(), allCustomersQuery().all(), marked);
			const L = buildLedgers(input);
			const canon = canonicalizer(input.customers, input.corrections);
			const out: Record<string, number> = {};
			for (const o of input.orders) {
				if (!ids.has(o.id) || o.customerId in out) continue;
				const counted = input.orders.filter((x) => ids.has(x.id) && x.delivered && !x.cancelled && canon(x.customerId) === canon(o.customerId)).reduce((t, x) => t + x.charge, 0);
				out[o.customerId] = (L.get(canon(o.customerId))?.balance ?? 0) - counted;
			}
			return out;
		},
		/** This Field phone's recent rows accepted in Audit (audited_at is Main-local). */
		audited(fieldId) {
			const since = sliceMinDate();
			return [
				...db.select({ id: orders.id }).from(orders).where(and(eq(orders.origin_device_id, fieldId), isNotNull(orders.audited_at), gte(orders.received_at, since))).all(),
				...db.select({ id: payments.id }).from(payments).where(and(eq(payments.origin_device_id, fieldId), isNotNull(payments.audited_at), gte(payments.paid_at, since))).all(),
				...db.select({ id: delivery_events.id }).from(delivery_events).where(and(eq(delivery_events.field_id, fieldId), isNotNull(delivery_events.audited_at), gte(delivery_events.at, since))).all(),
			].map((r) => r.id);
		},
		isKnown: (id) => !!db.select().from(devices).where(eq(devices.id, id)).get(),
		isRevoked: (id) => !!db.select().from(devices).where(eq(devices.id, id)).get()?.revoked_at,
	};
}

/** Main: pair key for a known Field phone (revoked ones too, so the rejection reaches them signed). */
export function pairKeyFor(id: string): string | null {
	return db.select().from(devices).where(eq(devices.id, id)).get()?.pair_key ?? null;
}
