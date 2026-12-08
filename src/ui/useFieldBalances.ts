import { balanceSnapshot } from '@/sync/service';
import { useLiveQuery } from './useLive';
import { useField } from './useField';
import { allOrderRowsQuery, deliveryEventsQuery } from '@/db/repos/field';
import { lineCharge } from '@/domain/ledger';

type Pay = { payment: { customer_id: string; seq: number; amount: number; method: string } };

/**
 * Field balances: Main's balance at the last sync, minus money this phone collected since.
 * Credit used on this phone is not money (it moves credit to an order), so it only lowers the credit left.
 */
export function fieldBalances(pays: Pay[]) {
	const snap = balanceSnapshot();
	const since = (cid: string, credit: boolean) => pays
		.filter((p) => p.payment.customer_id === cid && p.payment.seq > snap.mainAck && (p.payment.method === 'credit') === credit)
		.reduce((t, p) => t + p.payment.amount, 0);
	const prev = (cid: string | null) => (cid ? (snap.balances[cid] ?? 0) - since(cid, false) : 0);
	const creditLeft = (cid: string | null) => (cid ? Math.max(0, -prev(cid) - since(cid, true)) : 0);
	return { snap, prev, creditLeft };
}

/**
 * Field customer balance (decided 2026-12-08): Main's balance at the last sync, plus what this phone handed over since
 * (its walk-in sales and the pre-orders it delivered, both unknown to Main until the next sync), minus money collected here.
 */
export function useFieldCustomerBalances() {
	const { fieldId, pays } = useField();
	const { data: rows } = useLiveQuery(allOrderRowsQuery());
	const { data: events } = useLiveQuery(deliveryEventsQuery());
	const { snap, prev } = fieldBalances(pays);
	const deliveredHere = new Set(events.filter((e) => e.field_id === fieldId && e.seq > snap.mainAck).map((e) => e.order_id));
	const owedHere = new Map<string, number>();
	for (const r of rows) {
		const o = r.order;
		if (!r.line || !o.customer_id || o.status === 'cancelled') continue;
		const newSale = o.source === 'walkin' && o.origin_device_id === fieldId && o.seq > snap.mainAck;
		if (!newSale && !deliveredHere.has(o.id)) continue;
		owedHere.set(o.customer_id, (owedHere.get(o.customer_id) ?? 0) + lineCharge(r.line));
	}
	return { snap, balance: (cid: string) => prev(cid) + (owedHere.get(cid) ?? 0) };
}
