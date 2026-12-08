/**
 * Collage layout engine — pure and deterministic.
 *
 * Model (food-first, decided 2026-12-08):
 *  - Page 1 may have a full-width HERO BAND on top with 1–3 highlighted dishes side by side.
 *  - The rest is SECTIONS with headings (Ulam, Rice Meals, Dessert…), tiles under each.
 *  - Tile size depends on the category tier: 'main' targets big tiles, 'side' small tiles.
 *    Tiles may shrink (down to MIN_TILE) so more fits on one image.
 *  - Sections are never cut unless one section alone cannot fit a full page.
 *
 * Splitting into posts = DP over section boundaries minimizing
 *   pageWeight * pages + shrink penalty + imbalance.
 * Two variants: 'compact' (fewest posts) and 'roomy' (bigger tiles, may add a post).
 */

export type Aspect = '1:1' | '3:4';
export type Tier = 'main' | 'side';
export type VariantId = 'compact' | 'roomy';
/** Collage layouts (decided 2026-12-08). */
export const LAYOUT_STYLES = ['classic', 'classicPhoto', 'classicFeature', 'classicSplit', 'classicStrip', 'classicPhotoBg', 'hero', 'grid', 'bento', 'magazine', 'board', 'mixed', 'text'] as const;
export type LayoutStyle = (typeof LAYOUT_STYLES)[number];
export const LAYOUT_NAMES: Record<LayoutStyle, string> = {
	classic: 'Classic menu', classicPhoto: 'Classic with photos', classicFeature: 'Featured dish + list', classicSplit: 'Split: photo | list',
	classicStrip: 'Photo strip + list', classicPhotoBg: 'Photo background', hero: 'Hero + grid', grid: 'Even grid', bento: 'Bento', magazine: 'Magazine', board: 'Menu board', mixed: 'Few photos + list', text: 'Text only',
};

/** Classic layouts share the centred header, gold section names and price-tag rows. */
export const isClassic = (s?: LayoutStyle) => !!s?.startsWith('classic');

export interface LayoutItem {
	id: string;
	name: string;
	price: number; // centavos
	categoryId: string;
	categoryName: string;
	categoryOrder: number;
	tier: Tier;
	isHighlight: boolean;
	isBestSeller: boolean;
	showInCollage: boolean;
	hasPhoto?: boolean; // 'mixed' picks dishes with photos for its strip
}

export interface Rect { x: number; y: number; w: number; h: number }
/** size: highlight = band photo; regular = photo tile (labelled below); overlay = photo tile with the name on it; row = list line (photo may be null). */
export interface Tile { item: LayoutItem; rect: Rect; photo: Rect | null; size: 'highlight' | 'regular' | 'overlay' | 'row' }
export interface SectionBlock { title: string; heading: Rect; tiles: Tile[] }
export interface Page {
	style: LayoutStyle;
	index: number;
	total: number;
	header: Rect;
	footer: Rect;
	highlights: Tile[];
	sections: SectionBlock[];
}
export interface Variant { id: VariantId; style: LayoutStyle; pages: Page[] }

export const CANVAS = { width: 1080, margin: 48, gutter: 20, headingH: 52, sectionGap: 24 } as const;
export const TARGET_TILE: Record<Tier, number> = { main: 270, side: 200 };
export const MIN_TILE = 150;
export const MAX_HIGHLIGHTS = 3;

export function canvasHeight(aspect: Aspect): number {
	return aspect === '1:1' ? 1080 : 1440;
}

/** Name label height under a photo (the price sits on the photo as a tag). */
export function labelHeight(tileW: number): number {
	return Math.max(52, Math.round(tileW * 0.24));
}

/** Hero band heights tried, as a share of the body (largest first): compact takes the largest that keeps posts fewest. */
export const HERO_SHARES = [0.42, 0.34, 0.26, 0.22] as const;

interface Frame { W: number; H: number; header: Rect; footer: Rect; body: Rect }

