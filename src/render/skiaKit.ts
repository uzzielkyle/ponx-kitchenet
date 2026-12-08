import { Asset } from 'expo-asset';
import { Skia, ClipOp, PaintStyle, StrokeCap, StrokeJoin, TileMode, type SkCanvas, type SkFont, type SkImage, type SkTypeface } from '@shopify/react-native-skia';
import { MARK_BOX, MARK_PATHS } from '../theme/brand';
import { wrapText } from '../domain/text.ts';

const FONT_FILES = {
	500: require('@expo-google-fonts/plus-jakarta-sans/500Medium/PlusJakartaSans_500Medium.ttf'),
	600: require('@expo-google-fonts/plus-jakarta-sans/600SemiBold/PlusJakartaSans_600SemiBold.ttf'),
	700: require('@expo-google-fonts/plus-jakarta-sans/700Bold/PlusJakartaSans_700Bold.ttf'),
	// Collage titles and section names (decided 2026-12-08): warm serif.
	// Restaurant-menu serif (decided 2026-12-08: Cormorant Garamond replaces Fraunces on the collage).
	serif: require('@expo-google-fonts/cormorant-garamond/600SemiBold/CormorantGaramond_600SemiBold.ttf'),
	serifRegular: require('@expo-google-fonts/cormorant-garamond/500Medium_Italic/CormorantGaramond_500Medium_Italic.ttf'),
} as const;
export type Weight = keyof typeof FONT_FILES;

let faces: Promise<Record<Weight, SkTypeface>> | null = null;
/** Loads the typefaces once for offscreen drawing (Plus Jakarta Sans + Fraunces). */
export function loadFaces(): Promise<Record<Weight, SkTypeface>> {
	faces ??= (async () => {
		const out = {} as Record<Weight, SkTypeface>;
		for (const w of Object.keys(FONT_FILES) as unknown as Weight[]) {
			const a = await Asset.fromModule(FONT_FILES[w]).downloadAsync();
			const tf = Skia.Typeface.MakeFreeTypeFaceFromData(await Skia.Data.fromURI(a.localUri ?? a.uri));
			if (!tf) throw new Error('Could not load font');
			out[w] = tf;
		}
		return out;
	})();
	faces.catch(() => { faces = null; });
	return faces;
}

export async function loadImage(uri: string | null): Promise<SkImage | null> {
	if (!uri) return null;
	try {
		return Skia.Image.MakeImageFromEncoded(await Skia.Data.fromURI(uri));
	} catch {
		return null; // missing photo → placeholder
	}
}

export const paint = (color: string, opts: { stroke?: number; alpha?: number } = {}) => {
	const p = Skia.Paint();
	p.setAntiAlias(true);
	p.setColor(Skia.Color(color));
	if (opts.alpha !== undefined) p.setAlphaf(opts.alpha);
	if (opts.stroke) {
		p.setStyle(PaintStyle.Stroke);
		p.setStrokeWidth(opts.stroke);
		p.setStrokeCap(StrokeCap.Round);
		p.setStrokeJoin(StrokeJoin.Round);
	}
	return p;
};

export const font = (tf: SkTypeface, size: number): SkFont => Skia.Font(tf, size);
/** Advance width (measureText gives ink bounds, which breaks spacing). */
export const width = (f: SkFont, s: string) => f.getGlyphWidths(f.getGlyphIDs(s)).reduce((a, b) => a + b, 0);
export const rrect = (x: number, y: number, w: number, h: number, r: number) => Skia.RRectXY(Skia.XYWHRect(x, y, w, h), r, r);

/** Draws an image into a rounded box, cropped to cover. */
export function drawCover(c: SkCanvas, img: SkImage, x: number, y: number, w: number, h: number, r: number) {
	const s = Math.max(w / img.width(), h / img.height());
	const sw = w / s, sh = h / s;
	c.save();
	c.clipRRect(rrect(x, y, w, h, r), ClipOp.Intersect, true);
	c.drawImageRect(img, Skia.XYWHRect((img.width() - sw) / 2, (img.height() - sh) / 2, sw, sh), Skia.XYWHRect(x, y, w, h), paint('#000'));
	c.restore();
}

