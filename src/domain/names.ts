/** Lowercase, no accents or punctuation, single spaces — the key for matching customer names. */
export function normalizeName(name: string): string {
	return name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9ñ ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

export function levenshtein(a: string, b: string): number {
	if (a === b) return 0;
	let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
	for (let i = 1; i <= a.length; i++) {
		const cur = [i];
		for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
		prev = cur;
	}
	return prev[b.length]!;
}

/** Autocomplete: prefix matches (of the name or any word) first, then fuzzy (Levenshtein ≤ 2). */
export function matchNames<T extends { name_normalized: string }>(query: string, list: T[], limit = 6): T[] {
	const q = normalizeName(query);
	if (!q) return [];
	const prefix = list.filter((c) => c.name_normalized.startsWith(q) || c.name_normalized.split(' ').some((w) => w.startsWith(q)));
	const fuzzy = list.filter((c) => !prefix.includes(c) && (levenshtein(q, c.name_normalized) <= 2 || c.name_normalized.split(' ').some((w) => w.length > 3 && levenshtein(q, w) <= 1)));
	return [...prefix, ...fuzzy].slice(0, limit);
}

/** Pairs of likely duplicates (for merge suggestions). */
export function likelyDuplicates<T extends { id: string; name_normalized: string }>(a: T, list: T[]): T[] {
	return list.filter((c) => c.id !== a.id && levenshtein(a.name_normalized, c.name_normalized) <= 2);
}