export function frameFor(aspect: Aspect, style?: LayoutStyle, showHeader = true): Frame {
	const { width: W, margin, gutter } = CANVAS;
	const H = canvasHeight(aspect);
	// FB crops 3:4 to 4:5 in the feed → keep content out of top/bottom 5%.
	const inset = aspect === '3:4' ? Math.max(margin, Math.round(H * 0.05)) : margin;
	const headerH = showHeader ? Math.round(H * (isClassic(style) ? 0.21 : 0.13)) : 0; // classic: centred title block
	const footerH = Math.round(H * 0.06);
	const header = { x: margin, y: inset, w: W - 2 * margin, h: headerH };
	const footer = { x: margin, y: H - inset - footerH, w: W - 2 * margin, h: footerH };
	const top = header.y + headerH + (headerH ? gutter : 0);
	const body = { x: margin, y: top, w: W - 2 * margin, h: footer.y - gutter - top };
	return { W, H, header, footer, body };
}

// ---------- sections ----------

/** headH: room for the section title (0 when titles are hidden). */
interface Section { title: string; tier: Tier; items: LayoutItem[]; headH: number }

/** Post switches (decided 2026-12-08), all on by default. */
export interface LayoutOpts { group: boolean; titles: boolean; header: boolean }
export const DEFAULT_OPTS: LayoutOpts = { group: true, titles: true, header: true };

const byName = (a: LayoutItem, b: LayoutItem) =>
	Number(b.isBestSeller) - Number(a.isBestSeller) || a.name.localeCompare(b.name);

export function pickHighlights(items: LayoutItem[]): LayoutItem[] {
	return items.filter((i) => i.showInCollage && i.isHighlight).sort(byName).slice(0, MAX_HIGHLIGHTS);
}

function buildSections(items: LayoutItem[], exclude: Set<string>, o: LayoutOpts): Section[] {
	const shown = items.filter((it) => it.showInCollage && !exclude.has(it.id));
	// Not grouped: one list, best sellers first, then by name.
	if (!o.group) return shown.length ? [{ title: '', tier: 'main', headH: 0, items: [...shown].sort((a, b) => Number(b.isBestSeller) - Number(a.isBestSeller) || byName(a, b)) }] : [];
	const headH = o.titles ? CANVAS.headingH : 0;
	const map = new Map<string, Omit<Section, 'headH'> & { order: number }>();
	for (const it of shown) {
		let s = map.get(it.categoryId);
		if (!s) {
			s = { title: it.categoryName, tier: it.tier, items: [], order: it.categoryOrder };
			map.set(it.categoryId, s);
		}
		s.items.push(it);
	}
	const sorted = [...map.values()]
		.sort((a, b) => a.order - b.order)
		.map(({ title, tier, items }) => ({ title, tier, headH, items: items.sort(byName) }));
	// Neighbouring side sections share one block ("Dessert · Drinks"), so small sections don't each take a row.
	const out: Section[] = [];
	for (const sec of sorted) {
		const prev = out[out.length - 1];
		if (prev && prev.tier === 'side' && sec.tier === 'side') out[out.length - 1] = { title: `${prev.title} · ${sec.title}`, tier: 'side', headH, items: [...prev.items, ...sec.items] };
		else out.push(sec);
	}
	return out;
}

// ---------- fitting one page ----------

/** One way to lay out a section: its height, how much it shrank, and where its tiles go. */
interface SectionFit { height: number; penalty: number; place: (items: LayoutItem[], x: number, y: number, w: number) => Tile[] }

interface GridOpts { target: Record<Tier, number>; min: number; label: (tileW: number) => number; feature: 'none' | 'bento' | 'wide'; size: 'regular' | 'overlay' }

function colOptions(target: number, min: number, panelW: number): { cols: number; tileW: number }[] {
	const g = CANVAS.gutter;
	const out: { cols: number; tileW: number }[] = [];
	// Start at the column count whose tile is ≤ 125% of target, then shrink.
	let cols = Math.max(1, Math.ceil((panelW + g) / (target * 1.25 + g)));
	for (; ; cols++) {
		const tileW = (panelW - g * (cols - 1)) / cols;
		if (tileW < min) break;
		out.push({ cols, tileW });
	}
	// Whole-column steps stop above the minimum (e.g. 181px); last resort: exactly the minimum, rows centered.
	const last = out[out.length - 1];
	if (!last || last.tileW > min + 1) out.push({ cols: Math.max(1, Math.floor((panelW + g) / (min + g))), tileW: min });
	return out;
}

