import { and, eq, isNull } from 'drizzle-orm';
import { db } from '../client';
import { customers, order_lines, orders } from '../schema';
import { lineCharge, type LCorrection, type LCustomer, type LOrder, type LPayment } from '../../domain/ledger/index.ts';
import type { Payment } from './payments';

/** All customer orders with lines (live query source for the ledger). */
export const ledgerOrderRowsQuery = () =>
	db.select({ order: orders, line: order_lines }).from(orders)
		.leftJoin(order_lines, and(eq(order_lines.order_id, orders.id), isNull(order_lines.deleted_at)))
		.where(isNull(orders.deleted_at));

export const allCustomersQuery = () => db.select().from(customers).where(isNull(customers.deleted_at));

type OrderRows = Awaited<ReturnType<ReturnType<typeof ledgerOrderRowsQuery>['all']>>;
type CustomerRows = Awaited<ReturnType<ReturnType<typeof allCustomersQuery>['all']>>;
type CorrectionRow = { id: string; target_table: string; target_id: string; kind: 'void' | 'adjust' | 'merge' | 'opening'; amount: number | null; into_id: string | null; effective_at: string | null; updated_at: string; reason: string | null };

/** `marked`: order ids a Field phone marked delivered (delivery_events). */
export function toLedgerInput(rows: OrderRows, pays: Payment[], corr: CorrectionRow[], cust: CustomerRows, marked: Set<string>) {
	// A Field change line Mom rejected in Audit does not charge.
	const voidedLines = new Set(corr.filter((c) => c.kind === 'void' && c.target_table === 'order_lines').map((c) => c.target_id));
	const map = new Map<string, LOrder>();
	for (const r of rows) {
		if (!r.order.customer_id) continue;
		let o = map.get(r.order.id);
		if (!o) map.set(r.order.id, (o = { id: r.order.id, customerId: r.order.customer_id, at: r.order.received_at, number: r.order.number, charge: 0, cancelled: r.order.status === 'cancelled', delivered: r.order.status === 'delivered' || marked.has(r.order.id) }));
		if (r.line && !voidedLines.has(r.line.id)) o.charge += lineCharge(r.line);
	}
	return {
		orders: [...map.values()],
		payments: pays.map((p): LPayment => ({ id: p.id, customerId: p.customer_id, orderId: p.order_id, amount: p.amount, at: p.paid_at, number: p.number, method: p.method })),
		corrections: corr.map((c): LCorrection => ({ id: c.id, targetTable: c.target_table, targetId: c.target_id, kind: c.kind, amount: c.amount, intoId: c.into_id, at: c.effective_at ?? c.updated_at, reason: c.reason })),
		customers: cust.map((c): LCustomer => ({ id: c.id, name: c.name, mergedIntoId: c.merged_into_id })),
	};
}
