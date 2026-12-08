/** What a line charges once delivered: filled qty when prepared counts are set, else the ordered qty. */
export const lineCharge = (l: { qty: number; filled_qty: number | null; unit_price: number }) => (l.filled_qty ?? l.qty) * l.unit_price;

export const hasKulang = (lines: { qty: number; filled_qty: number | null; resolution: string | null }[]) =>
	lines.some((l) => l.filled_qty !== null && l.filled_qty < l.qty && !l.resolution);

/** `delivered`: only delivered orders count toward utang (decided 2026-12-08); before that they are expected, not owed. */
export interface LOrder { id: string; customerId: string; at: string; number: string; charge: number; cancelled: boolean; delivered: boolean }
/** Paying with credit (decided 2026-12-08): not new money, it points the customer's existing credit at one order. */
export const CREDIT_METHOD = 'credit';

export interface LPayment { id: string; customerId: string; orderId: string | null; amount: number; at: string; number: string; method: string }
export interface LCorrection { id: string; targetTable: string; targetId: string; kind: 'void' | 'adjust' | 'merge' | 'opening'; amount: number | null; intoId: string | null; at: string; reason: string | null }
export interface LCustomer { id: string; name: string; mergedIntoId: string | null }

/** Follows merged_into_id and Main's merge corrections to the surviving customer (cycle-safe). */
export function canonicalizer(customers: LCustomer[], corrections: LCorrection[]): (id: string) => string {
	const next = new Map<string, string>();
	for (const c of customers) if (c.mergedIntoId) next.set(c.id, c.mergedIntoId);
	for (const k of corrections) if (k.kind === 'merge' && k.targetTable === 'customers' && k.intoId) next.set(k.targetId, k.intoId);
	return (id) => {
		const seen = new Set<string>();
		let cur = id;
		while (next.has(cur) && !seen.has(cur)) { seen.add(cur); cur = next.get(cur)!; }
		return cur;
	};
}

export type PayStatus = 'paid' | 'partial' | 'unpaid';
export interface OrderPay { charge: number; paid: number; status: PayStatus }
export interface CustomerLedger {
	customerId: string;
	balance: number; // + utang, − advance credit
	charges: number;
	payments: number;
	adjustments: number;
	orders: Map<string, OrderPay>;
	oldestUnpaidAt: string | null;
	timeline: { at: string; kind: 'order' | 'payment' | 'adjust' | 'opening'; ref: string; amount: number; running: number }[];
	/** Which money paid which order. `credit`: the money came in before the order (advance or opening credit). */
	allocs: { paymentId: string; orderId: string; amount: number; credit: boolean }[];
	/** Per payment: the part that became credit when it came in (paid later orders, or still unused). */
	toCredit: Map<string, number>;
}

export interface LedgerInput { orders: LOrder[]; payments: LPayment[]; corrections: LCorrection[]; customers: LCustomer[] }

/**
 * Balance = Σ charges − Σ payments + Σ adjustments, never stored (instructions §3).
 * Payments linked to an order pay it first; unlinked money (and overflow) pays the oldest unpaid orders,
 * and whatever is left is advance credit that pays future orders.
 */
