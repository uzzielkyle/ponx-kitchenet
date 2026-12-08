/** One part of a split bayad: method code and amount in centavos. */
export interface SplitLine { method: string; amount: number }

/**
 * Starting lines for paying `due` (decided 2026-12-08): credit first, as much as it covers, so credit alone
 * fully pays when it can; whatever is left goes on `rest` (e.g. cash).
 */
export function splitPrefill(due: number, creditLeft: number, rest: string): SplitLine[] {
	const credit = Math.max(0, Math.min(due, creditLeft));
	const left = Math.max(0, due - credit);
	return [...(credit ? [{ method: 'credit', amount: credit }] : []), ...(left || !credit ? [{ method: rest, amount: left }] : [])];
}

/** Why a split cannot be saved, or null. Credit cannot exceed what is left of it, nor go beyond the due (it is not new money). */
export function splitProblem(lines: SplitLine[], creditLeft: number, due: number | null): string | null {
	if (lines.some((l) => !Number.isInteger(l.amount) || l.amount < 0)) return 'Check the amounts';
	if (!lines.some((l) => l.amount > 0)) return 'Enter the amount paid';
	const credit = lines.filter((l) => l.method === 'credit').reduce((t, l) => t + l.amount, 0);
	if (credit > creditLeft) return 'Not that much credit is left';
	if (credit && due !== null && credit > due) return 'Credit can only cover what is due';
	return null;
}
