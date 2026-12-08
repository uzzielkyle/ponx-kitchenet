import { peso, weekday } from '../money.ts';
import type { ThemeId } from '../theme/index.ts';

export interface CaptionItem {
	id: string;
	name: string;
	price: number; // centavos
	categoryName: string;
	categoryOrder: number;
	isBestSeller: boolean;
	isHighlight: boolean;
}

/** Editable Taglish template. Placeholders: {weekday} {date} {business} / {name} {star} {price}. */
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
	occasion?: ThemeId; // adds a greeting line on top (decided 2026-12-08)
}

/** Taglish greeting per occasion, above the template's header. Everyday has none. */
export const OCCASION_GREETING: Record<ThemeId, string> = {
	plain: '',
	christmas: '🎄 Maligayang Pasko po! Pang-Noche Buena na, kami na ang bahala 🎁',
	newyear: '🎆 Happy New Year po! Salubungin ang bagong taon nang busog 🥂',
	cny: '🧧 Kung Hei Fat Choi po! Swertehin at busugin ang bagong taon 🍊',
	valentines: "💘 Happy Valentine's po! Share the love, share the ulam 💕",
	holyweek: '🙏 Ngayong Semana Santa, kami na po ang magluluto para sa pamilya.',
	summer: '☀️ Summer na po! Pang-salo-salo at pampalamig, ready na 🍹',
	mothers: "💐 Happy Mother's Day po sa lahat ng nanay! Treat n'yo si Mama 💜",
	fathers: "👔 Happy Father's Day po! Para kay Papa, ang paborito niyang ulam 🍽️",
	independence: '🇵🇭 Maligayang Araw ng Kalayaan po! Lutong Pinoy para sa lahat.',
	school: '🎒 Back to school na po! Baon-ready na ulam para sa mga estudyante ✏️',
	vacation: '🏖️ Bakasyon mode po! Hindi na kailangang magluto, kami na 🌴',
	undas: '🕯️ Ngayong Undas, sabay-sabay po tayong mag-alala at magsalo-salo.',
	birthday: '🎂 May birthday po? Pang-handaan na ulam, kami na ang bahala 🎉',
	wedding: '💍 Para sa kasalan at salo-salo, handa po kami 🥂',
};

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
	const vars = { weekday: weekday(input.deliveryDate), date: longDate(input.deliveryDate), business: input.business };
	const line = (i: CaptionItem) => {
		const l = fill(tpl.item, { name: i.name, star: i.isBestSeller ? ' ★' : '', price: peso(i.price) });
		return showPrice ? l : l.replace(/\s*[–-]\s*₱[\d,.]+/, '');
	};
	const greeting = input.occasion ? OCCASION_GREETING[input.occasion] : '';
	const out = [...(greeting ? [greeting] : []), fill(tpl.header, vars), ''];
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
