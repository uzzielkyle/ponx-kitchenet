import { ImageFormat, type SkCanvas, type SkImage, type SkFont } from '@shopify/react-native-skia';
import { canvasHeight, CANVAS, type Aspect, type Page, type Tile } from '../domain/layout/index.ts';
import { imageColors as C } from '../theme/tokens';
import { peso } from '../domain/money.ts';
import { loadFaces, loadImage, font, width, rrect, drawCover, drawContain, drawFade, drawLines, drawStar, paint, surface } from './skiaKit';

export interface CollageInfo {
	aspect: Aspect;
	business: string;
	title: string;
	tagline: string;
	footer: string;
	logo: string | null; // uri
	showPrice: boolean;
	photos: Map<string, string | null>; // layout item id → photo uri
}

/** Largest size ≤ max at which `text` fits `maxW`. */
function fit(tf: Parameters<typeof font>[0], text: string, max: number, min: number, maxW: number): SkFont {
	let s = max;
	while (s > min && width(font(tf, s), text) > maxW) s -= 1;
	return font(tf, s);
}

/**
 * Food-first collage (decided 2026-12-08), always light colors:
 * header = logo + business name (serif) + tagline, title right; page-1 hero photos with the name over a fade;
 * tiles with the price as a tag on the photo; dishes without photos become a clean text card (no placeholder art).
 */
export async function renderCollage(pages: Page[], info: CollageInfo): Promise<{ png: Uint8Array; base64: string }[]> {
	const tf = await loadFaces();
	const imgs = new Map<string, SkImage | null>();
	for (const [id, uri] of info.photos) imgs.set(id, await loadImage(uri));
	const logo = await loadImage(info.logo);
	const W = CANVAS.width, H = canvasHeight(info.aspect);

	return pages.map((page) => {
		const s = surface(W, H);
		const c = s.getCanvas();
		c.drawRect({ x: 0, y: 0, width: W, height: H }, paint(C.bg));
		drawHeader(c, page, info, logo, tf);

		page.highlights.forEach((t) => drawHero(c, t, imgs.get(t.item.id) ?? null, info, tf));
		for (const sec of page.sections) {
			const h = sec.heading;
			const hf = fit(tf.serif, sec.title, 36, 24, h.w * 0.7);
			const by = h.y + h.h * 0.72;
			c.drawText(sec.title, h.x, by, paint(C.text), hf);
			const lineX = h.x + width(hf, sec.title) + 18;
			c.drawRect({ x: lineX, y: by - hf.getSize() * 0.3, width: h.x + h.w - lineX, height: 2 }, paint(C.border));
			sec.tiles.forEach((t) => drawTile(c, t, imgs.get(t.item.id) ?? null, info, tf));
		}

		const ft = page.footer;
		if (info.footer) {
			const ff = fit(tf[500], info.footer, 22, 16, ft.w);
			c.drawText(info.footer, ft.x + (ft.w - width(ff, info.footer)) / 2, ft.y + ft.h / 2 + 8, paint(C.muted), ff);
		}

		const img = s.makeImageSnapshot();
		return { png: img.encodeToBytes(ImageFormat.PNG, 100), base64: img.encodeToBase64(ImageFormat.PNG, 100) };
	});
}

type Faces = Awaited<ReturnType<typeof loadFaces>>;

function drawHeader(c: SkCanvas, page: Page, info: CollageInfo, logo: SkImage | null, tf: Faces) {
	const hd = page.header;
	let x = hd.x;
	if (logo) {
		const ls = hd.h * 0.86;
		drawContain(c, logo, x, hd.y + (hd.h - ls) / 2, ls, ls);
		x += ls + 20;
	}
	// Left block: business name (serif) + tagline (serif italic). Right block: title + page n/N.
	const leftW = (hd.x + hd.w - x) * 0.5;
	const nameF = fit(tf.serif, info.business, 42, 24, leftW);
	const tagF = info.tagline ? fit(tf.serifItalic, info.tagline, 24, 16, leftW) : null;
	const blockH = nameF.getSize() + (tagF ? tagF.getSize() * 1.4 : 0);
	const top = hd.y + (hd.h - blockH) / 2;
	c.drawText(info.business, x, top + nameF.getSize() * 0.85, paint(C.text), nameF);
	if (tagF) c.drawText(info.tagline, x, top + nameF.getSize() + tagF.getSize() * 1.15, paint(C.muted), tagF);

	const right = hd.x + hd.w;
	const titleW = right - x - leftW - 24;
	if (info.title) {
		const tfont = fit(tf.serif, info.title, 34, 18, titleW);
		const ty = page.total > 1 ? hd.y + hd.h / 2 : hd.y + hd.h / 2 + tfont.getSize() * 0.35;
		c.drawText(info.title, right - width(tfont, info.title), ty, paint(C.primary), tfont);
		if (page.total > 1) {
			const pf = font(tf[600], 20);
			const pt = `${page.index + 1} / ${page.total}`;
			c.drawText(pt, right - width(pf, pt), ty + 32, paint(C.muted), pf);
		}
	}
	c.drawRect({ x: hd.x, y: hd.y + hd.h + 4, width: hd.w, height: 2 }, paint(C.border));
}

