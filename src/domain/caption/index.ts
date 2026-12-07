import { peso, weekday } from '../money.ts';

export interface CaptionItem {
	id: string;
	name: string;
	price: number; // centavos
	categoryName: string;
	categoryOrder: number;
	isBestSeller: boolean;
	isHighlight: boolean;
}

/** Editable Taglish template. Placeholders: {weekday} {date} {business} {cutoff} / {name} {star} {price}. */
export interface CaptionTemplate {
	header: string;
	item: string;
	footer: string;
}

export const DEFAULT_TEMPLATE: CaptionTemplate = {
	header: 'Good morning po! ☀️ Menu natin for {weekday}, {date} 🍽️',
	item: ' • {name}{star} – {price}',
	footer: 'Delivery: {weekday}, {date}\nOrder na po, PM lang! Salamat po 💜 — {business}',
};

export interface CaptionInput {
	deliveryDate: string; // YYYY-MM-DD
	items: CaptionItem[];
	template?: CaptionTemplate;
	showPrice?: boolean;
	business: string;
	cutoff?: string;
}

export function fill(tpl: string, vars: Record<string, string>): string {
	return tpl.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m);
}

/** "December 8" in Manila time. */
export function longDate(iso: string): string {
	return new Date(iso + 'T12:00:00+08:00').toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'Asia/Manila' });
}

/** Category order, best sellers first, then name — same order as the collage. */
export function sortForMenu<T extends CaptionItem>(items: T[]): T[] {
	return [...items].sort((a, b) =>
		a.categoryOrder - b.categoryOrder || Number(b.isBestSeller) - Number(a.isBestSeller) || a.name.localeCompare(b.name));
}

export function buildCaption(input: CaptionInput): string {
	const tpl = input.template ?? DEFAULT_TEMPLATE;
	const showPrice = input.showPrice ?? true;
	const vars = { weekday: weekday(input.deliveryDate), date: longDate(input.deliveryDate), business: input.business, cutoff: input.cutoff ?? '' };
	const line = (i: CaptionItem) => {
		const l = fill(tpl.item, { name: i.name, star: i.isBestSeller ? ' ★' : '', price: peso(i.price) });
		return showPrice ? l : l.replace(/\s*[–-]\s*₱[\d,.]+/, '');
	};
	const out = [fill(tpl.header, vars), ''];
	const highlights = input.items.filter((i) => i.isHighlight);
	if (highlights.length) out.push(`⭐ Highlights: ${highlights.map((i) => i.name).join(', ')}`, '');
	let cat = '';
	for (const i of sortForMenu(input.items)) {
		if (i.categoryName !== cat) {
			if (cat) out.push('');
			cat = i.categoryName;
			out.push(cat.toUpperCase());
		}
		out.push(line(i));
	}
	out.push('', fill(tpl.footer, vars));
	return out.join('\n');
}

/** One full caption plus one per collage page (each page lists only its own items). */
export function buildCaptions(input: CaptionInput, pageItemIds: string[][]): { full: string; pages: string[] } {
	const byId = new Map(input.items.map((i) => [i.id, i]));
	return {
		full: buildCaption(input),
		pages: pageItemIds.map((ids) => buildCaption({ ...input, items: ids.map((id) => byId.get(id)).filter((i): i is CaptionItem => !!i) })),
	};
}
