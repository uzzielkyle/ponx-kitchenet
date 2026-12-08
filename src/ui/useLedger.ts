import { useMemo } from 'react';
import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { deliveryEventsQuery } from '../db/repos/field';
import { allCustomersQuery, ledgerOrderRowsQuery, toLedgerInput } from '../db/repos/ledger';
import { correctionsQuery, paymentsQuery } from '../db/repos/payments';
import { buildLedgers } from '../domain/ledger/index.ts';

/** Live ledgers for every customer, recomputed whenever orders, payments or corrections change. */
export function useLedger() {
	const { data: rows } = useLiveQuery(ledgerOrderRowsQuery());
	const { data: pays } = useLiveQuery(paymentsQuery());
	const { data: corr } = useLiveQuery(correctionsQuery());
	const { data: cust } = useLiveQuery(allCustomersQuery());
	const { data: events } = useLiveQuery(deliveryEventsQuery());
	return useMemo(() => {
		const input = toLedgerInput(rows, pays.map((p) => p.payment), corr, cust, new Set(events.map((e) => e.order_id)));
		const menuOf = new Map(rows.map((r) => [r.order.id, r.order.menu_id]));
		return { ledgers: buildLedgers(input), menuOf, customers: new Map(cust.map((c) => [c.id, c])), payments: pays, corrections: corr, input };
	}, [rows, pays, corr, cust, events]);
}
