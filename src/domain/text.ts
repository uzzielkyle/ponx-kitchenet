/** Greedy word wrap to at most maxLines; the last line ends with "…" if text was cut. */
export function wrapText(text: string, maxWidth: number, maxLines: number, measure: (s: string) => number): string[] {
	const words = text.trim().split(/\s+/).filter(Boolean);
	const lines: string[] = [];
	let cur = '';
	let i = 0;
	for (; i < words.length; i++) {
		const next = cur ? `${cur} ${words[i]}` : words[i]!;
		if (measure(next) <= maxWidth || !cur) {
			cur = next;
			continue;
		}
		lines.push(cur);
		cur = words[i]!;
		if (lines.length === maxLines) break;
	}
	if (lines.length < maxLines && cur) { lines.push(cur); cur = ''; i = words.length; }
	const cut = i < words.length || lines.some((l) => measure(l) > maxWidth);
	if (cut && lines.length) {
		let last = lines[lines.length - 1]!;
		while (last.length > 1 && measure(last + '…') > maxWidth) last = last.slice(0, -1).trimEnd();
		lines[lines.length - 1] = last + '…';
	}
	return lines;
}