function priceTag(c: SkCanvas, text: string, right: number, bottom: number, size: number, tf: Faces) {
	const pf = font(tf[700], size);
	const w = width(pf, text) + size * 1.1;
	const h = size * 1.7;
	c.drawRRect(rrect(right - w, bottom - h, w, h, h / 2), paint(C.primary));
	c.drawText(text, right - w + size * 0.55, bottom - h / 2 + size * 0.36, paint('#FFFFFF'), pf);
}

function bestSellerBadge(c: SkCanvas, x: number, y: number, r: number) {
	c.drawCircle(x + r, y + r, r, paint('#FFFFFF'));
	drawStar(c, x + r, y + r, r * 0.62, C.primary);
}

function drawHero(c: SkCanvas, t: Tile, img: SkImage | null, info: CollageInfo, tf: Faces) {
	const { x, y, w, h } = t.photo;
	const r = 28;
	const pad = Math.max(18, w * 0.04);
	const nameSize = Math.max(26, Math.min(46, w * 0.075));
	if (img) {
		drawCover(c, img, x, y, w, h, r);
		drawFade(c, x, y, w, h, r, 0.5, 0.62);
	} else c.drawRRect(rrect(x, y, w, h, r), paint(C['primary-tint']));
	const ink = img ? '#FFFFFF' : C.text;
	const nf = font(tf.serif, nameSize);
	const tagSize = Math.max(20, nameSize * 0.6);
	const reserve = info.showPrice ? width(font(tf[700], tagSize), peso(t.item.price)) + tagSize * 2 : 0;
	const lines = drawLinesBottom(c, t.item.name, x + pad, y + h - pad, w - 2 * pad - reserve, 2, nf, ink, nameSize * 1.1);
	if (lines === 0) return;
	if (info.showPrice) priceTag(c, peso(t.item.price), x + w - pad, y + h - pad + tagSize * 0.25, tagSize, tf);
	if (t.item.isBestSeller) bestSellerBadge(c, x + pad, y + pad, Math.max(20, w * 0.045));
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

function drawTile(c: SkCanvas, t: Tile, img: SkImage | null, info: CollageInfo, tf: Faces) {
	const { photo, rect } = t;
	const r = 20;
	const inset = Math.max(8, photo.w * 0.04);
	const tagSize = Math.max(15, Math.min(22, photo.w * 0.08));
	if (img) {
		drawCover(c, img, photo.x, photo.y, photo.w, photo.h, r);
	} else {
		// No photo: a calm text card instead of placeholder art.
		c.drawRRect(rrect(photo.x, photo.y, photo.w, photo.h, r), paint(C['primary-tint']));
		const sf = font(tf.serif, Math.max(20, Math.min(32, photo.w * 0.12)));
		const lh = sf.getSize() * 1.15;
		const maxW = photo.w - inset * 3;
		const lines = Math.min(3, Math.max(1, Math.round(width(sf, t.item.name) / maxW + 0.5)));
		drawLines(c, t.item.name, photo.x + inset * 1.5, photo.y + photo.h * 0.42 - ((lines - 1) * lh) / 2, maxW, 3, sf, C.text, lh);
	}
	if (info.showPrice) priceTag(c, peso(t.item.price), photo.x + photo.w - inset, photo.y + photo.h - inset, tagSize, tf);
	if (t.item.isBestSeller) bestSellerBadge(c, photo.x + inset, photo.y + inset, Math.max(14, photo.w * 0.065));
	if (!img) return; // the card already shows the name
	const size = Math.max(16, Math.min(24, photo.w * 0.085));
	const nf = font(tf[600], size);
	const labelTop = photo.y + photo.h + 8;
	const lines = Math.max(1, Math.min(2, Math.floor((rect.y + rect.h - labelTop) / (size * 1.2))));
	drawLines(c, t.item.name, rect.x, labelTop + size, rect.w, lines, nf, C.text, size * 1.2);
}