/** Photo grid. 'bento': the first dish spans 2×2; 'wide': the first dish spans 2 columns. */
function gridFits(sec: Section, panelW: number, o: GridOpts): SectionFit[] {
	const g = CANVAS.gutter;
	const target = o.target[sec.tier];
	const n = sec.items.length;
	return colOptions(target, o.min, panelW).map(({ cols, tileW }) => {
		// The featured (first) dish is 2 columns wide; bento also makes it 2 rows tall.
		const featured = o.feature === 'bento' ? n >= 3 && cols >= 3 : o.feature === 'wide' && n >= 2 && cols >= 2;
		const bh = o.feature === 'bento' ? 2 : 1;
		const extra = featured ? 2 * bh - 1 : 0; // cells it takes beyond one
		const rows = Math.max(featured ? bh : 1, Math.ceil((n + extra) / cols));
		const tileH = tileW + o.label(tileW);
		const height = sec.headH + rows * tileH + (rows - 1) * g;
		const penalty = n * Math.max(0, (target - tileW) / target);
		const place = (items: LayoutItem[], x: number, y: number, w: number): Tile[] => {
			const top = y + sec.headH;
			const cell = (cx: number, cy: number, cw: number, ch: number, x0: number) => {
				const rect = { x: x0 + cx * (tileW + g), y: top + cy * (tileH + g), w: cw * tileW + (cw - 1) * g, h: ch * tileH + (ch - 1) * g };
				return { rect, photo: o.size === 'overlay' ? rect : { x: rect.x, y: rect.y, w: rect.w, h: rect.h - o.label(tileW) } };
			};
			if (!featured) {
				return items.map((item, k) => {
					const row = Math.floor(k / cols);
					return { item, ...cell(k % cols, row, 1, 1, x), size: o.size }; // rows start at the left
				});
			}
			const x0 = x;
			const used = new Set<string>();
			const out: Tile[] = [];
			const bw = 2;
			for (let cy = 0; cy < bh; cy++) for (let cx = 0; cx < bw; cx++) used.add(`${cx},${cy}`);
			out.push({ item: items[0]!, ...cell(0, 0, bw, bh, x0), size: o.size });
			let k = 1;
			for (let cy = 0; k < items.length; cy++) for (let cx = 0; cx < cols && k < items.length; cx++) {
				if (used.has(`${cx},${cy}`)) continue;
				out.push({ item: items[k++]!, ...cell(cx, cy, 1, 1, x0), size: o.size });
			}
			return out;
		};
		return { height, penalty, place };
	});
}

/** List lines in 1 or 2 columns (column-major, like a printed menu). `photo`: a square thumbnail at the left. */
function rowFits(sec: Section, panelW: number, heights: readonly number[], photo: boolean): SectionFit[] {
	const g = CANVAS.gutter;
	const n = sec.items.length;
	const out: SectionFit[] = [];
	for (const cols of n > 3 && panelW / 2 >= (photo ? 420 : 320) ? [1, 2] : [1]) {
		const colW = (panelW - g * 2 * (cols - 1)) / cols;
		for (const rowH of heights) {
			const perCol = Math.ceil(n / cols);
			out.push({
				height: sec.headH + perCol * rowH,
				penalty: n * (heights[0]! - rowH) / heights[0]! + (cols - 1) * 0.3,
				place: (items, x, y) => items.map((item, k) => {
					const col = Math.floor(k / perCol), r = k % perCol;
					const rect = { x: x + col * (colW + g * 2), y: y + sec.headH + r * rowH, w: colW, h: rowH - 8 };
					return { item, rect, photo: photo ? { x: rect.x, y: rect.y, w: rect.h, h: rect.h } : null, size: 'row' as const };
				}),
			});
		}
	}
	return out;
}

const LABELLED: GridOpts = { target: TARGET_TILE, min: MIN_TILE, label: labelHeight, feature: 'none', size: 'regular' };
const BOARD_ROWS = [150, 128, 110, 96, 84] as const;
const TEXT_ROWS = [64, 56, 48, 42, 36] as const;
const CLASSIC_ROWS = [84, 74, 64, 56, 48, 42] as const;
const CLASSIC_PHOTO_ROWS = [150, 128, 112, 96, 84] as const;

