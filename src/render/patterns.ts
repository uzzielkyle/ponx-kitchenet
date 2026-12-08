import { Skia, TileMode, type SkCanvas } from '@shopify/react-native-skia';
import type { Motif } from '../theme/tokens';
import { paint, drawStar, drawHeart } from './skiaKit';

/** Deterministic scatter so a re-render looks the same. */
function rng(seed: number) {
	return () => {
		seed = (seed + 0x6d2b79f5) | 0;
		let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

// Line icons in a 24×24 box (stroked).
const DOODLES = [
	'M12 2c2.2 0 4 2 4 4.5S14.2 11 12 11 8 9 8 6.5 9.8 2 12 2zM12 11v11', // spoon
	'M8 2v6a4 4 0 0 0 8 0V2M12 12v10M12 2v6', // fork
	'M4 20C4 10 10 4 20 4c0 10-6 16-16 16zM4 20L14 10', // leaf
	'M6 18c6 0 12-6 12-12M18 6c1-2 2-3 3-3M6 18c-2 0-3-1-3-2 2 0 3-1 3-1', // chili
	'M3 10h18M5 10v7a3 3 0 0 0 3 3h8a3 3 0 0 0 3-3v-7M9 6c0-2 2-2 2-4M14 6c0-2 2-2 2-4', // pot with steam
];
const PALM = 'M12 22C12 14 12 8 12 2M12 6l-5-3M12 6l5-3M12 10l-6-3M12 10l6-3M12 14l-6-3M12 14l6-3M12 18l-5-3M12 18l5-3';
const CANDLE = 'M9 10h6v12H9zM12 3c2 2.5 2 4.5 0 6-2-1.5-2-3.5 0-6z';
const PENCIL = 'M4 20l2-6L17 3l4 4L10 18zM6 14l4 4M15 5l4 4';

function icon(c: SkCanvas, d: string, x: number, y: number, size: number, rot: number, color: string, alpha: number, stroke = 1.6) {
	const path = Skia.Path.MakeFromSVGString(d);
	if (!path) return;
	c.save();
	c.translate(x, y);
	c.rotate(rot, 0, 0);
	c.scale(size / 24, size / 24);
	c.translate(-12, -12);
	c.drawPath(path, paint(color, { stroke, alpha }));
	c.restore();
}

function scatter(W: number, H: number, cell: number, seed: number, each: (x: number, y: number, r: () => number, i: number) => void) {
	const r = rng(seed);
	let i = 0;
	for (let y = cell / 2; y < H + cell; y += cell) for (let x = cell / 2 - ((y / cell) % 2) * (cell / 2); x < W + cell; x += cell) {
		each(x + (r() - 0.5) * cell * 0.5, y + (r() - 0.5) * cell * 0.5, r, i++);
	}
}

/** Faint background motif over the whole canvas (photos and text are drawn on top). */
export function drawPattern(c: SkCanvas, motif: Motif, W: number, H: number, colors: string[], accent: string) {
	const col = (i: number) => colors[i % Math.max(1, colors.length)] ?? accent;
	switch (motif) {
		case 'none': return;
		case 'wash': {
			// Soft color glows in the corners.
			[[0, 0], [W, H], [W, 0]].forEach(([x, y], i) => {
				const p = Skia.Paint();
				p.setShader(Skia.Shader.MakeRadialGradient({ x: x!, y: y! }, W * 0.6, [Skia.Color(col(i)), Skia.Color('rgba(255,255,255,0)')], null, TileMode.Clamp));
				p.setAlphaf(0.35);
				c.drawRect(Skia.XYWHRect(0, 0, W, H), p);
			});
			return;
		}
		case 'banig': {
			// Woven mat: alternating horizontal/vertical strips in a checker.
			const s = 36;
			for (let y = 0; y < H; y += s) for (let x = 0; x < W; x += s) {
				const flip = ((x + y) / s) % 2 === 0;
				const p = paint(col(flip ? 0 : 1), { alpha: 0.07 });
				for (let k = 0; k < 3; k++) {
					c.drawRect(flip ? { x, y: y + 3 + k * 11, width: s - 2, height: 7 } : { x: x + 3 + k * 11, y, width: 7, height: s - 2 }, p);
				}
			}
			return;
		}
		case 'stripes': {
			const p = paint(col(0), { stroke: 14, alpha: 0.05 });
			for (let x = -H; x < W; x += 64) c.drawLine(x, H, x + H, 0, p);
			return;
		}
		case 'waves': {
			for (let y = 40, i = 0; y < H; y += 90, i++) {
				let d = `M0 ${y}`;
				for (let x = 0; x <= W; x += 60) d += ` Q ${x + 30} ${y + (i % 2 ? 14 : -14)} ${x + 60} ${y}`;
				const path = Skia.Path.MakeFromSVGString(d);
				if (path) c.drawPath(path, paint(col(i), { stroke: 3, alpha: 0.12 }));
			}
			return;
		}
	}
	// Scattered glyphs.
	scatter(W, H, 150, motif.length * 97, (x, y, r, i) => {
		const color = col(i);
		const rot = (r() - 0.5) * 50;
		const a = 0.11;
		switch (motif) {
			case 'doodles': return icon(c, DOODLES[i % DOODLES.length]!, x, y, 50, rot, color, 0.2, 2);
			case 'palms': return icon(c, PALM, x, y, 52, rot, color, a);
			case 'candles': return icon(c, CANDLE, x, y, 44, 0, color, 0.13);
			case 'pencils': return icon(c, PENCIL, x, y, 44, rot, color, a);
			case 'hearts': { c.save(); c.translate(x, y); c.rotate(rot, 0, 0); c.saveLayer(paint('#000', { alpha: 0.13 })); drawHeart(c, -18, -18, 36, color); c.restore(); c.restore(); return; }
			case 'parol': {
				c.saveLayer(paint('#000', { alpha: 0.14 }));
				drawStar(c, x, y, 20 + r() * 8, color);
				c.drawCircle(x, y, 30, paint(color, { stroke: 2 }));
				for (const dx of [-6, 0, 6]) c.drawLine(x + dx, y + 30, x + dx * 1.5, y + 54, paint(color, { stroke: 2 }));
				c.restore();
				return;
			}
			case 'sunstars': {
				if (i % 3 === 0) { // the flag's 8-ray sun
					c.saveLayer(paint('#000', { alpha: 0.14 }));
					c.drawCircle(x, y, 14, paint(colors[0] ?? accent));
					for (let k = 0; k < 8; k++) {
						const ang = (k * Math.PI) / 4;
						c.drawLine(x + Math.cos(ang) * 18, y + Math.sin(ang) * 18, x + Math.cos(ang) * 30, y + Math.sin(ang) * 30, paint(colors[0] ?? accent, { stroke: 4 }));
					}
					c.restore();
				} else { c.saveLayer(paint('#000', { alpha: 0.13 })); drawStar(c, x, y, 12, color); c.restore(); }
				return;
			}
			case 'coins': {
				c.saveLayer(paint('#000', { alpha: 0.14 }));
				c.drawCircle(x, y, 18, paint(color, { stroke: 3 }));
				c.drawRect({ x: x - 5, y: y - 5, width: 10, height: 10 }, paint(color, { stroke: 2 }));
				c.restore();
				return;
			}
			case 'flowers': {
				c.saveLayer(paint('#000', { alpha: 0.14 }));
				for (let k = 0; k < 5; k++) {
					const ang = (k * 2 * Math.PI) / 5 + rot / 57;
					c.drawCircle(x + Math.cos(ang) * 11, y + Math.sin(ang) * 11, 9, paint(color));
				}
				c.drawCircle(x, y, 6, paint(colors[2] ?? '#FCD34D'));
				c.restore();
				return;
			}
			case 'sun': {
				c.saveLayer(paint('#000', { alpha: 0.12 }));
				c.drawCircle(x, y, 16, paint(colors[0] ?? accent));
				for (let k = 0; k < 10; k++) {
					const ang = (k * Math.PI) / 5;
					c.drawLine(x + Math.cos(ang) * 22, y + Math.sin(ang) * 22, x + Math.cos(ang) * 32, y + Math.sin(ang) * 32, paint(colors[0] ?? accent, { stroke: 3 }));
				}
				c.restore();
				return;
			}
			case 'confetti': {
				c.saveLayer(paint('#000', { alpha: 0.16 }));
				for (let k = 0; k < 4; k++) {
					const cx = x + (r() - 0.5) * 110, cy = y + (r() - 0.5) * 110;
					if (k % 2) c.drawCircle(cx, cy, 5, paint(col(i + k)));
					else { c.save(); c.translate(cx, cy); c.rotate(r() * 180, 0, 0); c.drawRect({ x: -8, y: -3, width: 16, height: 6 }, paint(col(i + k))); c.restore(); }
				}
				c.restore();
				return;
			}
		}
	});
}
