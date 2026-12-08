import { useLiveQuery } from 'drizzle-orm/expo-sqlite';
import { methodLabel, payMethodsQuery } from '../db/repos/payments';

/** Live payment methods: `options` for pickers (not archived), `label` for any stored code. */
export function usePayMethods() {
	const { data } = useLiveQuery(payMethodsQuery());
	const options = data.filter((m) => !m.archived).map((m) => ({ value: m.code, label: m.label }));
	// A Field phone that has not synced since methods became editable still needs something to pick.
	return { all: data, options: options.length ? options : [{ value: 'cash', label: 'Cash' }, { value: 'gcash', label: 'GCash' }], label: (code: string) => methodLabel(code, data) };
}
