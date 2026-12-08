import { balanceSnapshot } from '@/sync/service';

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
