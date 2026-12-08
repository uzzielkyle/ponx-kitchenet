import { ImageFormat, type SkCanvas, type SkImage, type SkFont } from '@shopify/react-native-skia';
import { canvasHeight, CANVAS, isClassic, type Aspect, type Page, type Tile } from '../domain/layout/index.ts';
import type { Pattern, ThemeId } from '../domain/theme/index.ts';
import { collageThemes, solidLooks, type CollageTheme } from '../theme/tokens';
import { peso } from '../domain/money.ts';
import { loadFaces, loadImage, font, width, drawCover, drawContain, drawFade, drawLines, drawStar, paint, surface } from './skiaKit';

export interface CollageInfo {
	aspect: Aspect;
	business: string;
	title: string;
	tagline: string;
	footer: string;
	logo: string | null; // uri
	showPrice: boolean;
	theme: ThemeId;
	pattern: Pattern; // everyday background, used when theme = 'plain'
	photos: Map<string, string | null>; // layout item id → photo uri
}

type Faces = Awaited<ReturnType<typeof loadFaces>>;
interface Ctx { c: SkCanvas; T: CollageTheme; tf: Faces; info: CollageInfo }

/** Largest size ≤ max at which `text` fits `maxW`. */
function fit(tf: Parameters<typeof font>[0], text: string, max: number, min: number, maxW: number): SkFont {
	let s = max;
	while (s > min && width(font(tf, s), text) > maxW) s -= 1;
	return font(tf, s);
}

/**
 * Collage renderer (decided 2026-12-08): square photos, square price tags, occasion themes with a faint
 * plain backgrounds (no motifs), and 8 layout styles (the page's tiles say how each dish is drawn).
 */
export async function renderCollage(pages: Page[], info: CollageInfo): Promise<{ png: Uint8Array; base64: string }[]> {
	const tf = await loadFaces();
	const imgs = new Map<string, SkImage | null>();
	for (const [id, uri] of info.photos) imgs.set(id, await loadImage(uri));
	const logo = await loadImage(info.logo);
	const W = CANVAS.width, H = canvasHeight(info.aspect);
	const base = collageThemes[info.theme];
	const p = info.pattern;
	const T: CollageTheme = info.theme === 'plain' && p !== 'none' ? solidLooks[p] : base;

	// Photo background: a highlighted dish's photo, else any dish photo.
	const all = pages.flatMap((p) => [...p.highlights, ...p.sections.flatMap((s) => s.tiles)]).map((t) => t.item);
	const pickBg = all.find((i) => i.isHighlight && imgs.get(i.id)) ?? all.find((i) => imgs.get(i.id));
	const bg = pickBg ? imgs.get(pickBg.id) ?? null : null;

	return pages.map((page) => {
		const s = surface(W, H);
		const c = s.getCanvas();
		const x: Ctx = { c, T, tf, info };
		c.drawRect({ x: 0, y: 0, width: W, height: H }, paint(T.bg));
		if (page.style === 'classicPhotoBg' && bg) { // best photo under a deep wash of the background color, so text stays readable
			drawCover(c, bg, 0, 0, W, H, 0);
			c.drawRect({ x: 0, y: 0, width: W, height: H }, paint(T.bg, { alpha: 0.82 }));
		}
		drawHeader(x, page, logo);

		page.highlights.forEach((t) => drawOverlay(x, t, imgs.get(t.item.id) ?? null, true));
		for (const sec of page.sections) {
			const h = sec.heading;
			if (!h.h || !sec.title) { // titles hidden or not grouped
				for (const t of sec.tiles) drawTileOf(x, page, t, imgs.get(t.item.id) ?? null);
				continue;
			}
			const by = h.y + h.h * 0.72;
			if (isClassic(page.style)) {
				const cap = sec.title.toUpperCase();
				const hf = fit(tf[700], cap, 22, 16, h.w * 0.8);
				c.drawText(cap, h.x + (h.w - width(hf, cap)) / 2, by, paint(T.accent), hf);
			} else c.drawText(sec.title, h.x, by, paint(T.ink), fit(tf.serif, sec.title, 36, 24, h.w * 0.7)); // no rule after it (too many lines)
			for (const t of sec.tiles) drawTileOf(x, page, t, imgs.get(t.item.id) ?? null);
		}

		const ft = page.footer;
		if (info.footer) {
			const ff = fit(tf[500], info.footer, 22, 16, ft.w);
			c.drawText(info.footer, ft.x + (ft.w - width(ff, info.footer)) / 2, ft.y + ft.h / 2 + 8, paint(T.muted), ff);
		}

		const img = s.makeImageSnapshot();
		return { png: img.encodeToBytes(ImageFormat.PNG, 100), base64: img.encodeToBase64(ImageFormat.PNG, 100) };
	});
}

