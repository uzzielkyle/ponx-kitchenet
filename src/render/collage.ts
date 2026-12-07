import { ImageFormat, type SkImage } from '@shopify/react-native-skia';
import { canvasHeight, CANVAS, type Aspect, type Page, type Tile } from '../domain/layout/index.ts';
import { imageColors as C } from '../theme/tokens';
import { peso, weekday } from '../domain/money.ts';
import { longDate } from '../domain/caption/index.ts';
import { loadFaces, loadImage, font, width, rrect, drawCover, drawMark, drawSpaced, drawLines, drawStar, paint, surface } from './skiaKit';

export interface CollageInfo {
	aspect: Aspect;
	deliveryDate: string;
	pageName: string;
	contact: string;
	cutoff: string;
	showPrice: boolean;
	photos: Map<string, string | null>; // layout item id → photo uri
}

/** Renders every page offscreen (always light colors) and returns PNG bytes + base64 for preview. */
export async function renderCollage(pages: Page[], info: CollageInfo): Promise<{ png: Uint8Array; base64: string }[]> {
	const tf = await loadFaces();
	const imgs = new Map<string, SkImage | null>();
	for (const [id, uri] of info.photos) imgs.set(id, await loadImage(uri));
	const W = CANVAS.width, H = canvasHeight(info.aspect);

	return pages.map((page) => {
		const s = surface(W, H);
		const c = s.getCanvas();
		c.drawRect({ x: 0, y: 0, width: W, height: H }, paint(C.bg));

		// Header: lockup left, "Menu for …" right, page n/N muted.
		const hd = page.header;
		const markS = Math.min(72, hd.h * 0.7);
		const my = hd.y + (hd.h - markS) / 2;
		drawMark(c, hd.x, my, markS, C.primary);
		const wf = font(tf[600], markS * 0.42);
		const wx = hd.x + markS + markS * 0.25;
		const wy = my + markS * 0.62;
		c.drawText("Ponx's Kitche", wx, wy, paint(C.text), wf);
		const netX = wx + width(wf, "Ponx's Kitche");
		c.drawText('Net', netX, wy, paint(C.primary), wf);
		const lockupEnd = netX + width(wf, 'Net') + 24;
		const title = `Menu for ${weekday(info.deliveryDate)}, ${longDate(info.deliveryDate)}`;
		let ts = 34;
		while (ts > 20 && width(font(tf[700], ts), title) > hd.x + hd.w - lockupEnd) ts -= 1;
		const tfont = font(tf[700], ts);
		const titleY = page.total > 1 ? hd.y + hd.h / 2 : hd.y + hd.h / 2 + ts * 0.35;
		c.drawText(title, hd.x + hd.w - width(tfont, title), titleY, paint(C.text), tfont);
		if (page.total > 1) {
			const pf = font(tf[600], 22);
			const pt = `${page.index + 1}/${page.total}`;
			c.drawText(pt, hd.x + hd.w - width(pf, pt), titleY + 34, paint(C.primary), pf);
		}

		// Tiles
		const drawTile = (t: Tile) => {
			const { photo, rect } = t;
			const img = imgs.get(t.item.id) ?? null;
			const r = 24;
			if (img) drawCover(c, img, photo.x, photo.y, photo.w, photo.h, r);
			else {
				c.drawRRect(rrect(photo.x, photo.y, photo.w, photo.h, r), paint(C['primary-tint']));
				const ms = Math.min(photo.w, photo.h) * 0.4;
				drawMark(c, photo.x + (photo.w - ms) / 2, photo.y + (photo.h - ms) / 2, ms, C.primary, 0.3);
			}
			if (t.item.isBestSeller) {
				const br = Math.max(16, photo.w * 0.07);
				c.drawCircle(photo.x + br + 10, photo.y + br + 10, br, paint('#FFFFFF'));
				drawStar(c, photo.x + br + 10, photo.y + br + 10, br * 0.62, C.primary);
			}
			const size = Math.max(16, Math.min(t.size === 'highlight' ? 30 : 26, photo.w * 0.075));
			const nf = font(tf[600], size);
			const labelTop = photo.y + photo.h + 8;
			let pillW = 0;
			if (info.showPrice) {
				const pf = font(tf[600], size * 0.9);
				const pt = peso(t.item.price);
				pillW = width(pf, pt) + size;
				const ph = size * 1.4;
				c.drawRRect(rrect(rect.x + rect.w - pillW, labelTop, pillW, ph, ph / 2), paint(C.primary));
				c.drawText(pt, rect.x + rect.w - pillW + size / 2, labelTop + ph / 2 + size * 0.32, paint('#FFFFFF'), pf);
			}
			const lines = Math.max(1, Math.min(2, Math.floor((rect.y + rect.h - labelTop) / (size * 1.2))));
			drawLines(c, t.item.name, rect.x, labelTop + size, rect.w - pillW - (pillW ? 8 : 0), lines, nf, C.text, size * 1.2);
		};
		page.highlights.forEach(drawTile);

		for (const sec of page.sections) {
			const h = sec.heading;
			const hf = font(tf[700], Math.min(30, h.h * 0.55));
			const by = h.y + h.h * 0.62;
			drawSpaced(c, sec.title, h.x, by, hf, C.text, 1.5);
			c.drawRect({ x: h.x, y: by + 10, width: 40, height: 3 }, paint(C.primary));
			sec.tiles.forEach(drawTile);
		}

		// Footer
		const ft = page.footer;
		const parts = [info.pageName, info.contact, info.cutoff ? `Order until ${info.cutoff}` : ''].filter(Boolean).join(' · ');
		const ff = font(tf[500], 22);
		c.drawText(parts, ft.x + (ft.w - width(ff, parts)) / 2, ft.y + ft.h / 2 + 8, paint(C.muted), ff);

		const img = s.makeImageSnapshot();
		return { png: img.encodeToBytes(ImageFormat.PNG, 100), base64: img.encodeToBase64(ImageFormat.PNG, 100) };
	});
}
