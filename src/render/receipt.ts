import { ImageFormat } from '@shopify/react-native-skia';
import { imageColors as C } from '../theme/tokens';
import { peso } from '../domain/money.ts';
import { loadFaces, loadImage, font, width, drawContain, drawLines, drawHeart, paint, surface } from './skiaKit';

export interface ReceiptData {
	kind: 'slip' | 'ack';
	number: string;
	date: string; // display text
	customer: string;
	business: string;
	contact: string;
	logo: string | null; // uri
	lines: { qty: number; name: string; amount: number }[];
	total: number;
	previousBalance: number;
	payments: { label: string; amount: number }[]; // ack only
	remaining: number; // + still due, − credit
}

const W = 1080, M = 72;

/** Order Slip / Acknowledgment Receipt PNG, 1080 wide, always light (branding §7). */
export async function renderReceipt(d: ReceiptData): Promise<{ png: Uint8Array; base64: string }> {
	const tf = await loadFaces();
	const body = font(tf[500], 32), bold = font(tf[700], 32), small = font(tf[500], 26), title = font(tf[700], 48);
	const rows = d.lines.length + (d.kind === 'ack' ? d.payments.length + 2 : 0);
	const H = 760 + rows * 52 + Math.max(0, d.lines.filter((l) => width(body, `${l.qty}× ${l.name}`) > W - 2 * M - 260).length) * 44;
	const s = surface(W, H);
	const c = s.getCanvas();
	c.drawRect({ x: 0, y: 0, width: W, height: H }, paint(C.bg));
	const right = (t: string, y: number, f = body, color: string = C.text) => c.drawText(t, W - M - width(f, t), y, paint(color), f);

	// The business's own header: logo (if uploaded) above its name in the collage serif.
	const logo = await loadImage(d.logo);
	if (logo) drawContain(c, logo, (W - 110) / 2, 40, 110, 110);
	let ns = 44;
	while (ns > 26 && width(font(tf.serif, ns), d.business) > W - 2 * M) ns -= 1;
	const nf = font(tf.serif, ns);
	c.drawText(d.business, (W - width(nf, d.business)) / 2, logo ? 196 : 150, paint(C.text), nf);
	const t = d.kind === 'slip' ? 'Order Slip' : 'Acknowledgment Receipt';
	c.drawText(t, (W - width(title, t)) / 2, 280, paint(C.text), title);

	let y = 350;
	const meta = [`No. ${d.number}`, d.date, `For: ${d.customer}`];
	for (const m of meta) { c.drawText(m, M, y, paint(C.muted), small); y += 38; }
	y += 12;
	c.drawRect({ x: M, y, width: W - 2 * M, height: 2 }, paint(C.border));
	y += 56;

	for (const l of d.lines) {
		const n = drawLines(c, `${l.qty}× ${l.name}`, M, y, W - 2 * M - 260, 2, body, C.text, 44);
		right(peso(l.amount), y);
		y += 52 + (n - 1) * 44;
	}
	c.drawRect({ x: M, y: y - 24, width: W - 2 * M, height: 2 }, paint(C.border));
	y += 20;
	const row = (label: string, amount: number, f = body, color: string = C.text) => { c.drawText(label, M, y, paint(color), f); right(peso(Math.abs(amount)), y, f, color); y += 52; };
	if (d.lines.length) row(d.kind === 'slip' ? 'Total' : 'Order total', d.total, bold);
	if (d.kind === 'slip' && d.previousBalance !== 0) row(d.previousBalance > 0 ? 'Previous balance' : 'Previous credit', d.previousBalance, body, C.muted);
	if (d.kind === 'ack') row(d.previousBalance >= 0 ? 'Balance before payment' : 'Credit before payment', d.previousBalance, body, C.muted);
	if (d.kind === 'slip') {
		row(d.remaining >= 0 ? 'Amount due' : 'Credit left', d.remaining, bold, d.remaining > 0 ? C.text : C['success-ink']);
	} else {
		for (const p of d.payments) row(p.label, p.amount, body, C.muted);
		row(d.remaining > 0 ? 'Remaining balance' : d.remaining < 0 ? 'Credit left' : 'Fully paid', d.remaining, bold, d.remaining > 0 ? C['danger-ink'] : C['success-ink']);
	}

	// The brand font has no emoji glyphs, so the 💜 is drawn.
	const foot = 'Not an official receipt. Salamat po!';
	const contact = [d.business, d.contact].filter(Boolean).join(' · ');
	c.drawText(contact, (W - width(small, contact)) / 2, H - 92, paint(C.muted), small);
	const fx = (W - width(small, foot) - 34) / 2;
	c.drawText(foot, fx, H - 48, paint(C.muted), small);
	drawHeart(c, fx + width(small, foot) + 10, H - 70, 24, C.primary);

	const img = s.makeImageSnapshot();
	return { png: img.encodeToBytes(ImageFormat.PNG, 100), base64: img.encodeToBase64(ImageFormat.PNG, 100) };
}