/** One dish, drawn the way its layout and tile size say. */
function drawTileOf(x: Ctx, page: Page, t: Tile, img: SkImage | null) {
	if (isClassic(page.style)) drawClassicRow(x, t, img);
	else if (t.size === 'row') drawRow(x, t, img);
	else if (t.size === 'overlay') drawOverlay(x, t, img, false);
	else drawTile(x, t, img);
}

function drawHeader(x0: Ctx, page: Page, logo: SkImage | null) {
	if (!page.header.h) return; // header switched off
	if (isClassic(page.style)) return drawClassicHeader(x0, page, logo);
	const { c, T, tf, info } = x0;
	const hd = page.header;
	let x = hd.x;
	if (logo) {
		const ls = hd.h * 0.86;
		drawContain(c, logo, x, hd.y + (hd.h - ls) / 2, ls, ls);
		x += ls + 20;
	}
	// Left block: business name (serif) + tagline. Right block: title + page n/N.
	const leftW = (hd.x + hd.w - x) * 0.5;
	const nameF = fit(tf.serif, info.business, 42, 24, leftW);
	const tagF = info.tagline ? fit(tf.serifRegular, info.tagline, 24, 16, leftW) : null;
	const blockH = nameF.getSize() + (tagF ? tagF.getSize() * 1.4 : 0);
	const top = hd.y + (hd.h - blockH) / 2;
	c.drawText(info.business, x, top + nameF.getSize() * 0.85, paint(T.ink), nameF);
	if (tagF) c.drawText(info.tagline, x, top + nameF.getSize() + tagF.getSize() * 1.15, paint(T.muted), tagF);

	const right = hd.x + hd.w;
	const titleW = right - x - leftW - 24;
	if (info.title) {
		const tfont = fit(tf.serif, info.title, 34, 18, titleW);
		const ty = page.total > 1 ? hd.y + hd.h / 2 : hd.y + hd.h / 2 + tfont.getSize() * 0.35;
		c.drawText(info.title, right - width(tfont, info.title), ty, paint(T.accent), tfont);
		if (page.total > 1) {
			const pf = font(tf[600], 20);
			const pt = `${page.index + 1} / ${page.total}`;
			c.drawText(pt, right - width(pf, pt), ty + 32, paint(T.muted), pf);
		}
	}
}

/** Classic menu header (the 2026-12-08 sample): small business name in accent caps, big centred title, tagline, short accent rule. */
function drawClassicHeader({ c, T, tf, info }: Ctx, page: Page, logo: SkImage | null) {
	const hd = page.header;
	const mid = hd.x + hd.w / 2;
	const centre = (t: string, f: SkFont, y: number, color: string) => c.drawText(t, mid - width(f, t) / 2, y, paint(color), f);
	let y = hd.y;
	if (logo) {
		const ls = hd.h * 0.22;
		drawContain(c, logo, mid - ls / 2, y, ls, ls);
		y += ls + 8;
	}
	const biz = info.business.toUpperCase();
	const bf = fit(tf[700], biz, 22, 14, hd.w * 0.8);
	y += bf.getSize();
	centre(biz, bf, y, T.accent);
	const title = info.title || info.business;
	const tfont = fit(tf.serif, title, 76, 36, hd.w * 0.9);
	y += tfont.getSize() * 1.05;
	centre(title, tfont, y, T.ink);
	if (info.tagline) {
		const gf = fit(tf.serifRegular, info.tagline, 28, 18, hd.w * 0.8);
		y += gf.getSize() * 1.35;
		centre(info.tagline, gf, y, T.muted);
	}
	c.drawRect({ x: mid - 40, y: y + 18, width: 80, height: 2 }, paint(T.accent));
	if (page.total > 1) {
		const pf = font(tf[600], 18);
		const pt = `${page.index + 1} / ${page.total}`;
		c.drawText(pt, hd.x + hd.w - width(pf, pt), hd.y + 18, paint(T.muted), pf);
	}
}

