import { useEffect, useState } from 'react';
import { addDatabaseChangeListener } from 'expo-sqlite';

/**
 * Live query: re-runs on ANY table change. drizzle's useLiveQuery only watches the FROM table, so a join
 * (orders + order_lines) went stale when only the lines changed. Changes are batched, so a sync's many writes re-run it once.
 */
export function useLiveQuery<Q extends PromiseLike<unknown>>(query: Q, deps: unknown[] = []): { data: Awaited<Q> } {
	const [data, setData] = useState<Awaited<Q>>([] as Awaited<Q>);
	useEffect(() => {
		let alive = true;
		let timer: ReturnType<typeof setTimeout> | undefined;
		const run = () => { query.then((d) => { if (alive) setData(d as Awaited<Q>); }, (e: unknown) => console.warn('live query failed', e)); };
		run();
		const sub = addDatabaseChangeListener(() => { clearTimeout(timer); timer = setTimeout(run, 30); });
		return () => { alive = false; clearTimeout(timer); sub.remove(); };
	}, deps); // eslint-disable-line react-hooks/exhaustive-deps
	return { data };
}
