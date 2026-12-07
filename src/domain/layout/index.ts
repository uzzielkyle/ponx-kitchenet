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
}

export interface Rect { x: number; y: number; w: number; h: number }
export interface Tile { item: LayoutItem; rect: Rect; photo: Rect; size: 'highlight' | 'regular' }
export interface SectionBlock { title: string; heading: Rect; tiles: Tile[] }
export interface Page {
	index: number;
	total: number;
	header: Rect;
	footer: Rect;
	highlights: Tile[];
	sections: SectionBlock[];
}
export interface Variant { id: VariantId; pages: Page[] }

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

export function frameFor(aspect: Aspect): Frame {
	const { width: W, margin, gutter } = CANVAS;
	const H = canvasHeight(aspect);
	// FB crops 3:4 to 4:5 in the feed → keep content out of top/bottom 5%.
	const inset = aspect === '3:4' ? Math.max(margin, Math.round(H * 0.05)) : margin;
	const headerH = Math.round(H * 0.13);
	const footerH = Math.round(H * 0.06);
	const header = { x: margin, y: inset, w: W - 2 * margin, h: headerH };
	const footer = { x: margin, y: H - inset - footerH, w: W - 2 * margin, h: footerH };
	const top = header.y + headerH + gutter;
	const body = { x: margin, y: top, w: W - 2 * margin, h: footer.y - gutter - top };
	return { W, H, header, footer, body };
}

// ---------- sections ----------

interface Section { title: string; tier: Tier; items: LayoutItem[] }

const byName = (a: LayoutItem, b: LayoutItem) =>
	Number(b.isBestSeller) - Number(a.isBestSeller) || a.name.localeCompare(b.name);

export function pickHighlights(items: LayoutItem[]): LayoutItem[] {
	return items.filter((i) => i.showInCollage && i.isHighlight).sort(byName).slice(0, MAX_HIGHLIGHTS);
}

function buildSections(items: LayoutItem[], exclude: Set<string>): Section[] {
	const map = new Map<string, Section & { order: number }>();
	for (const it of items) {
		if (!it.showInCollage || exclude.has(it.id)) continue;
		let s = map.get(it.categoryId);
		if (!s) {
			s = { title: it.categoryName, tier: it.tier, items: [], order: it.categoryOrder };
			map.set(it.categoryId, s);
		}
		s.items.push(it);
	}
	const sorted = [...map.values()]
		.sort((a, b) => a.order - b.order)
		.map(({ title, tier, items }) => ({ title, tier, items: items.sort(byName) }));
	// Neighbouring side sections share one block ("Dessert · Drinks"), so small sections don't each take a row.
	const out: Section[] = [];
	for (const sec of sorted) {
		const prev = out[out.length - 1];
		if (prev && prev.tier === 'side' && sec.tier === 'side') out[out.length - 1] = { title: `${prev.title} · ${sec.title}`, tier: 'side', items: [...prev.items, ...sec.items] };
		else out.push(sec);
	}
	return out;
}

// ---------- fitting one page ----------

interface SectionFit { cols: number; tileW: number; height: number; penalty: number }

function colOptions(tier: Tier, panelW: number): { cols: number; tileW: number }[] {
	const g = CANVAS.gutter;
	const target = TARGET_TILE[tier];
	const out: { cols: number; tileW: number }[] = [];
	// Start at the column count whose tile is ≤ 125% of target, then shrink.
	let cols = Math.max(1, Math.ceil((panelW + g) / (target * 1.25 + g)));
	for (; ; cols++) {
		const tileW = (panelW - g * (cols - 1)) / cols;
		if (tileW < MIN_TILE) break;
		out.push({ cols, tileW });
	}
	// Whole-column steps stop above MIN_TILE (e.g. 181px); last resort: exactly MIN_TILE, row centered.
	const last = out[out.length - 1];
	if (!last || last.tileW > MIN_TILE + 1) out.push({ cols: Math.max(1, Math.floor((panelW + g) / (MIN_TILE + g))), tileW: MIN_TILE });
	return out;
}

function sectionFits(sec: Section, panelW: number): SectionFit[] {
	const target = TARGET_TILE[sec.tier];
	return colOptions(sec.tier, panelW).map(({ cols, tileW }) => {
		const rows = Math.ceil(sec.items.length / cols);
		const tileH = tileW + labelHeight(tileW);
		const height = CANVAS.headingH + rows * tileH + (rows - 1) * CANVAS.gutter;
		// Shrink penalty per item, relative to the tier target (0 when at/above target).
		const penalty = sec.items.length * Math.max(0, (target - tileW) / target);
		return { cols, tileW, height, penalty };
	});
}

interface PageFit { fits: SectionFit[]; penalty: number; fill: number }

