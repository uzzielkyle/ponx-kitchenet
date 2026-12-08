/**
 * Peer-to-peer sync between one Main and one Field phone (instructions §4).
 * Same three messages on every transport:
 *   Field → Main  offer  {hello, batch}         Field's rows after what Main last acked
 *   Main → Field  answer {hello, ack, batch}    ack of the offer + Main's filtered slice
 *   Field → Main  ack    {ack}                  (live transports; QR skips it — the next hello carries it)
 * Receivers upsert by id (idempotent, newer seq wins), drop rows that break ownership, and advance
 * their cursor only over a contiguous seq range, so double delivery, reordering and interruptions are safe.
 */

export type Table =
	| 'categories' | 'dishes' | 'menus' | 'menu_items' | 'allocations' | 'customers' | 'corrections' | 'shift_closes' | 'pay_methods'
	| 'orders' | 'order_lines' | 'payments' | 'delivery_events';
export type Row = Record<string, unknown> & { id: string; origin_device_id: string; seq: number };
export interface WireRow { t: Table; r: Row }

export interface Hello { device_id: string; role: 'main' | 'field'; main_id: string; last_seq_received_from_you: number }
export interface Batch { from: string; seq_from: number; seq_to: number; rows: WireRow[] }
/** `audited`: this Field phone's rows Main accepted in Audit; the Field phone no longer lets them be undone. Absent from older Mains. */
export interface Slice extends Batch { scope_orders: string[]; balances: Record<string, number>; audited?: string[] }

export type Msg =
	| { type: 'offer'; hello: Hello; batch: Batch }
	| { type: 'answer'; hello: Hello; ack: number; batch: Slice }
	| { type: 'ack'; ack: number }
	| { type: 'reject'; reason: string };

export interface Cursor { last_seq_received: number; last_seq_acked: number }

/** What the protocol needs from a device's database. */
export interface SyncStore {
	selfId: string;
	role: 'main' | 'field';
	mainId: string;
	get(t: Table, id: string): Row | undefined;
	put(t: Table, row: Row): void; // insert or update; keeps local-only columns
	remove(t: Table, id: string): void; // drop a read-only copy (Field only)
	ownRowsAfter(seq: number): WireRow[];
	maxOwnSeq(): number;
	cursor(peer: string): Cursor;
	setCursor(peer: string, c: Cursor): void;
	tx<T>(fn: () => T): T;
	/** Field: ids of Main-owned order copies held here. */
	mainOrderIds(): string[];
	lineIdsOf(orderId: string): string[];
}

/** Columns that never leave the device. */
export const LOCAL_COLUMNS = ['audited_at'] as const;

/** Apply parents before children so ownership checks can see them. */
const APPLY_ORDER: Table[] = ['pay_methods', 'categories', 'dishes', 'menus', 'menu_items', 'allocations', 'customers', 'orders', 'order_lines', 'payments', 'delivery_events', 'corrections', 'shift_closes'];

const FIELD_SENDS = new Set<Table>(['customers', 'orders', 'order_lines', 'payments', 'delivery_events']);
const MAIN_SENDS = new Set<Table>(['pay_methods', 'categories', 'dishes', 'menus', 'menu_items', 'allocations', 'customers', 'orders', 'order_lines']);

export interface Rejected { t: Table; id: string; reason: string }

/** Why a row from `sender` may not be applied here, or null if it may. */
export function ownershipError(store: SyncStore, sender: string, w: WireRow): string | null {
	const { t, r } = w;
	if (r.origin_device_id !== sender) return 'not the sender’s own row';
	const existing = store.get(t, r.id);
	if (existing && existing.origin_device_id !== r.origin_device_id) return 'row belongs to another device';
	if (store.role === 'main') {
		if (!FIELD_SENDS.has(t)) return `Field phones cannot write ${t}`;
		if (t === 'orders' && r.source !== 'walkin') return 'Field phones only create walk-in orders';
		if (t === 'order_lines') {
			// Orders apply before lines, so a parent from this batch is already in the store only if it was accepted.
			// A Field phone may also change Main's pre-orders by adding its own +/− lines (decided 2026-12-08).
			const parent = store.get('orders', String(r.order_id));
			const ok = parent && (parent.origin_device_id === sender || (parent.origin_device_id === store.selfId && parent.source === 'online'));
			if (!ok) return 'line for an order the Field phone may not change';
		}
		if (t === 'delivery_events' && r.field_id !== sender) return 'delivery mark for another Field phone';
		if (existing?.audited_at && r.deleted_at && !existing.deleted_at) return 'already accepted in Audit; reject it there instead';
	} else {
		if (sender !== store.mainId) return 'not our Main phone';
		if (!MAIN_SENDS.has(t)) return `unexpected ${t} from Main`;
	}
	return null;
}

