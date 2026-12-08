/**
 * Benta ledger (decided 2026-12-08): one day's numbered lines in time order — Walk-in 1, 2…, pre-order deliveries,
 * bayad, credit added. A walk-in's bayad taken at the sale is part of its line, not a line of its own.
 */
export interface BWalkin { id: string; number: string; device: string; at: string; customer: string | null; total: number }
export interface BDelivery { id: string; orderId: string; number: string; device: string; at: string; customer: string; total: number }
export interface BPay { id: string; number: string; device: string; at: string; customer: string; amount: number; method: string; orderId: string | null; toCredit?: number }

export type BentaLine =
	| { kind: 'walkin'; key: string; title: string; at: string; device: string; amount: number; walkin: BWalkin; paidAtSale: BPay[] }
	| { kind: 'delivery'; key: string; title: string; at: string; device: string; amount: number; delivery: BDelivery }
	| { kind: 'bayad' | 'credit'; key: string; title: string; at: string; device: string; amount: number; pay: BPay };

export function bentaLedger(walkins: BWalkin[], deliveries: BDelivery[], pays: BPay[]): BentaLine[] {
	const atSale = new Map(walkins.map((w) => [w.id, w]));
	const folded = (p: BPay) => { const w = p.orderId ? atSale.get(p.orderId) : undefined; return !!w && w.device === p.device && w.at === p.at; };
	let n = 0;
	const lines: BentaLine[] = [
		...[...walkins].sort((a, b) => a.at.localeCompare(b.at) || a.number.localeCompare(b.number)).map((w): BentaLine => ({
			kind: 'walkin', key: w.id, at: w.at, device: w.device, amount: w.total, walkin: w,
			title: `Walk-in ${++n}${w.customer && w.customer !== 'Walk-in' ? ` · ${w.customer}` : ''}`,
			paidAtSale: pays.filter((p) => p.orderId === w.id && folded(p)),
		})),
		...deliveries.map((d): BentaLine => ({ kind: 'delivery', key: d.id, at: d.at, device: d.device, amount: d.total, delivery: d, title: `Pre-order · ${d.customer}` })),
		...pays.filter((p) => !folded(p)).map((p): BentaLine => {
			const credit = !p.orderId && (p.toCredit ?? p.amount) >= p.amount && p.method !== 'credit';
			return { kind: credit ? 'credit' : 'bayad', key: p.id, at: p.at, device: p.device, amount: p.amount, pay: p, title: `${credit ? 'Credit' : 'Bayad'} · ${p.customer}` };
		}),
	];
	return lines.sort((a, b) => a.at.localeCompare(b.at));
}
