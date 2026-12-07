/** Parses a typed peso amount ("1,250", "99.50", "₱120") into centavos; null if invalid. */
export function parsePeso(input: string): number | null {
	const s = input.replace(/[₱,\s]/g, '');
	if (!/^\d+(\.\d{1,2})?$/.test(s)) return null;
	const [whole, frac = ''] = s.split('.');
	return Number(whole) * 100 + Number(frac.padEnd(2, '0'));
}

export const centavosToInput = (c: number) => (c % 100 ? (c / 100).toFixed(2) : String(c / 100));
