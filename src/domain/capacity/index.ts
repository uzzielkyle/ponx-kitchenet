import { peso } from '../money.ts';

export type Resolution = 'replaced' | 'reduced' | 'removed' | null;

export interface CapItem {
	id: string; // menu_item id
	capacity: number | null; // cooked count; null = TBD
	allocated: number; // Σ allocations to Field phones
}

export interface CapLine {
	id: string;
	orderId: string;
	receivedAt: string; // ISO; FCFS key
	menuItemId: string;
	qty: number;
	resolution: Resolution;
	/** For a 'replaced' line: qty moved to its replacement line (caps what this line may still fill). */
	replacedQty?: number;
	/** True for a line created by Replace: filled only from what is left after all original lines. */
	isReplacement?: boolean;
}

export const onlineCap = (i: CapItem) => (i.capacity === null ? null : Math.max(0, i.capacity - i.allocated));

const fcfs = (a: CapLine, b: CapLine) =>
	a.receivedAt.localeCompare(b.receivedAt) || a.orderId.localeCompare(b.orderId) || a.id.localeCompare(b.id);

/**
 * First come, first served fill of online order lines (instructions §5.5).
 * Sorted by (received_at, order id); replacement lines go after all originals so they never take
 * servings from earlier customers. Resolutions already made are kept: removed → 0, replaced → capped.
 * Returns filled qty per line, or null while the item's cooked count is TBD.
 */
export function allocate(items: CapItem[], lines: CapLine[]): Map<string, number | null> {
	const left = new Map(items.map((i) => [i.id, onlineCap(i)]));
	const out = new Map<string, number | null>();
	const order = [...lines.filter((l) => !l.isReplacement).sort(fcfs), ...lines.filter((l) => l.isReplacement).sort(fcfs)];
	for (const l of order) {
		const cap = left.get(l.menuItemId);
		if (cap === undefined || cap === null) { out.set(l.id, null); continue; }
		const want = l.resolution === 'removed' ? 0 : l.resolution === 'replaced' ? Math.max(0, l.qty - (l.replacedQty ?? 0)) : l.qty;
		const got = Math.min(want, cap);
		left.set(l.menuItemId, cap - got);
		out.set(l.id, got);
	}
	return out;
}

/** Lines still waiting for a decision (filled < qty, no resolution), oldest order first. */
export function kulangLines(lines: CapLine[], filled: Map<string, number | null>): (CapLine & { filled: number; short: number })[] {
	return [...lines].sort(fcfs).flatMap((l) => {
		const f = filled.get(l.id);
		if (f === null || f === undefined || l.resolution || f >= l.qty) return [];
		return [{ ...l, filled: f, short: l.qty - f }];
	});
}

/** Total ordered per item before cooking (removed lines excluded). */
export function demand(lines: CapLine[]): Map<string, number> {
	const d = new Map<string, number>();
	for (const l of lines) if (l.resolution !== 'removed') d.set(l.menuItemId, (d.get(l.menuItemId) ?? 0) + l.qty);
	return d;
}

export interface ItemStats { cooked: number | null; allocated: number; ordered: number; filled: number; remaining: number | null }

/** Dashboard per item: cooked / allocated / online ordered / filled / remaining online. */
export function itemStats(items: CapItem[], lines: CapLine[], filled: Map<string, number | null>): Map<string, ItemStats> {
	const out = new Map<string, ItemStats>();
	for (const i of items) {
		const mine = lines.filter((l) => l.menuItemId === i.id);
		const f = mine.reduce((s, l) => s + (filled.get(l.id) ?? 0), 0);
		const cap = onlineCap(i);
		out.set(i.id, {
			cooked: i.capacity, allocated: i.allocated, ordered: mine.reduce((s, l) => s + (l.resolution === 'removed' ? 0 : l.qty), 0),
			filled: f, remaining: cap === null ? null : cap - f,
		});
	}
	return out;
}

export interface AltCandidate { id: string; name: string; price: number; categoryId: string; isBestSeller: boolean; remaining: number }

/**
 * Replacement suggestions for a short line, best first:
 * same category → enough remaining → price within ±20% → best seller → closest price.
 */
export function suggestReplacements(short: { menuItemId: string; price: number; categoryId: string; need: number }, candidates: AltCandidate[], limit = 3): AltCandidate[] {
	const within = (p: number) => Math.abs(p - short.price) <= short.price * 0.2;
	const key = (c: AltCandidate) => [
		c.categoryId === short.categoryId ? 0 : 1,
		c.remaining >= short.need ? 0 : 1,
		within(c.price) ? 0 : 1,
		c.isBestSeller ? 0 : 1,
		Math.abs(c.price - short.price),
	];
	return candidates
		.filter((c) => c.id !== short.menuItemId && c.remaining > 0)
		.map((c) => ({ c, k: key(c) }))
		.sort((a, b) => { for (let i = 0; i < a.k.length; i++) if (a.k[i] !== b.k[i]) return a.k[i]! - b.k[i]!; return a.c.name.localeCompare(b.c.name); })
		.slice(0, limit)
		.map((x) => x.c);
}

export function kulangMessage(name: string, dish: string, alt?: { name: string; price: number }): string {
	const who = name.trim() || 'po';
	return alt
		? `Hi ${who}! Sorry po, ubos na ang ${dish}. Pwede po palitan ng ${alt.name} (${peso(alt.price)})?`
		: `Hi ${who}! Sorry po, ubos na ang ${dish}.`;
}
