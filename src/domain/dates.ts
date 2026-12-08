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

/** ISO instant → "YYYY-MM-DD HH:MM" in Manila (for editing received-at). */
export function toManilaInput(iso: string): string {
	const d = new Date(Date.parse(iso) + 8 * 3_600_000);
	return d.toISOString().slice(0, 16).replace('T', ' ');
}

/** ISO instant → "4:35 PM" in Manila (12-hour, decided 2026-12-08). */
export function clock(iso: string): string {
	const [h, m] = toManilaInput(iso).slice(11).split(':').map(Number) as [number, number];
	return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/** ISO instant → "2026-12-08 4:35 PM" in Manila: what screens show and date fields start with. */
export function when(iso: string): string {
	return `${toManilaInput(iso).slice(0, 10)} ${clock(iso)}`;
}

/** "YYYY-MM-DD h:mm AM/PM" (or 24-hour "HH:MM") Manila → ISO instant; null if malformed. */
export function fromManilaInput(s: string): string | null {
	const m = /^(\d{4}-\d{2}-\d{2})[ T](\d{1,2}):(\d{2})\s*([AaPp][Mm])?$/.exec(s.trim());
	if (!m || Number(m[3]) > 59) return null;
	let h = Number(m[2]);
	if (m[4]) {
		if (h < 1 || h > 12) return null;
		h = (h % 12) + (m[4].toUpperCase() === 'PM' ? 12 : 0);
	} else if (h > 23) return null;
	const t = Date.parse(`${m[1]}T${String(h).padStart(2, '0')}:${m[3]}:00+08:00`);
	return Number.isNaN(t) ? null : new Date(t).toISOString();
}

/** Monday of the week containing `iso` (weeks run Mon–Sun). */
export function weekStart(iso: string): string {
	const dow = new Date(iso + 'T00:00:00Z').getUTCDay(); // 0 = Sun
	return addDays(iso, -((dow + 6) % 7));
}

/** Why a menu cannot be deleted, or null if it can (decided 2026-12-08): past never; today only a draft with no orders; future always (its orders get cancelled). */
export function menuDeleteBlock(m: { delivery_date: string; status: string }, today: string, orderCount: number): string | null {
	if (m.delivery_date < today) return 'Past menus stay for the records.';
	if (m.delivery_date === today && (orderCount > 0 || m.status !== 'draft')) return 'Today’s menu is already posted or has orders. End the day instead.';
	return null;
}

/** The active menu (decided 2026-12-08): today's if it exists and is not ended, else the next upcoming one. Only it takes new orders and prepared counts. */
export function activeMenu<M extends { delivery_date: string; status: string }>(menus: M[], today: string): M | undefined {
	return menus.filter((m) => m.delivery_date >= today && m.status !== 'closed').sort((a, b) => a.delivery_date.localeCompare(b.delivery_date))[0];
}

/** Calendar month as weeks (Sunday first) of ISO dates; null pads the first and last week. */
export function monthGrid(year: number, month: number): (string | null)[][] {
	const pad = (n: number) => String(n).padStart(2, '0');
	const first = new Date(Date.UTC(year, month - 1, 1));
	const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
	const cells: (string | null)[] = [...Array(first.getUTCDay()).fill(null), ...Array.from({ length: days }, (_, i) => `${year}-${pad(month)}-${pad(i + 1)}`)];
	while (cells.length % 7) cells.push(null);
	return Array.from({ length: cells.length / 7 }, (_, w) => cells.slice(w * 7, w * 7 + 7));
}
