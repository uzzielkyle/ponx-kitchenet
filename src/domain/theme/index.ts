/**
 * Collage occasions (decided 2026-12-08): auto-picked from the delivery date, changeable per post.
 * Birthday, wedding, vacation and back-to-school have no fixed date: manual only.
 */
export const THEME_IDS = [
	'plain', 'christmas', 'newyear', 'cny', 'valentines', 'holyweek', 'summer', 'mothers', 'fathers',
	'independence', 'school', 'vacation', 'undas', 'birthday', 'wedding',
] as const;
export type ThemeId = (typeof THEME_IDS)[number];

export const THEME_NAMES: Record<ThemeId, string> = {
	plain: 'Everyday', christmas: 'Christmas', newyear: 'New Year', cny: 'Chinese New Year', valentines: "Valentine's",
	holyweek: 'Holy Week', summer: 'Summer', mothers: "Mother's Day", fathers: "Father's Day", independence: 'Independence Day',
	school: 'Back to school', vacation: 'Vacation', undas: 'Undas', birthday: 'Birthday', wedding: 'Wedding',
};

/** Everyday backgrounds (used with the 'plain' theme). */
/** Everyday backgrounds (decided 2026-12-08): solid colors only, no doodles or decorations; plum + gold is the default. */
export const PATTERNS = ['plum', 'aubergine', 'charcoal', 'none'] as const;
export type Pattern = (typeof PATTERNS)[number];
export const DEFAULT_PATTERN: Pattern = 'plum';
/** A saved background that no longer exists (doodles, banig, wash) falls back to the default. */
export const asPattern = (v: string | null | undefined): Pattern => ((PATTERNS as readonly string[]).includes(v ?? '') ? v as Pattern : DEFAULT_PATTERN);
export const PATTERN_NAMES: Record<Pattern, string> = {
	plum: 'Plum & gold', aubergine: 'Aubergine & lilac', charcoal: 'Charcoal & violet', none: 'Plain white',
};

// Lunar New Year day; shortcut: table ends 2035, extend it then.
const CNY: Record<number, string> = {
	2026: '02-17', 2027: '02-06', 2028: '01-26', 2029: '02-13', 2030: '02-03',
	2031: '01-23', 2032: '02-11', 2033: '01-31', 2034: '02-19', 2035: '02-08',
};

const day = (iso: string) => Date.parse(iso + 'T00:00:00Z');
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const plus = (d: string, n: number) => iso(day(d) + n * 86_400_000);
const pad = (n: number) => String(n).padStart(2, '0');

/** Easter Sunday (Gregorian, anonymous algorithm). */
export function easter(y: number): string {
	const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
	const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
	const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
	const month = Math.floor((h + l - 7 * m + 114) / 31), dd = ((h + l - 7 * m + 114) % 31) + 1;
	return `${y}-${pad(month)}-${pad(dd)}`;
}

/** n-th Sunday of a month (n from 1). */
function nthSunday(y: number, month: number, n: number): string {
	const first = `${y}-${pad(month)}-01`;
	const dow = new Date(day(first)).getUTCDay();
	return plus(first, ((7 - dow) % 7) + 7 * (n - 1));
}

/** Theme for a delivery date (YYYY-MM-DD). Specific days win over the summer season. */
export function themeForDate(date: string): ThemeId {
	const y = Number(date.slice(0, 4));
	const md = date.slice(5);
	const within = (from: string, to: string) => date >= from && date <= to;
	if (within(`${y}-12-01`, `${y}-12-25`)) return 'christmas';
	if (md >= '12-26' || md <= '01-02') return 'newyear';
	const cny = CNY[y];
	if (cny && within(plus(`${y}-${cny}`, -3), plus(`${y}-${cny}`, 2))) return 'cny';
	if (within(`${y}-02-07`, `${y}-02-14`)) return 'valentines';
	const e = easter(y);
	if (within(plus(e, -7), e)) return 'holyweek';
	const mom = nthSunday(y, 5, 2);
	if (within(plus(mom, -6), mom)) return 'mothers';
	const dad = nthSunday(y, 6, 3);
	if (within(plus(dad, -6), dad)) return 'fathers';
	if (within(`${y}-06-08`, `${y}-06-12`)) return 'independence';
	if (within(`${y}-10-28`, `${y}-11-02`)) return 'undas';
	if (within(`${y}-03-20`, `${y}-05-31`)) return 'summer';
	return 'plain';
}
