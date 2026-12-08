/** One menu's day: what Main and each Field phone sold and collected, prepared vs sold, deliveries, utang added. */
export interface DayLine { menuItemId: string; qty: number; filled: number | null; unitPrice: number }
export interface DayOrder { id: string; number: string; customer: string; device: string; source: 'online' | 'walkin'; cancelled: boolean; delivered: boolean; lines: DayLine[] }
export interface DayPayment { id: string; device: string; method: string; amount: number; day: string; orderId: string | null }
export interface DayInput {
	date: string; // the menu's delivery date (YYYY-MM-DD, Manila)
	items: { id: string; name: string; prepared: number | null }[];
	orders: DayOrder[]; // this menu's orders, voided ones already left out
	payments: DayPayment[]; // all payments, voided ones already left out; `day` = Manila date paid
	unpaid: Map<string, number>; // order id → still unpaid (from the ledger)
}
export interface DaySummary {
	byDevice: Map<string, { preorders: number; walkins: number; byMethod: Map<string, number>; collected: number }>;
	dishes: { name: string; prepared: number | null; sold: number }[];
	delivered: DayOrder[];
	undelivered: DayOrder[];
	cancelled: DayOrder[];
	utang: { customer: string; amount: number }[];
}

const served = (l: DayLine) => l.filled ?? l.qty;

export function daySummary(input: DayInput): DaySummary {
	const byDevice: DaySummary['byDevice'] = new Map();
	const dev = (id: string) => byDevice.get(id) ?? byDevice.set(id, { preorders: 0, walkins: 0, byMethod: new Map(), collected: 0 }).get(id)!;
	const sold = new Map<string, number>();
	const counted = input.orders.filter((o) => !o.cancelled && o.delivered); // charge rule: only delivered orders count
	for (const o of counted) {
		const d = dev(o.device);
		for (const l of o.lines) {
			if (o.source === 'online') d.preorders += served(l) * l.unitPrice; else d.walkins += served(l) * l.unitPrice;
			sold.set(l.menuItemId, (sold.get(l.menuItemId) ?? 0) + served(l));
		}
	}
	// A menu's bayad: paid on its delivery date, or paid for one of its orders on a later day ("pahabol").
	const mine = new Set(input.orders.map((o) => o.id));
	for (const p of input.payments) {
		if (p.day !== input.date && !(p.orderId && mine.has(p.orderId))) continue;
		if (p.method === 'credit') continue; // credit used is not money collected
		const d = dev(p.device);
		d.byMethod.set(p.method, (d.byMethod.get(p.method) ?? 0) + p.amount);
		d.collected += p.amount;
	}
	const owed = new Map<string, number>();
	for (const o of counted) {
		const u = input.unpaid.get(o.id) ?? 0;
		if (u > 0) owed.set(o.customer, (owed.get(o.customer) ?? 0) + u);
	}
	const online = input.orders.filter((o) => o.source === 'online');
	return {
		byDevice,
		dishes: input.items.map((i) => ({ name: i.name, prepared: i.prepared, sold: sold.get(i.id) ?? 0 })),
		delivered: online.filter((o) => !o.cancelled && o.delivered),
		undelivered: online.filter((o) => !o.cancelled && !o.delivered),
		cancelled: online.filter((o) => o.cancelled),
		utang: [...owed].map(([customer, amount]) => ({ customer, amount })).sort((a, b) => b.amount - a.amount),
	};
}