/** Classic menu line: [square photo] serif name ······ square price tag. */
function drawClassicRow(x: Ctx, t: Tile, img: SkImage | null) {
	const { c, T, tf, info } = x;
	const { photo } = t;
	let { rect } = t;
	if (photo) {
		if (img) drawCover(c, img, photo.x, photo.y, photo.w, photo.h, 0);
		else c.drawRect({ x: photo.x, y: photo.y, width: photo.w, height: photo.h }, paint(T.tint));
		const left = photo.x + photo.w + 20;
		rect = { ...rect, x: left, w: rect.x + rect.w - left };
	}
	const size = Math.max(22, Math.min(40, rect.h * (photo ? 0.3 : 0.5)));
	const nf = font(tf.serif, size);
	const base = rect.y + rect.h / 2 + size * 0.3;
	const bs = size * 0.72;
	const price = peso(t.item.price);
	const tagW = info.showPrice ? badgeW(x, price, bs) : 0;
	const ind = star(x, t.item.isBestSeller, rect.x, base, size);
	let name = t.item.name;
	const maxName = rect.w - ind - tagW - 40;
	while (name.length > 3 && width(nf, name) > maxName) name = `${name.slice(0, -2).trimEnd()}…`;
	c.drawText(name, rect.x + ind, base, paint(T.ink), nf);
	if (!info.showPrice) return;
	priceBadge(x, price, rect.x + rect.w, base, size, bs);
	const from = rect.x + ind + width(nf, name) + 14, to = rect.x + rect.w - tagW - 14;
	for (let d = from; d < to; d += 10) c.drawRect({ x: d, y: base - 6, width: 2, height: 2 }, paint(T.muted, { alpha: 0.5 }));
}

const badgeW = ({ tf }: Ctx, text: string, size: number) => width(font(tf[700], size), text) + size * 1.2;

/** Price tag, right edge at `right`, centred on the name line whose baseline is `baseline` (decided 2026-12-08: in line with the name). */
function priceBadge(x: Ctx, text: string, right: number, baseline: number, nameSize: number, size: number) {
	const { c, T, tf } = x;
	const pf = font(tf[700], size);
	const w = badgeW(x, text, size);
	const h = size * 1.75;
	const cy = baseline - nameSize * 0.36; // middle of the name's capitals
	c.drawRect({ x: right - w, y: cy - h / 2, width: w, height: h }, paint(T.accent)); // square tag, not a pill (decided 2026-12-08)
	c.drawText(text, right - w + size * 0.6, cy + size * 0.36, paint(T.onAccent), pf);
}

/** Best seller: a small star drawn just before the name (no badge); returns the indent it takes. */
function star({ c, T }: Ctx, on: boolean, x: number, baseline: number, size: number, color = T.accent): number {
	if (!on) return 0;
	drawStar(c, x + size * 0.42, baseline - size * 0.36, size * 0.42, color);
	return size * 1.0;
}

/** Wrapped text whose LAST line sits on `bottom`. */
function drawLinesBottom(c: SkCanvas, text: string, x: number, bottom: number, maxW: number, maxLines: number, f: SkFont, color: string, lineH: number): number {
	const words = text.split(/\s+/);
	const lines: string[] = [];
	let cur = '';
	for (const wd of words) {
		const next = cur ? `${cur} ${wd}` : wd;
		if (width(f, next) <= maxW || !cur) cur = next;
		else { lines.push(cur); cur = wd; }
	}
	if (cur) lines.push(cur);
	const shown = lines.slice(0, maxLines);
	if (lines.length > maxLines) shown[maxLines - 1] = `${shown[maxLines - 1]!.replace(/\s*\S+$/, '')}…`;
	shown.forEach((l, i) => c.drawText(l, x, bottom - (shown.length - 1 - i) * lineH, paint(color), f));
	return shown.length;
}

/** Photo with the name on it (hero band, magazine tiles). Without a photo: a tint card. */
function drawOverlay(x: Ctx, t: Tile, img: SkImage | null, big: boolean) {
	const { c, T, tf, info } = x;
	const p = t.photo ?? t.rect;
	const pad = Math.max(16, p.w * 0.04);
	const nameSize = big ? Math.max(26, Math.min(46, p.w * 0.075)) : Math.max(20, Math.min(34, p.w * 0.09));
	if (img) {
		drawCover(c, img, p.x, p.y, p.w, p.h, 0);
		drawFade(c, p.x, p.y, p.w, p.h, 0, 0.5, 0.62);
	} else c.drawRect({ x: p.x, y: p.y, width: p.w, height: p.h }, paint(T.tint));
	const ink = img ? '#FFFFFF' : T.ink;
	const indent = t.item.isBestSeller ? nameSize : 0;
	const lh = nameSize * 1.1;
	const bs = Math.max(18, Math.min(28, p.w * 0.055));
	const price = peso(t.item.price);
	const bw = info.showPrice ? badgeW(x, price, bs) + pad / 2 : 0;
	const base = p.y + p.h - pad;
	const n = drawLinesBottom(c, t.item.name, p.x + pad + indent, base, p.w - 2 * pad - indent - bw, 2, font(tf.serif, nameSize), ink, lh);
	star(x, t.item.isBestSeller, p.x + pad, base - (n - 1) * lh, nameSize, img ? '#FCD34D' : T.accent);
	if (info.showPrice) priceBadge(x, price, p.x + p.w - pad, base, nameSize, bs);
}