/** Chef-hat mark scaled to `size`, top-left at (x, y). */
export function drawMark(c: SkCanvas, x: number, y: number, size: number, color: string, alpha = 1) {
	c.save();
	c.translate(x, y);
	c.scale(size / MARK_BOX, size / MARK_BOX);
	for (const d of MARK_PATHS) {
		const path = Skia.Path.MakeFromSVGString(d);
		if (path) c.drawPath(path, paint(color, { alpha }));
	}
	c.restore();
}

/** Text with letter spacing (Skia has none built in). Returns the drawn width. */
export function drawSpaced(c: SkCanvas, s: string, x: number, y: number, f: SkFont, color: string, spacing: number): number {
	let cx = x;
	const p = paint(color);
	for (const ch of s) {
		c.drawText(ch, cx, y, p, f);
		cx += width(f, ch) + spacing;
	}
	return cx - x - spacing;
}

export function drawLines(c: SkCanvas, text: string, x: number, y: number, maxW: number, maxLines: number, f: SkFont, color: string, lineH: number): number {
	const lines = wrapText(text, maxW, maxLines, (s) => width(f, s));
	const p = paint(color);
	lines.forEach((l, i) => c.drawText(l, x, y + i * lineH, p, f));
	return lines.length;
}

/** Five-point filled star centered at (cx, cy). */
export function drawStar(c: SkCanvas, cx: number, cy: number, r: number, color: string) {
	const pts: string[] = [];
	for (let i = 0; i < 10; i++) {
		const rad = i % 2 ? r * 0.45 : r;
		const a = -Math.PI / 2 + (i * Math.PI) / 5;
		pts.push(`${(cx + rad * Math.cos(a)).toFixed(2)} ${(cy + rad * Math.sin(a)).toFixed(2)}`);
	}
	const path = Skia.Path.MakeFromSVGString(`M${pts.join('L')}Z`);
	if (!path) return;
	c.drawPath(path, paint(color));
}

/** Vertical fade to black over the bottom of a rounded box (legible text on photos). */
export function drawFade(c: SkCanvas, x: number, y: number, w: number, h: number, r: number, from: number, alpha: number) {
	const shader = Skia.Shader.MakeLinearGradient(
		{ x: 0, y: y + h * from }, { x: 0, y: y + h },
		[Skia.Color('rgba(0,0,0,0)'), Skia.Color(`rgba(0,0,0,${alpha})`)], null, TileMode.Clamp,
	);
	const p = Skia.Paint();
	p.setShader(shader);
	c.save();
	c.clipRRect(rrect(x, y, w, h, r), ClipOp.Intersect, true);
	c.drawRect(Skia.XYWHRect(x, y, w, h), p);
	c.restore();
}

/** Draws an image scaled to fit (no crop) inside a box, centered. */
export function drawContain(c: SkCanvas, img: SkImage, x: number, y: number, w: number, h: number) {
	const s = Math.min(w / img.width(), h / img.height());
	const dw = img.width() * s, dh = img.height() * s;
	c.drawImageRect(img, Skia.XYWHRect(0, 0, img.width(), img.height()), Skia.XYWHRect(x + (w - dw) / 2, y + (h - dh) / 2, dw, dh), paint('#000'));
}

export function surface(w: number, h: number) {
	const s = Skia.Surface.MakeOffscreen(w, h);
	if (!s) throw new Error('Could not create drawing surface');
	return s;
}

/** Filled heart in a size×size box at (x, y). */
export function drawHeart(c: SkCanvas, x: number, y: number, size: number, color: string) {
	const k = size / 24;
	const path = Skia.Path.MakeFromSVGString('M12 21C12 21 3 15 3 8.5A4.5 4.5 0 0 1 12 6A4.5 4.5 0 0 1 21 8.5C21 15 12 21 12 21Z');
	if (!path) return;
	c.save();
	c.translate(x, y);
	c.scale(k, k);
	c.drawPath(path, paint(color));
	c.restore();
}
