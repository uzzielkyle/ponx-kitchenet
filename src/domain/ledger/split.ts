/** One part of a split bayad: method code and amount in centavos. */
export interface SplitLine { method: string; amount: number }

/**
 * Starting lines for paying `due` (decided 2026-12-08): credit first, as much as it covers, so credit alone
 * fully pays when it can; whatever is left goes on `rest` (e.g. cash).
 */
export function splitPrefill(due: number, creditLeft: number, rest: string): SplitLine[] {
	const credit = Math.max(0, Math.min(due, creditLeft));
	const left = Math.max(0, due - credit);
	return [...(credit ? [{ method: 'credit', amount: credit }] : []), ...(left || !credit ? [{ method: rest, amount: left }] : [])];
}

/** Why a split cannot be saved, or null. Credit cannot exceed what is left of it, nor go beyond the due (it is not new money). */
export function splitProblem(lines: SplitLine[], creditLeft: number, due: number | null): string | null {
	if (lines.some((l) => !Number.isInteger(l.amount) || l.amount < 0)) return 'Check the amounts';
	if (!lines.some((l) => l.amount > 0)) return 'Enter the amount paid';
	const credit = lines.filter((l) => l.method === 'credit').reduce((t, l) => t + l.amount, 0);
	if (credit > creditLeft) return 'Not that much credit is left';
	if (credit && due !== null && credit > due) return 'Credit can only cover what is due';
	return null;
}

/**
 * One bayad for several picked orders (decided 2026-12-08): the money lines fill the orders in the order given
 * (oldest first), credit before other methods; anything beyond the total stays on the last order (the ledger
 * turns it into credit). Returns one part per order and method.
 */
export function splitAcrossOrders(lines: SplitLine[], orders: { id: string; due: number }[]): (SplitLine & { orderId: string })[] {
	if (!orders.length) return [];
	const pool = [...lines].filter((l) => l.amount > 0).sort((a, b) => Number(b.method === 'credit') - Number(a.method === 'credit')).map((l) => ({ ...l }));
	const out: (SplitLine & { orderId: string })[] = [];
	orders.forEach((o, i) => {
		let need = i === orders.length - 1 ? Infinity : o.due;
		for (const l of pool) {
			if (need <= 0) break;
			const take = Math.min(l.amount, need);
			if (take <= 0) continue;
			const same = out.find((x) => x.orderId === o.id && x.method === l.method);
			if (same) same.amount += take; else out.push({ orderId: o.id, method: l.method, amount: take });
			l.amount -= take; need -= take;
		}
	});
	return out;
}
