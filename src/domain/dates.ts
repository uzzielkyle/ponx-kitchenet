/** Today as YYYY-MM-DD in Manila time (device clock). */
export function todayManila(now: Date = new Date()): string {
	return now.toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
}

export function addDays(iso: string, n: number): string {
	const d = new Date(iso + 'T00:00:00Z');
	d.setUTCDate(d.getUTCDate() + n);
	return d.toISOString().slice(0, 10);
}

export function daysBetween(fromIso: string, toIso: string): number {
	return Math.round((Date.parse(toIso.slice(0, 10) + 'T00:00:00Z') - Date.parse(fromIso.slice(0, 10) + 'T00:00:00Z')) / 86_400_000);
}
