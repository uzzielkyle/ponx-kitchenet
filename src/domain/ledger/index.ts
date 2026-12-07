/** What a line charges: filled qty once cooked counts are set, else the ordered qty (expected charge). */
export const lineCharge = (l: { qty: number; filled_qty: number | null; unit_price: number }) => (l.filled_qty ?? l.qty) * l.unit_price;

export const hasKulang = (lines: { qty: number; filled_qty: number | null; resolution: string | null }[]) =>
	lines.some((l) => l.filled_qty !== null && l.filled_qty < l.qty && !l.resolution);
