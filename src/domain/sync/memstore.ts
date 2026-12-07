import { sliceForField, type Cursor, type Row, type SliceSource, type SyncStore, type Table, type WireRow } from './protocol.ts';

/** In-memory SyncStore for tests and the node LAN demo. Mirrors the SQLite store's behaviour. */
export class MemStore implements SyncStore, SliceSource {
	tables = new Map<Table, Map<string, Row>>();
	cursors = new Map<string, Cursor>();
	seq = 0;
	revoked = new Set<string>();
	known = new Set<string>();
	balanceMap: Record<string, number> = {};
	minDate = '0000-00-00';
	selfId: string;
	role: 'main' | 'field';
	mainId: string;
	constructor(selfId: string, role: 'main' | 'field', mainId: string) {
		this.selfId = selfId;
		this.role = role;
		this.mainId = mainId;
	}

	private tbl(t: Table) { let m = this.tables.get(t); if (!m) this.tables.set(t, (m = new Map())); return m; }
	get(t: Table, id: string) { return this.tbl(t).get(id); }
	put(t: Table, row: Row) { const cur = this.get(t, row.id); this.tbl(t).set(row.id, { ...cur, ...row }); }
	remove(t: Table, id: string) { this.tbl(t).delete(id); }
	all(t: Table) { return [...this.tbl(t).values()]; }

	/** A local write by this device (stamps origin + next seq). */
	write(t: Table, data: Record<string, unknown> & { id: string }): Row {
		const cur = this.get(t, data.id);
		if (cur && cur.origin_device_id !== this.selfId) throw new Error('cannot edit another device’s row');
		const row = { ...cur, ...data, origin_device_id: this.selfId, seq: ++this.seq } as Row;
		this.tbl(t).set(row.id, row);
		return row;
	}

	ownRowsAfter(seq: number): WireRow[] {
		const out: WireRow[] = [];
		for (const [t, m] of this.tables) for (const r of m.values()) if (r.origin_device_id === this.selfId && r.seq > seq) out.push({ t, r });
		return out.sort((a, b) => a.r.seq - b.r.seq);
	}
	maxOwnSeq() { return this.seq; }
	cursor(peer: string) { return this.cursors.get(peer) ?? { last_seq_received: 0, last_seq_acked: 0 }; }
	setCursor(peer: string, c: Cursor) { this.cursors.set(peer, c); }
	tx<T>(fn: () => T): T {
		const snap = new Map([...this.tables].map(([t, m]) => [t, new Map(m)]));
		const cur = new Map(this.cursors);
		try { return fn(); } catch (e) { this.tables = snap; this.cursors = cur; throw e; }
	}
	mainOrderIds() { return this.all('orders').filter((o) => o.origin_device_id === this.mainId && this.role === 'field').map((o) => o.id); }
	lineIdsOf(orderId: string) { return this.all('order_lines').filter((l) => l.order_id === orderId).map((l) => l.id); }

	// SliceSource (Main)
	sliceRows(fieldId: string, afterSeq: number) {
		return sliceForField(this.ownRowsAfter(afterSeq), fieldId, this.minDate, { get: (t, id) => this.get(t, id), linesOf: (id) => this.all('order_lines').filter((l) => l.order_id === id) });
	}
	scopeOrders(fieldId: string) {
		return this.all('orders').filter((o) => o.origin_device_id === this.selfId && o.source === 'online' && o.assigned_field_id === fieldId && String(this.get('menus', String(o.menu_id))?.delivery_date ?? '') >= this.minDate).map((o) => o.id);
	}
	balances() { return this.balanceMap; }
	isRevoked(id: string) { return this.revoked.has(id); }
	isKnown(id: string) { return this.known.has(id); }
}