export function buildLedgers(input: LedgerInput): Map<string, CustomerLedger> {
	const canon = canonicalizer(input.customers, input.corrections);
	const voided = new Set(input.corrections.filter((c) => c.kind === 'void').map((c) => `${c.targetTable}:${c.targetId}`));
	const orders = input.orders.filter((o) => o.delivered && !o.cancelled && !voided.has(`orders:${o.id}`)).map((o) => ({ ...o, customerId: canon(o.customerId) }));
	const payments = input.payments.filter((p) => !voided.has(`payments:${p.id}`)).map((p) => ({ ...p, customerId: canon(p.customerId) }));
	const adjusts = input.corrections.filter((c) => c.kind === 'adjust' && c.targetTable === 'customers' && c.amount && !voided.has(`corrections:${c.id}`))
		.map((c) => ({ ...c, customerId: canon(c.targetId) }));
	// Opening balance (utang/credit from before the app): utang behaves as the oldest order, credit as money paid in advance.
	for (const c of input.corrections) {
		if (c.kind !== 'opening' || c.targetTable !== 'customers' || !c.amount || voided.has(`corrections:${c.id}`)) continue;
		const base = { id: c.id, customerId: canon(c.targetId), at: c.at, number: OPENING_REF };
		if (c.amount > 0) orders.push({ ...base, charge: c.amount, cancelled: false, delivered: true });
		else payments.push({ ...base, orderId: null, amount: -c.amount, method: 'opening' });
	}

	const ids = new Set([...orders.map((o) => o.customerId), ...payments.map((p) => p.customerId), ...adjusts.map((a) => a.customerId)]);
	const out = new Map<string, CustomerLedger>();
	const byTime = <T extends { at: string; id: string }>(a: T, b: T) => a.at.localeCompare(b.at) || a.id.localeCompare(b.id);

	for (const cid of ids) {
		const os = orders.filter((o) => o.customerId === cid).sort(byTime);
		const all = payments.filter((p) => p.customerId === cid).sort(byTime);
		const ps = all.filter((p) => p.method !== CREDIT_METHOD); // money in
		const useCredit = all.filter((p) => p.method === CREDIT_METHOD && p.orderId);
		const as = adjusts.filter((a) => a.customerId === cid).sort(byTime);
		const paid = new Map(os.map((o) => [o.id, 0]));
		const allocs: CustomerLedger['allocs'] = [];
		const give = (p: { id: string; at: string }, o: { id: string; at: string }, amount: number) => {
			if (amount <= 0) return;
			paid.set(o.id, paid.get(o.id)! + amount);
			allocs.push({ paymentId: p.id, orderId: o.id, amount, credit: p.at < o.at });
		};
		const pool: { p: (typeof ps)[number]; left: number }[] = []; // unapplied money, oldest first
		for (const p of ps) {
			let left = p.amount;
			if (p.orderId && paid.has(p.orderId)) {
				const o = os.find((x) => x.id === p.orderId)!;
				const take = Math.min(left, Math.max(0, o.charge - paid.get(o.id)!));
				give(p, o, take);
				left -= take;
			}
			if (left > 0) pool.push({ p, left });
		}
		for (const u of useCredit) { // credit pointed at an order pays it first, from the oldest money
			const o = os.find((x) => x.id === u.orderId);
			if (!o) continue; // not delivered yet: FIFO pays it once it is
			let want = u.amount;
			for (const m of pool) {
				const take = Math.min(want, m.left, Math.max(0, o.charge - paid.get(o.id)!));
				give(m.p, o, take);
				m.left -= take;
				want -= take;
			}
		}
		for (const o of os) { // FIFO: oldest unpaid order takes the oldest money first
			for (const m of pool) {
				const take = Math.min(m.left, Math.max(0, o.charge - paid.get(o.id)!));
				give(m.p, o, take);
				m.left -= take;
			}
		}
		const toCredit = new Map<string, number>();
		for (const p of ps) {
			const credit = p.amount - allocs.filter((a) => a.paymentId === p.id && !a.credit).reduce((t, a) => t + a.amount, 0);
			if (credit > 0) toCredit.set(p.id, credit);
		}
		const orderPay = new Map<string, OrderPay>(os.map((o) => {
			const p = paid.get(o.id)!;
			return [o.id, { charge: o.charge, paid: p, status: p >= o.charge ? 'paid' : p > 0 ? 'partial' : 'unpaid' }];
		}));
		const charges = os.reduce((s, o) => s + o.charge, 0);
		const payTotal = ps.reduce((s, p) => s + p.amount, 0);
		const adj = as.reduce((s, a) => s + a.amount!, 0);
		const events = [
			...os.map((o) => ({ at: o.at, id: o.id, kind: o.number === OPENING_REF ? 'opening' as const : 'order' as const, ref: o.number, amount: o.charge })),
			...ps.map((p) => ({ at: p.at, id: p.id, kind: p.number === OPENING_REF ? 'opening' as const : 'payment' as const, ref: p.number, amount: -p.amount })),
			...as.map((a) => ({ at: a.at, id: a.id, kind: 'adjust' as const, ref: a.reason ?? 'Adjustment', amount: a.amount! })),
		].sort(byTime);
		let running = 0;
		out.set(cid, {
			customerId: cid, charges, payments: payTotal, adjustments: adj, balance: charges - payTotal + adj, orders: orderPay,
			allocs, toCredit,
			oldestUnpaidAt: os.find((o) => paid.get(o.id)! < o.charge)?.at ?? null,
			timeline: events.map((e) => ({ at: e.at, kind: e.kind, ref: e.ref, amount: e.amount, running: (running += e.amount) })),
		});
	}
	return out;
}

export const OPENING_REF = 'Opening balance';

export type CustomerStatus = 'paid' | 'unpaid' | 'credit';
export const customerStatus = (balance: number): CustomerStatus => (balance > 0 ? 'unpaid' : balance < 0 ? 'credit' : 'paid');

/** Utang list: who owes, biggest first. */
export function utangList(ledgers: Map<string, CustomerLedger>): CustomerLedger[] {
	return [...ledgers.values()].filter((l) => l.balance > 0).sort((a, b) => b.balance - a.balance || (a.oldestUnpaidAt ?? '').localeCompare(b.oldestUnpaidAt ?? ''));
}

/** Previous balance for an order slip: everything before this order, excluding it. */
export function balanceBefore(l: CustomerLedger | undefined, orderRef: string): number {
	if (!l) return 0;
	const i = l.timeline.findIndex((e) => e.kind === 'order' && e.ref === orderRef);
	if (i < 0) return l.balance; // not delivered yet: everything owed so far comes before it
	return i === 0 ? 0 : l.timeline[i - 1]!.running;
}

/** Field order change: the +/− line per item that turns what is served now into `served`. Removals keep the charged price. */
export function orderDeltas(lines: { menuItemId: string; served: number; unitPrice: number }[], served: Record<string, number>, menuPrice: (itemId: string) => number | undefined): { menuItemId: string; qty: number; unitPrice: number }[] {
	return Object.entries(served).flatMap(([menuItemId, want]) => {
		const mine = lines.filter((l) => l.menuItemId === menuItemId);
		const qty = want - mine.reduce((t, l) => t + l.served, 0);
		const unitPrice = mine[0]?.unitPrice ?? menuPrice(menuItemId);
		if (!qty) return [];
		if (unitPrice === undefined) throw new Error('Menu item not found');
		return [{ menuItemId, qty, unitPrice }];
	});
}

/**
 * Kulang still open (decided 2026-12-08: blocks Mark delivered and a bayad on the order): Mom's own lines are short
 * and unresolved, and no Field phone has changed the order by hand (a non-voided line from another device).
 */
export function kulangOpen(lines: { id: string; origin_device_id: string; qty: number; filled_qty: number | null; resolution: string | null }[], orderOrigin: string, voided: Set<string> = new Set()): boolean {
	const own = lines.filter((l) => l.origin_device_id === orderOrigin);
	const handled = lines.some((l) => l.origin_device_id !== orderOrigin && !voided.has(l.id));
	return hasKulang(own) && !handled;
}
