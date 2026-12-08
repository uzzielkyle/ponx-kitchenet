import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildVariants, buildVariant, frameFor, LAYOUT_STYLES, type LayoutItem, type Aspect, type Page, type Rect } from './index.ts';

const cats = [
  { id: 'ulam', name: 'Ulam', order: 1, tier: 'main' as const },
  { id: 'rice', name: 'Rice Meals', order: 2, tier: 'main' as const },
  { id: 'dessert', name: 'Dessert', order: 3, tier: 'side' as const },
  { id: 'drinks', name: 'Drinks', order: 4, tier: 'side' as const },
];

function menu(counts: number[], highlights = 0): LayoutItem[] {
  const out: LayoutItem[] = [];
  counts.forEach((n, ci) => {
    for (let i = 0; i < n; i++) {
      const c = cats[ci];
      out.push({
        id: `${c.id}-${i}`, name: `${c.name} ${i}`, price: 12000, categoryId: c.id, categoryName: c.name,
        categoryOrder: c.order, tier: c.tier, isHighlight: ci === 0 && i < highlights,
        isBestSeller: i === 1, showInCollage: true, hasPhoto: i % 2 === 0,
      });
    }
  });
  return out;
}

const inside = (r: Rect, b: Rect) => r.x >= b.x - 0.5 && r.y >= b.y - 0.5 && r.x + r.w <= b.x + b.w + 0.5 && r.y + r.h <= b.y + b.h + 0.5;
const overlap = (a: Rect, b: Rect) => a.x < b.x + b.w - 0.5 && b.x < a.x + a.w - 0.5 && a.y < b.y + b.h - 0.5 && b.y < a.y + a.h - 0.5;

function check(pages: Page[], aspect: Aspect, expectedItems: number, stripRepeats = false) {
  const { body } = frameFor(aspect);
  const rects: Rect[][] = pages.map((p) => [...p.highlights.map((t) => t.rect), ...p.sections.flatMap((s) => [s.heading, ...s.tiles.map((t) => t.rect)])]);
  for (const rs of rects) {
    for (const r of rs) assert.ok(inside(r, body), `out of bounds ${JSON.stringify(r)}`);
    for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) assert.ok(!overlap(rs[i], rs[j]), 'overlap');
  }
  const ids = pages.flatMap((p) => [...(stripRepeats ? [] : p.highlights), ...p.sections.flatMap((s) => s.tiles)].map((t) => t.item.id));
  assert.equal(new Set(ids).size, ids.length, 'duplicate item');
  assert.equal(ids.length, expectedItems, 'missing items');
  for (const p of pages) for (const s of p.sections) for (const t of s.tiles) assert.ok(t.rect.w >= 150, 'tile too small');
}

for (const style of LAYOUT_STYLES) {
  for (const aspect of ['1:1', '3:4'] as const) {
    for (const [counts, hl] of [[[1], 0], [[3], 1], [[4, 2], 2], [[6, 4, 3, 2], 3], [[6, 4, 3, 2], 0], [[12, 8, 6, 6], 2], [[20], 1]] as [number[], number][]) {
      test(`${style} ${aspect} ${counts.join('/')} hl=${hl}`, () => {
        const items = menu(counts, hl);
        // Photo-strip layouts list every dish below the strip, so strip dishes appear twice.
        for (const v of buildVariants(items, aspect, style)) check(v.pages, aspect, items.length, style === 'mixed' || style === 'classicSplit' || style === 'classicStrip');
      });
    }
  }
}

test('bento features the first dish at 2×2; text rows have no photo', () => {
  const b = buildVariant(menu([6], 0), '1:1', 'compact', 'bento').pages[0]!.sections[0]!.tiles;
  assert.ok(Math.abs(b[0]!.rect.w - (2 * b[1]!.rect.w + 20)) < 1);
  const t = buildVariant(menu([6], 0), '1:1', 'compact', 'text').pages[0]!.sections[0]!.tiles;
  assert.ok(t.every((x) => x.photo === null && x.size === 'row'));
});

test('mixed: photo strip of up to 4 dishes with photos, every dish still in the list', () => {
  const items = menu([6, 4, 3, 2], 1);
  const p = buildVariant(items, '3:4', 'compact', 'mixed').pages;
  assert.ok(p[0]!.highlights.length > 0 && p[0]!.highlights.length <= 4);
  assert.ok(p[0]!.highlights.every((h) => h.item.hasPhoto));
  assert.equal(p.flatMap((x) => x.sections.flatMap((s) => s.tiles)).length, items.length);
});