/** How each style fits a section; which styles show the page-1 photo band. */
/** side: the band is a left column taking this share of the width (split), instead of a strip on top. */
const MODES: Record<LayoutStyle, { fits: (sec: Section, panelW: number) => SectionFit[]; band: 'highlights' | 'photos' | null; shares: readonly number[]; pair: boolean; side?: number }> = {
	classic: { fits: (s, w) => rowFits(s, w, CLASSIC_ROWS, false), band: null, shares: [], pair: false },
	classicPhoto: { fits: (s, w) => rowFits(s, w, CLASSIC_PHOTO_ROWS, true), band: null, shares: [], pair: false },
	classicFeature: { fits: (s, w) => rowFits(s, w, CLASSIC_ROWS, false), band: 'highlights', shares: [0.42, 0.34, 0.26], pair: false },
	classicSplit: { fits: (s, w) => rowFits(s, w, CLASSIC_ROWS, false), band: 'photos', shares: [1], pair: false, side: 0.42 },
	classicStrip: { fits: (s, w) => rowFits(s, w, CLASSIC_ROWS, false), band: 'photos', shares: [0.26, 0.22, 0.18], pair: false },
	classicPhotoBg: { fits: (s, w) => rowFits(s, w, CLASSIC_ROWS, false), band: null, shares: [], pair: false },
	hero: { fits: (s, w) => gridFits(s, w, LABELLED), band: 'highlights', shares: HERO_SHARES, pair: true },
	grid: { fits: (s, w) => gridFits(s, w, LABELLED), band: null, shares: [], pair: true },
	bento: { fits: (s, w) => gridFits(s, w, { ...LABELLED, feature: 'bento' }), band: null, shares: [], pair: true },
	magazine: { fits: (s, w) => gridFits(s, w, { target: { main: 360, side: 280 }, min: 200, label: () => 0, feature: 'wide', size: 'overlay' }), band: 'highlights', shares: [0.48, 0.4, 0.32, 0.26], pair: true },
	board: { fits: (s, w) => rowFits(s, w, BOARD_ROWS, true), band: null, shares: [], pair: false },
	mixed: { fits: (s, w) => rowFits(s, w, TEXT_ROWS, false), band: 'photos', shares: [0.36, 0.3, 0.24], pair: false },
	text: { fits: (s, w) => rowFits(s, w, TEXT_ROWS, false), band: null, shares: [], pair: false },
};
type Mode = (typeof MODES)[LayoutStyle];

/** A unit is one section, or two small photo-grid sections side by side (so 2-dish sections don't each take a full row). */
type Unit = Section[];
interface UnitFit { height: number; penalty: number; place: (x: number, y: number, w: number) => SectionBlock[] }

const block = (sec: Section, f: SectionFit, x: number, y: number, w: number): SectionBlock =>
	({ title: sec.title, heading: { x, y, w, h: sec.headH }, tiles: f.place(sec.items, x, y, w) });

function unitFits(u: Unit, panelW: number, mode: Mode): UnitFit[] {
	if (u.length === 1) return mode.fits(u[0]!, panelW).map((f) => ({ height: f.height, penalty: f.penalty, place: (x, y, w) => [block(u[0]!, f, x, y, w)] }));
	const [a, b] = u as [Section, Section];
	const gap = CANVAS.gutter * 2;
	const wa = Math.round((panelW - gap) * a.items.length / (a.items.length + b.items.length)), wb = panelW - gap - wa;
	const fa = mode.fits(a, wa), fb = mode.fits(b, wb);
	return Array.from({ length: fa.length && fb.length ? Math.max(fa.length, fb.length) : 0 }, (_, i) => {
		const x1 = fa[Math.min(i, fa.length - 1)]!, x2 = fb[Math.min(i, fb.length - 1)]!;
		return { height: Math.max(x1.height, x2.height), penalty: x1.penalty + x2.penalty, place: (x, y) => [block(a, x1, x, y, wa), block(b, x2, x + wa + gap, y, wb)] };
	});
}

