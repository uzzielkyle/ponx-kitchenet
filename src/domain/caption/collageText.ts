import { fill, longDate } from './index.ts';
import { weekday } from '../money.ts';

/** Editable collage texts. Placeholders: {weekday} {date} {business} {page} {contact}. */
export const COLLAGE_DEFAULTS = {
	title: 'Menu for {weekday}, {date}',
	tagline: 'Lutong bahay, made fresh for you',
	footer: '{page} · {contact}',
} as const;

export interface CollageTextInput {
	deliveryDate: string; // YYYY-MM-DD
	business: string;
	page: string;
	contact: string;
	settings: { title?: string | null; tagline?: string | null; footer?: string | null };
	post?: { title?: string | null; tagline?: string | null };
}

/** Per post > Settings > default. An empty Settings value hides that line; footer separators around empty parts are dropped. */
export function collageText(i: CollageTextInput): { business: string; title: string; tagline: string; footer: string } {
	const vars = { weekday: weekday(i.deliveryDate), date: longDate(i.deliveryDate), business: i.business, page: i.page, contact: i.contact };
	const pick = (post: string | null | undefined, set: string | null | undefined, def: string) => post?.trim() ? post : set ?? def;
	const footer = fill(i.settings.footer ?? COLLAGE_DEFAULTS.footer, vars).split('·').map((x) => x.trim()).filter(Boolean).join(' · ');
	return {
		business: i.business.trim(),
		title: fill(pick(i.post?.title, i.settings.title, COLLAGE_DEFAULTS.title), vars).trim(),
		tagline: fill(pick(i.post?.tagline, i.settings.tagline, COLLAGE_DEFAULTS.tagline), vars).trim(),
		footer,
	};
}