/** Best size combination for these sections in a panel, or null if they cannot fit. */
function fitPage(sections: Section[], panel: Rect): PageFit | null {
	const options = sections.map((s) => sectionFits(s, panel.w));
	if (options.some((o) => o.length === 0)) return null;
	let best: PageFit | null = null;
	const pick: SectionFit[] = [];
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
function splitOversized(sections: Section[], fullPanel: Rect): Section[] {
	const out: Section[] = [];
	for (const s of sections) {
		let parts = 1;
		const chunk = (k: number) => {
			const size = Math.ceil(s.items.length / k);
			return Array.from({ length: k }, (_, i) => ({
				title: i === 0 ? s.title : `${s.title} (cont.)`,
				tier: s.tier,
				items: s.items.slice(i * size, (i + 1) * size),
			})).filter((c) => c.items.length > 0);
		};
		while (chunk(parts).some((c) => !fitPage([c], fullPanel))) parts++;
		out.push(...chunk(parts));
	}
	return out;
}

// ---------- pagination (DP) ----------

interface Plan { pages: { sections: Section[]; fit: PageFit; panel: Rect }[] }

function paginate(sections: Section[], firstPanel: Rect, fullPanel: Rect, pageWeight: number): Plan {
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
			const fit = fitPage(group, panel);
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

/** Hero band: highlights side by side, full-bleed photos (name and price are drawn on the photo). */
function placeHighlights(items: LayoutItem[], band: Rect): Tile[] {
	const g = CANVAS.gutter;
	const w = (band.w - g * (items.length - 1)) / items.length;
	return items.map((item, i) => {
		const rect = { x: band.x + i * (w + g), y: band.y, w, h: band.h };
		return { item, rect, photo: rect, size: 'highlight' as const };
	});
}

function placeSections(page: Plan['pages'][number]): SectionBlock[] {
	const { panel, sections, fit } = page;
	const g = CANVAS.gutter;
	const used = fit.fits.reduce((s, f) => s + f.height, 0) + CANVAS.sectionGap * (sections.length - 1);
	// Distribute leftover space: half as extra gap between sections, half as top/bottom padding.
	const slack = panel.h - used;
	const extraGap = sections.length > 1 ? Math.min(slack / 2 / (sections.length - 1), 40) : 0;
	let y = panel.y + (slack - extraGap * (sections.length - 1)) / 2;
	return sections.map((sec, si) => {
		const { cols, tileW } = fit.fits[si];
		const tileH = tileW + labelHeight(tileW);
		const heading = { x: panel.x, y, w: panel.w, h: CANVAS.headingH };
		const tiles: Tile[] = sec.items.map((item, k) => {
			const row = Math.floor(k / cols);
			const inRow = Math.min(cols, sec.items.length - row * cols);
			const rowW = inRow * tileW + (inRow - 1) * g;
			const x0 = panel.x + (panel.w - rowW) / 2; // center partial rows
			const rect = { x: x0 + (k % cols) * (tileW + g), y: y + CANVAS.headingH + row * (tileH + g), w: tileW, h: tileH };
			return { item, rect, photo: { x: rect.x, y: rect.y, w: tileW, h: tileW }, size: 'regular' as const };
		});
		y += fit.fits[si].height + CANVAS.sectionGap + extraGap;
		return { title: sec.title, heading, tiles };
	});
}

// ---------- public API ----------

export function buildVariant(items: LayoutItem[], aspect: Aspect, id: VariantId): Variant {
	const f = frameFor(aspect);
	const highlights = pickHighlights(items);
	const pageWeight = id === 'compact' ? 1e6 : 3;
	// Roomy keeps the biggest hero; compact may shrink it when that saves a post.
	const shares = highlights.length ? (id === 'roomy' ? [HERO_SHARES[0]] : [...HERO_SHARES]) : [0];
	let best: { band: Rect; plan: Plan } | null = null;
	for (const share of shares) {
		const bandH = Math.round(f.body.h * share);
		const band = { x: f.body.x, y: f.body.y, w: f.body.w, h: bandH };
		const gap = CANVAS.gutter * 1.5;
		const firstPanel = highlights.length ? { x: f.body.x, y: f.body.y + bandH + gap, w: f.body.w, h: f.body.h - bandH - gap } : f.body;
		const sections = splitOversized(buildSections(items, new Set(highlights.map((h) => h.id))), firstPanel);
		const plan = sections.length ? paginate(sections, firstPanel, f.body, pageWeight) : { pages: [] as Plan['pages'] };
		if (!best || plan.pages.length < best.plan.pages.length) best = { band, plan };
	}
	const { band, plan } = best!;

	const total = Math.max(1, plan.pages.length);
	const pages: Page[] = plan.pages.map((p, index) => ({
		index, total, header: f.header, footer: f.footer,
		highlights: index === 0 ? placeHighlights(highlights, band) : [],
		sections: placeSections(p),
	}));
	if (pages.length === 0 && highlights.length) {
		pages.push({ index: 0, total: 1, header: f.header, footer: f.footer, highlights: placeHighlights(highlights, f.body), sections: [] });
	}
	return { id, pages };
}

/** Variants for the picker; identical results are collapsed. */
export function buildVariants(items: LayoutItem[], aspect: Aspect): Variant[] {
	const compact = buildVariant(items, aspect, 'compact');
	const roomy = buildVariant(items, aspect, 'roomy');
	return JSON.stringify(compact.pages) === JSON.stringify(roomy.pages) ? [compact] : [compact, roomy];
}