/** Pairs neighbouring small sections (≤ 3 dishes each, ≤ 4 together) for the photo-grid styles. */
function toUnits(sections: Section[], mode: Mode, fullPanel: Rect): Unit[] {
	const out: Unit[] = [];
	for (let i = 0; i < sections.length; i++) {
		const a = sections[i]!, b = sections[i + 1];
		if (mode.pair && b && a.items.length <= 3 && b.items.length <= 3 && a.items.length + b.items.length <= 4 && fitPage([[a, b]], fullPanel, mode)) { out.push([a, b]); i++; }
		else out.push([a]);
	}
	return out;
}

interface PageFit { fits: UnitFit[]; penalty: number; fill: number }

/** Best size combination for these sections in a panel, or null if they cannot fit. */
function fitPage(units: Unit[], panel: Rect, mode: Mode): PageFit | null {
	const options = units.map((u) => unitFits(u, panel.w, mode));
	if (options.some((o) => o.length === 0)) return null;
	let best: PageFit | null = null;
	const pick: UnitFit[] = [];
	const walk = (i: number, h: number, pen: number) => {
		if (h > panel.h) return;
		if (best && pen >= best.penalty) return;
		if (i === options.length) {
			best = { fits: [...pick], penalty: pen, fill: h / panel.h };
			return;
		}
		const gap = i > 0 ? CANVAS.sectionGap : 0;
		for (const o of options[i]) {
			pick.push(o);
			walk(i + 1, h + gap + o.height, pen + o.penalty);
			pick.pop();
		}
	};
	walk(0, 0, 0);
	return best;
}

/** Split a section that cannot fit the (smallest) page panel by itself into even chunks. */
function splitOversized(sections: Section[], fullPanel: Rect, mode: Mode): Section[] {
	const out: Section[] = [];
	for (const s of sections) {
		let parts = 1;
		const chunk = (k: number) => {
			const size = Math.ceil(s.items.length / k);
			return Array.from({ length: k }, (_, i) => ({
				title: i === 0 ? s.title : `${s.title} (cont.)`,
				tier: s.tier,
				headH: s.headH,
				items: s.items.slice(i * size, (i + 1) * size),
			})).filter((c) => c.items.length > 0);
		};
		while (chunk(parts).some((c) => !fitPage([[c]], fullPanel, mode))) parts++;
		out.push(...chunk(parts));
	}
	return out;
}

// ---------- pagination (DP) ----------

interface Plan { pages: { sections: Unit[]; fit: PageFit; panel: Rect }[] }

function paginate(sections: Unit[], firstPanel: Rect, fullPanel: Rect, pageWeight: number, mode: Mode): Plan {
	const n = sections.length;
	// dp[i] = best plan for sections[i..] where page containing sections[i] is NOT the first page.
	const memo = new Map<string, { cost: number; plan: Plan } | null>();
	const solve = (i: number, first: boolean): { cost: number; plan: Plan } | null => {
		if (i === n) return { cost: 0, plan: { pages: [] } };
		const key = `${i}:${first}`;
		if (memo.has(key)) return memo.get(key)!;
		const panel = first ? firstPanel : fullPanel;
		let best: { cost: number; plan: Plan } | null = null;
		for (let j = i + 1; j <= n; j++) {
			const group = sections.slice(i, j);
			const fit = fitPage(group, panel, mode);
			if (!fit) break; // adding more sections only makes it worse
			const rest = solve(j, false);
			if (!rest) continue;
			const emptiness = 1 - fit.fill; // prefer balanced, well-filled pages
			const cost = pageWeight + fit.penalty + emptiness * 0.5 + rest.cost;
			if (!best || cost < best.cost) {
				best = { cost, plan: { pages: [{ sections: group, fit, panel }, ...rest.plan.pages] } };
			}
		}
		memo.set(key, best);
		return best;
	};
	const res = solve(0, true);
	if (!res) throw new Error('layout: could not paginate');
	return res.plan;
}

// ---------- placement ----------

/** Hero band: highlights side by side (or stacked, for split), full-bleed photos (name and price are drawn on the photo). */
function placeHighlights(items: LayoutItem[], band: Rect, stacked = false): Tile[] {
	const g = CANVAS.gutter;
	const n = items.length;
	const w = stacked ? band.w : (band.w - g * (n - 1)) / n;
	const h = stacked ? (band.h - g * (n - 1)) / n : band.h;
	return items.map((item, i) => {
		const rect = stacked ? { x: band.x, y: band.y + i * (h + g), w, h } : { x: band.x + i * (w + g), y: band.y, w, h };
		return { item, rect, photo: rect, size: 'highlight' as const };
	});
}

