import { eq } from 'drizzle-orm';
import { db } from '../db/client';
import { orders, payments } from '../db/schema';
import { orderLinesWithNames } from '../db/repos/orders';
import { photoUri } from '../platform/photos';
import { allSettings } from '../db/repos/settings';
import { balanceBefore, lineCharge, type CustomerLedger } from '../domain/ledger/index.ts';
import { toManilaInput } from '../domain/dates.ts';
import { methodLabel, payMethodsQuery } from '../db/repos/payments';
import { loadSkia } from '../platform/skia';
import { shareBytes } from '../platform/share';
import type { ReceiptData } from '../render/receipt';

function shell() {
	const s = allSettings();
	return { business: s.business_name ?? "Ponx's KitcheNet", contact: s.contact_no ?? '', logo: photoUri(s.logo_path || null) };
}

function slipLines(orderId: string) {
	return orderLinesWithNames(orderId)
		.filter((r) => lineCharge(r.line) > 0)
		.map((r) => ({ qty: r.line.filled_qty ?? r.line.qty, name: r.name, amount: lineCharge(r.line) }));
}

/** Order Slip: lines, total, previous balance, amount due. */
export function orderSlip(orderId: string, customer: string, ledger: CustomerLedger | undefined): ReceiptData {
	const o = db.select().from(orders).where(eq(orders.id, orderId)).get();
	if (!o) throw new Error('Order not found');
	const lines = slipLines(orderId);
	const total = lines.reduce((s, l) => s + l.amount, 0);
	const prev = balanceBefore(ledger, o.number);
	return { kind: 'slip', number: o.number, date: toManilaInput(o.received_at), customer, ...shell(), lines, total, previousBalance: prev, payments: [], remaining: prev + total };
}

/** Acknowledgment Receipt: balance before, this payment, remaining balance or credit. */
export function paymentReceipt(paymentId: string, customer: string, ledger: CustomerLedger | undefined): ReceiptData {
	const p = db.select().from(payments).where(eq(payments.id, paymentId)).get();
	if (!p) throw new Error('Payment not found');
	const i = ledger?.timeline.findIndex((e) => e.kind === 'payment' && e.ref === p.number) ?? -1;
	const after = i >= 0 ? ledger!.timeline[i]!.running : -p.amount;
	const lines = p.order_id ? slipLines(p.order_id) : [];
	const method = methodLabel(p.method, payMethodsQuery().all());
	return {
		kind: 'ack', number: p.number, date: toManilaInput(p.paid_at), customer, ...shell(), lines, total: lines.reduce((s, l) => s + l.amount, 0),
		// Credit used is not new money: the balance does not move.
		...(p.method === 'credit'
			? { previousBalance: ledger?.balance ?? 0, payments: [{ label: 'Paid from credit', amount: p.amount }], remaining: ledger?.balance ?? 0 }
			: { previousBalance: after + p.amount, payments: [{ label: `Bayad · ${method}${p.reference ? ` · ${p.reference}` : ''}`, amount: p.amount }], remaining: after }),
	};
}

export async function shareReceipt(d: ReceiptData): Promise<void> {
	await loadSkia();
	const { renderReceipt } = await import('../render/receipt');
	const img = await renderReceipt(d);
	await shareBytes(`${d.kind === 'slip' ? 'order-slip' : 'receipt'}-${d.number}.png`, img.png, 'image/png');
}