test('highlights only on page 1, capped at 3', () => {
  const v = buildVariant(menu([8, 6, 4, 4], 5), '3:4', 'compact');
  assert.ok(v.pages[0].highlights.length <= 3);
  for (const p of v.pages.slice(1)) assert.equal(p.highlights.length, 0);
});

test('page 1 hero band spans the full width above every section', () => {
  for (const aspect of ['1:1', '3:4'] as const) {
    const { body } = frameFor(aspect);
    for (const n of [1, 2, 3]) {
      const p = buildVariant(menu([6, 4, 3, 2], n), aspect, 'compact').pages[0];
      assert.equal(p.highlights.length, n);
      const left = Math.min(...p.highlights.map((t) => t.rect.x));
      const right = Math.max(...p.highlights.map((t) => t.rect.x + t.rect.w));
      assert.ok(Math.abs(left - body.x) < 1 && Math.abs(right - (body.x + body.w)) < 1, 'hero spans the body width');
      const heroBottom = Math.max(...p.highlights.map((t) => t.rect.y + t.rect.h));
      for (const s of p.sections) assert.ok(s.heading.y >= heroBottom, 'sections sit below the hero');
    }
  }
});

test('section titles keep their category casing; neighbouring side sections share a block', () => {
  const v = buildVariant(menu([2, 2, 1, 1], 0), '1:1', 'compact');
  assert.deepEqual(v.pages.flatMap((p) => p.sections.map((s) => s.title)), ['Ulam', 'Rice Meals', 'Dessert · Drinks']);
});

test('a small menu with highlights fits one post (hero shrinks if needed)', () => {
  for (const aspect of ['1:1', '3:4'] as const) {
    const v = buildVariant(menu([3, 0, 1, 1], 2), aspect, 'compact');
    assert.equal(v.pages.length, 1, aspect);
  }
});

test('sections are not split when they fit', () => {
  const v = buildVariant(menu([6, 4, 3, 2], 2), '1:1', 'compact');
  const titles = v.pages.flatMap((p) => p.sections.map((s) => s.title));
  assert.ok(!titles.some((t) => t.includes('(cont.)')));
});

test('roomy never uses fewer pages than compact', () => {
  const items = menu([6, 4, 3, 2], 2);
  assert.ok(buildVariant(items, '1:1', 'roomy').pages.length >= buildVariant(items, '1:1', 'compact').pages.length);
});

test('report page counts', () => {
  for (const aspect of ['1:1', '3:4'] as const) {
    for (const v of buildVariants(menu([6, 4, 3, 2], 2), aspect)) {
      console.log(aspect, v.id, v.pages.map((p) => p.sections.map((s) => `${s.title}:${s.tiles.length}@${Math.round(s.tiles[0].rect.w)}`).join(' | ')));
    }
  }
});

test('small neighbouring sections share a row in photo grids, not in lists', () => {
  const hero = buildVariant(menu([2, 2], 0), '1:1', 'compact', 'grid').pages[0]!.sections;
  assert.equal(hero.length, 2);
  assert.equal(hero[0]!.heading.y, hero[1]!.heading.y, 'side by side');
  assert.ok(hero[1]!.heading.x > hero[0]!.heading.x);
  const list = buildVariant(menu([2, 2], 0), '1:1', 'compact', 'text').pages[0]!.sections;
  assert.ok(list[1]!.heading.y > list[0]!.heading.y, 'stacked');
});

test('layout switches: no grouping = one untitled list; no titles = no heading room; no header = taller body', () => {
  const items = menu([6, 4, 3], 0);
  const flat = buildVariant(items, '1:1', 'compact', 'classic', { group: false, titles: true, header: true }).pages;
  assert.equal(flat.flatMap((p) => p.sections).length, flat.length);
  assert.ok(flat.every((p) => p.sections.every((s) => s.title === '' && s.heading.h === 0)));
  const untitled = buildVariant(items, '1:1', 'compact', 'classic', { group: true, titles: false, header: true }).pages;
  assert.ok(untitled.flatMap((p) => p.sections).every((s) => s.heading.h === 0));
  assert.ok(frameFor('1:1', 'classic', false).body.h > frameFor('1:1', 'classic', true).body.h);
  for (const ps of [flat, untitled]) check(ps, '1:1', items.length);
});