/** Idempotent apply: newer seq wins, equal/older is ignored. Returns rows applied and rejected. */
export function applyRows(store: SyncStore, sender: string, rows: WireRow[]): { applied: number; rejected: Rejected[] } {
	const sorted = [...rows].sort((a, b) => APPLY_ORDER.indexOf(a.t) - APPLY_ORDER.indexOf(b.t));
	let applied = 0;
	const rejected: Rejected[] = [];
	for (const w of sorted) {
		const err = ownershipError(store, sender, w);
		if (err) { rejected.push({ t: w.t, id: w.r.id, reason: err }); continue; }
		const cur = store.get(w.t, w.r.id);
		if (cur && cur.seq >= w.r.seq) continue;
		const clean = { ...w.r };
		for (const c of LOCAL_COLUMNS) delete clean[c];
		store.put(w.t, clean as Row);
		applied++;
	}
	return { applied, rejected };
}

/** Moves the receive cursor only across a contiguous range, so a gap is re-sent next time. */
export function advance(c: Cursor, b: { seq_from: number; seq_to: number }): Cursor {
	return b.seq_from <= c.last_seq_received + 1 ? { ...c, last_seq_received: Math.max(c.last_seq_received, b.seq_to) } : c;
}

const stripLocal = (w: WireRow): WireRow => {
	const r = { ...w.r };
	for (const c of LOCAL_COLUMNS) delete r[c];
	return { t: w.t, r: r as Row };
};

// ---------- Field side ----------

export function makeOffer(field: SyncStore): Msg {
	const c = field.cursor(field.mainId);
	const rows = field.ownRowsAfter(c.last_seq_acked).filter((w) => FIELD_SENDS.has(w.t)).map(stripLocal);
	return {
		type: 'offer',
		hello: { device_id: field.selfId, role: 'field', main_id: field.mainId, last_seq_received_from_you: c.last_seq_received },
		batch: { from: field.selfId, seq_from: c.last_seq_acked + 1, seq_to: field.maxOwnSeq(), rows },
	};
}

export interface AnswerResult { applied: number; rejected: Rejected[]; ack: Msg; balances: Record<string, number>; mainAck: number; audited: string[] }

export function handleAnswer(field: SyncStore, msg: Msg): AnswerResult {
	if (msg.type === 'reject') throw new Error(msg.reason);
	if (msg.type !== 'answer') throw new Error('Expected an answer from Main');
	if (msg.hello.device_id !== field.mainId || msg.hello.role !== 'main') throw new Error('This is not our Main phone');
	return field.tx(() => {
		const res = applyRows(field, field.mainId, msg.batch.rows);
		// Orders reassigned away (or from old menus) leave this phone's read-only copy.
		const keep = new Set(msg.batch.scope_orders);
		for (const id of field.mainOrderIds()) {
			if (keep.has(id)) continue;
			for (const l of field.lineIdsOf(id)) if (field.get('order_lines', l)?.origin_device_id !== field.selfId) field.remove('order_lines', l); // own changes stay until sent
			field.remove('orders', id);
		}
		const c = field.cursor(field.mainId);
		const next = advance({ ...c, last_seq_acked: Math.max(c.last_seq_acked, msg.ack) }, msg.batch);
		field.setCursor(field.mainId, next);
		return { ...res, ack: { type: 'ack', ack: next.last_seq_received }, balances: msg.batch.balances, mainAck: msg.ack, audited: msg.batch.audited ?? [] };
	});
}