/** Photo tile with the name below; round price badge on the photo's corner. Without a photo: a tint card with the name. */
function drawTile(x: Ctx, t: Tile, img: SkImage | null) {
	const { c, T, tf, info } = x;
	const photo = t.photo ?? t.rect;
	const { rect } = t;
	const inset = Math.max(8, photo.w * 0.05);
	const bs = Math.max(14, Math.min(22, photo.w * 0.075));
	if (img) drawCover(c, img, photo.x, photo.y, photo.w, photo.h, 0);
	else {
		c.drawRect({ x: photo.x, y: photo.y, width: photo.w, height: photo.h }, paint(T.tint));
		const sf = font(tf.serif, Math.max(20, Math.min(32, photo.w * 0.12)));
		const lh = sf.getSize() * 1.15;
		const maxW = photo.w - inset * 3;
		const lines = Math.min(3, Math.max(1, Math.round(width(sf, t.item.name) / maxW + 0.5)));
		const base = photo.y + photo.h * 0.55 - ((lines - 1) * lh) / 2;
		const ind = star(x, t.item.isBestSeller, photo.x + inset * 1.5, base, sf.getSize());
		const bw = info.showPrice ? badgeW(x, peso(t.item.price), bs) + inset / 2 : 0;
		drawLines(c, t.item.name, photo.x + inset * 1.5 + ind, base, maxW - ind - bw, 3, sf, T.ink, lh);
		if (info.showPrice) priceBadge(x, peso(t.item.price), photo.x + photo.w - inset, base, sf.getSize(), bs);
		return; // the card already shows the name
	}
	const size = Math.max(16, Math.min(24, photo.w * 0.085));
	const nf = font(tf[600], size);
	const labelTop = photo.y + photo.h + 8;
	const lines = Math.max(1, Math.min(2, Math.floor((rect.y + rect.h - labelTop) / (size * 1.2))));
	const ind = star(x, t.item.isBestSeller, rect.x, labelTop + size, size);
	const lbs = Math.min(bs, size * 0.75); // no taller than the name line, so it clears the photo
	const bw = info.showPrice ? badgeW(x, peso(t.item.price), lbs) + 6 : 0;
	drawLines(c, t.item.name, rect.x + ind, labelTop + size, rect.w - ind - bw, lines, nf, T.ink, size * 1.2);
	if (info.showPrice) priceBadge(x, peso(t.item.price), rect.x + rect.w, labelTop + size, size, lbs);
}

/** Menu-board line: [thumbnail] Name ······ ₱price (prices as plain text here, like a printed menu). */
function drawRow(x: Ctx, t: Tile, img: SkImage | null) {
	const { c, T, tf, info } = x;
	const { rect, photo } = t;
	let left = rect.x;
	if (photo) {
		if (img) drawCover(c, img, photo.x, photo.y, photo.w, photo.h, 0);
		else c.drawRect({ x: photo.x, y: photo.y, width: photo.w, height: photo.h }, paint(T.tint));
		left = photo.x + photo.w + 18;
	}
	const size = Math.max(18, Math.min(photo ? 30 : 28, rect.h * (photo ? 0.26 : 0.5)));
	const nf = font(photo ? tf.serif : tf[600], size);
	const pf = font(tf[700], size);
	const price = info.showPrice ? peso(t.item.price) : '';
	const pw = price ? width(pf, price) : 0;
	const base = rect.y + rect.h / 2 + size * 0.35;
	const star = t.item.isBestSeller ? size * 1.1 : 0;
	if (star) drawStar(c, left + size * 0.45, base - size * 0.35, size * 0.42, T.accent);
	const maxName = rect.x + rect.w - left - star - pw - 40;
	let name = t.item.name;
	while (name.length > 3 && width(nf, name) > maxName) name = `${name.slice(0, -2).trimEnd()}…`;
	c.drawText(name, left + star, base, paint(T.ink), nf);
	if (!price) return;
	const px = rect.x + rect.w - pw;
	c.drawText(price, px, base, paint(T.accent), pf);
	// Dotted leader between name and price.
	const from = left + star + width(nf, name) + 10, to = px - 10;
	for (let d = from; d < to; d += 10) c.drawCircle(d, base - 4, 1.6, paint(T.muted, { alpha: 0.7 }));
}