function placeSections(page: Plan['pages'][number]): SectionBlock[] {
	const { panel, sections, fit } = page;
	const used = fit.fits.reduce((s, f) => s + f.height, 0) + CANVAS.sectionGap * (sections.length - 1);
	// Top-aligned (decided 2026-12-08): leftover space stays at the bottom; a little goes between sections.
	const slack = panel.h - used;
	const extraGap = sections.length > 1 ? Math.min(slack / 2 / (sections.length - 1), 24) : 0;
	let y = panel.y;
	return fit.fits.flatMap((f) => {
		const blocks = f.place(panel.x, y, panel.w);
		y += f.height + CANVAS.sectionGap + extraGap;
		return blocks;
	});
}

// ---------- public API ----------

export function buildVariant(items: LayoutItem[], aspect: Aspect, id: VariantId, style: LayoutStyle = 'hero', o: LayoutOpts = DEFAULT_OPTS): Variant {
	const f = frameFor(aspect, style, o.header);
	const mode = MODES[style];
	// Band dishes: highlights (shown only there), or for 'mixed' up to 4 dishes with photos (still listed below).
	const band = mode.band === 'highlights' ? pickHighlights(items)
		: mode.band === 'photos' ? [...items].filter((i) => i.showInCollage && i.hasPhoto).sort((a, b) => Number(b.isHighlight) - Number(a.isHighlight) || byName(a, b)).slice(0, mode.side ? 3 : 4)
		: [];
	const exclude = new Set(mode.band === 'highlights' ? band.map((h) => h.id) : []);
	const pageWeight = id === 'compact' ? 1e6 : 3;
	// Roomy keeps the biggest band; compact may shrink it when that saves a post.
	const shares = band.length ? (id === 'roomy' ? [mode.shares[0]!] : [...mode.shares]) : [0];
	let best: { rect: Rect; plan: Plan } | null = null;
	for (const share of shares) {
		const gap = CANVAS.gutter * 1.5;
		let rect: Rect, firstPanel: Rect;
		if (mode.side && band.length) { // split: photo column left, list right
			const sideW = Math.round(f.body.w * mode.side);
			rect = { x: f.body.x, y: f.body.y, w: sideW, h: f.body.h };
			firstPanel = { x: f.body.x + sideW + gap, y: f.body.y, w: f.body.w - sideW - gap, h: f.body.h };
		} else {
			const bandH = Math.round(f.body.h * share);
			rect = { x: f.body.x, y: f.body.y, w: f.body.w, h: bandH };
			firstPanel = band.length ? { x: f.body.x, y: f.body.y + bandH + gap, w: f.body.w, h: f.body.h - bandH - gap } : f.body;
		}
		const sections = toUnits(splitOversized(buildSections(items, exclude, o), firstPanel, mode), mode, firstPanel);
		const plan = sections.length ? paginate(sections, firstPanel, f.body, pageWeight, mode) : { pages: [] as Plan['pages'] };
		if (!best || plan.pages.length < best.plan.pages.length) best = { rect, plan };
	}
	const { rect, plan } = best!;

	const total = Math.max(1, plan.pages.length);
	const pages: Page[] = plan.pages.map((p, index) => ({
		style, index, total, header: f.header, footer: f.footer,
		highlights: index === 0 ? placeHighlights(band, rect, !!mode.side) : [],
		sections: placeSections(p),
	}));
	if (pages.length === 0 && band.length) {
		pages.push({ style, index: 0, total: 1, header: f.header, footer: f.footer, highlights: placeHighlights(band, f.body, !!mode.side), sections: [] });
	}
	return { id, style, pages };
}

/** Variants for the picker; identical results are collapsed. */
export function buildVariants(items: LayoutItem[], aspect: Aspect, style: LayoutStyle = 'hero', o: LayoutOpts = DEFAULT_OPTS): Variant[] {
	const compact = buildVariant(items, aspect, 'compact', style, o);
	const roomy = buildVariant(items, aspect, 'roomy', style, o);
	return JSON.stringify(compact.pages) === JSON.stringify(roomy.pages) ? [compact] : [compact, roomy];
}