// ---------- Main side ----------

export interface SliceSource {
	/** Main's own rows after `seq`, already filtered to what this Field phone should get. */
	sliceRows(fieldId: string, afterSeq: number): WireRow[];
	scopeOrders(fieldId: string): string[];
	balances(fieldId: string): Record<string, number>;
	audited?(fieldId: string): string[];
	isRevoked(fieldId: string): boolean;
	isKnown(fieldId: string): boolean;
}

export interface OfferResult { answer: Msg; applied: number; rejected: Rejected[] }

export function handleOffer(main: SyncStore, src: SliceSource, sender: string, msg: Msg): OfferResult {
	const reject = (reason: string): OfferResult => ({ answer: { type: 'reject', reason }, applied: 0, rejected: [] });
	if (!src.isKnown(sender)) return reject('This phone is not paired with this Main phone.');
	if (src.isRevoked(sender)) return reject('This Field phone was removed. Pair it again.');
	if (msg.type !== 'offer' || msg.hello.device_id !== sender || msg.hello.role !== 'field') return reject('Unexpected message');
	if (msg.hello.main_id !== main.selfId) return reject('Paired with a different Main phone.');
	return main.tx(() => {
		const res = applyRows(main, sender, msg.batch.rows);
		const c = advance(main.cursor(sender), msg.batch);
		main.setCursor(sender, c);
		const after = msg.hello.last_seq_received_from_you;
		const rows = src.sliceRows(sender, after).map(stripLocal);
		const answer: Msg = {
			type: 'answer',
			hello: { device_id: main.selfId, role: 'main', main_id: main.selfId, last_seq_received_from_you: c.last_seq_received },
			ack: c.last_seq_received,
			batch: { from: main.selfId, seq_from: after + 1, seq_to: main.maxOwnSeq(), rows, scope_orders: src.scopeOrders(sender), balances: src.balances(sender), audited: src.audited?.(sender) ?? [] },
		};
		return { answer, ...res };
	});
}

export function handleAck(main: SyncStore, sender: string, msg: Msg): void {
	if (msg.type !== 'ack') return;
	const c = main.cursor(sender);
	main.setCursor(sender, { ...c, last_seq_acked: Math.max(c.last_seq_acked, msg.ack) });
}

// ---------- Main → Field slice filter (pure) ----------

export interface SliceLookup {
	get(t: Table, id: string): Row | undefined;
	linesOf(orderId: string): Row[];
}

/**
 * Filters Main's changed rows to what one Field phone needs (instructions §4 step 4):
 * current menus and their items, glossary names without photos, its own allocations,
 * every online order on a current menu with all its lines (no per-phone assignment, decided 2026-12-08), and the customer name list.
 */
export function sliceForField(changed: WireRow[], fieldId: string, minDate: string, look: SliceLookup): WireRow[] {
	const menuOk = (menuId: unknown) => {
		const m = look.get('menus', String(menuId));
		return !!m && String(m.delivery_date) >= minDate;
	};
	const orderOk = (o: Row | undefined) => !!o && o.source === 'online' && menuOk(o.menu_id);
	const out = new Map<string, WireRow>();
	const add = (w: WireRow) => out.set(`${w.t}:${w.r.id}`, w);
	for (const w of changed) {
		const r = w.r;
		switch (w.t) {
			case 'categories': case 'customers': case 'pay_methods': add(w); break;
			case 'dishes': add({ t: w.t, r: { ...r, photo_path: null } }); break;
			case 'menus': if (String(r.delivery_date) >= minDate) add(w); break;
			case 'menu_items': if (menuOk(r.menu_id)) add(w); break;
			case 'allocations': if (r.field_id === fieldId) add(w); break;
			case 'orders':
				if (orderOk(r)) { add(w); for (const l of look.linesOf(r.id)) add({ t: 'order_lines', r: l }); }
				break;
			case 'order_lines': if (orderOk(look.get('orders', String(r.order_id)))) add(w); break;
			default: break;
		}
	}
	return [...out.values()];
}
