"""Generates the logo: branding/ (master SVG + PNG exports), assets/brand/*.svg, assets/images/*.png.
Run: uv run --with fonttools --with skia-pathops scripts/gen-brand.py   (needs rsvg-convert and node_modules installed)"""
import os, subprocess, tempfile
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.boundsPen import BoundsPen
import pathops

ROOT = Path(__file__).resolve().parent.parent
FONTS = Path(os.environ.get('PJS_DIR', ROOT / 'node_modules/@expo-google-fonts/plus-jakarta-sans'))
F_MARK = FONTS / '800ExtraBold/PlusJakartaSans_800ExtraBold.ttf'   # "PK" in the hat band (logo only)
F_WORD = FONTS / '600SemiBold/PlusJakartaSans_600SemiBold.ttf'     # wordmark, per branding.md
BRAND = ROOT / 'branding'; BRAND.mkdir(exist_ok=True)
ASSETS = ROOT / 'assets/brand'; ASSETS.mkdir(parents=True, exist_ok=True)
IMG = ROOT / 'assets/images'
TEXT, PRIMARY, WHITE = '#1C1A1F', '#7C3AED', '#FFFFFF'

def num(v): return f'{v:.2f}'.rstrip('0').rstrip('.')

class Font:
    def __init__(self, path):
        self.f = TTFont(path); self.gs = self.f.getGlyphSet(); self.cmap = self.f.getBestCmap()
        self.cap = self.f['OS/2'].sCapHeight; self.upm = self.f['head'].unitsPerEm
    def glyph(self, ch): return self.gs[self.cmap[ord(ch)]]
    def path(self, s, sc, x, y, track=0.0):
        d = []
        for ch in s:
            pen = SVGPathPen(self.gs, ntos=num)
            self.glyph(ch).draw(TransformPen(pen, (sc, 0, 0, -sc, x, y)))
            d.append(pen.getCommands()); x += self.glyph(ch).width * sc + track
        return ' '.join(d), x
    def ink_box(self, s, sc, track=0.0):
        x = 0; lo = hi = None
        for ch in s:
            b = BoundsPen(self.gs); self.glyph(ch).draw(b)
            lo = x + b.bounds[0] * sc if lo is None else lo; hi = x + b.bounds[2] * sc
            x += self.glyph(ch).width * sc + track
        return lo, hi

# ---- Mark, 100x100 box. Solid toque: crown = three puffs + body; band with "PK" knocked out. ----
# Shapes are merged with boolean ops, so each part is one plain nonzero-fill path (no overlaps, no fill-rule tricks).
K = 0.5523  # cubic circle constant
def circle(pen, cx, cy, r):
    k = K * r
    pen.moveTo((cx + r, cy))
    pen.curveTo((cx + r, cy + k), (cx + k, cy + r), (cx, cy + r))
    pen.curveTo((cx - k, cy + r), (cx - r, cy + k), (cx - r, cy))
    pen.curveTo((cx - r, cy - k), (cx - k, cy - r), (cx, cy - r))
    pen.curveTo((cx + k, cy - r), (cx + r, cy - k), (cx + r, cy))
    pen.closePath()
def poly(pen, pts):
    pen.moveTo(pts[0]); [pen.lineTo(q) for q in pts[1:]]; pen.closePath()
def round_rect(pen, x, y, w, h, r):
    k = K * r
    pen.moveTo((x + r, y)); pen.lineTo((x + w - r, y))
    pen.curveTo((x + w - r + k, y), (x + w, y + r - k), (x + w, y + r)); pen.lineTo((x + w, y + h - r))
    pen.curveTo((x + w, y + h - r + k), (x + w - r + k, y + h), (x + w - r, y + h)); pen.lineTo((x + r, y + h))
    pen.curveTo((x + r - k, y + h), (x, y + h - r + k), (x, y + h - r)); pen.lineTo((x, y + r))
    pen.curveTo((x, y + r - k), (x + r - k, y), (x + r, y)); pen.closePath()
def to_d(path):
    pen = SVGPathPen(None, ntos=num); path.draw(pen); return pen.getCommands()
def union(path):
    return pathops.simplify(path, fix_winding=True)

crown = pathops.Path(); cp = crown.getPen()
for cx, cy, r in [(29, 43, 15), (50, 31, 20), (71, 43, 15)]: circle(cp, cx, cy, r)
poly(cp, [(20, 46), (80, 46), (76.5, 60), (23.5, 60)])
CROWN = to_d(union(crown))

BX, BY, BW, BH, BR = 22, 64, 56, 26, 5   # band (gap of 4 under the crown)
fm = Font(F_MARK); cap = 15.5; sc = cap / fm.cap; track = 0.6
lo, hi = fm.ink_box('PK', sc, track)
x0 = BX + BW / 2 - (hi - lo) / 2 - lo; y0 = BY + BH / 2 + cap / 2
letters = pathops.Path(); lp = letters.getPen(); x = x0
for ch in 'PK':
    fm.glyph(ch).draw(TransformPen(lp, (sc, 0, 0, -sc, x, y0))); x += fm.glyph(ch).width * sc + track
band = pathops.Path(); round_rect(band.getPen(), BX, BY, BW, BH, BR)
BAND = to_d(pathops.op(band, union(letters), pathops.PathOp.DIFFERENCE, fix_winding=True))
MARK_BOX = (14, 11, 86, 90)  # ink bounds: x 14..86, y 11..90

def mark(color, tx=0, ty=0, s=1):
    t = f' transform="translate({num(tx)} {num(ty)}) scale({num(s)})"' if (tx or ty or s != 1) else ''
    return (f'<g fill="{color}"{t}><path d="{CROWN}"/><path d="{BAND}"/></g>')

def svg(w, h, body, vb=None):
    vb = vb or f'0 0 {num(w)} {num(h)}'
    return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" width="{num(w)}" height="{num(h)}">{body}</svg>\n'

def centered(color, size, frac, cy_bias=0.0):
    """Mark scaled so its ink height = frac*size, centred on the ink box."""
    x0, y0, x1, y1 = MARK_BOX; s = frac * size / (y1 - y0)
    tx = size / 2 - s * (x0 + x1) / 2; ty = size / 2 - s * (y0 + y1) / 2 + cy_bias * size
    return mark(color, tx, ty, s)

def write(path, text): path.write_text(text); return path
def png(src_svg_text, out, size):
    with tempfile.NamedTemporaryFile('w', suffix='.svg', delete=False) as t: t.write(src_svg_text)
    subprocess.run(['rsvg-convert', '-w', str(size), '-h', str(size), '-o', str(out), t.name], check=True)
    os.unlink(t.name)

S = 1024
ROUNDED = f'<rect width="{S}" height="{S}" rx="232" fill="{PRIMARY}"/>'   # rounded-square container
FULL = f'<rect width="{S}" height="{S}" fill="{PRIMARY}"/>'               # full bleed: store/launcher masks it
LOGO = svg(S, S, ROUNDED + centered(WHITE, S, 0.60))
SQUARE = svg(S, S, FULL + centered(WHITE, S, 0.56))
ADAPTIVE_FG = svg(S, S, centered(WHITE, S, 0.44))       # inside the 66% safe circle
ADAPTIVE_BG = svg(S, S, FULL)
MONO = svg(S, S, centered(WHITE, S, 0.44))
SPLASH = svg(S, S, centered(PRIMARY, S, 0.80))

# branding/ — master + exports
write(BRAND / 'logo.svg', LOGO)
write(BRAND / 'logo-mark-white.svg', svg(72, 79, mark(WHITE), '14 11 72 79'))
write(BRAND / 'logo-mark-purple.svg', svg(72, 79, mark(PRIMARY), '14 11 72 79'))
png(LOGO, BRAND / 'logo-1024.png', 1024)
png(SQUARE, BRAND / 'app-icon-1024.png', 1024)
png(SQUARE, BRAND / 'play-store-512.png', 512)
png(SQUARE, BRAND / 'facebook-profile-720.png', 720)
png(ADAPTIVE_FG, BRAND / 'android-adaptive-foreground.png', 1024)
png(ADAPTIVE_BG, BRAND / 'android-adaptive-background.png', 1024)
png(MONO, BRAND / 'android-adaptive-monochrome.png', 1024)
png(svg(72, 79, mark(WHITE), '14 11 72 79').replace('width="72" height="79"', 'width="1024" height="1024"').replace('viewBox="14 11 72 79"', 'viewBox="3 0.5 94 94"'), BRAND / 'logo-mark-white-1024.png', 1024)

# app.json targets (same paths as before)
for name, src in [('icon', SQUARE), ('android-icon-foreground', ADAPTIVE_FG), ('android-icon-background', ADAPTIVE_BG),
                  ('android-icon-monochrome', MONO), ('splash-icon', SPLASH), ('favicon', LOGO)]:
    png(src, IMG / f'{name}.png', 1024 if name != 'favicon' else 196)

# assets/brand — mark + lockups (branding.md §1)
write(ASSETS / 'mark.svg', svg(64, 64, mark(PRIMARY, 32 - 0.81 * 50, 32 - 0.81 * 50.5, 0.81)))
write(ASSETS / 'mark-white.svg', svg(64, 64, mark(WHITE, 32 - 0.81 * 50, 32 - 0.81 * 50.5, 0.81)))
fw = Font(F_WORD)
def wordmark(size):
    sc = size / fw.upm
    a, xa = fw.path("Ponx's Kitche", sc, 0, 0); b, xb = fw.path('Net', sc, xa, 0)
    return f'<path fill="{TEXT}" d="{a}"/><path fill="{PRIMARY}" d="{b}"/>', xb
M64 = mark(PRIMARY, 32 - 0.81 * 50, 32 - 0.81 * 50.5, 0.81)
wm, ww = wordmark(40); gap = 32
write(ASSETS / 'lockup-horizontal.svg', svg(64 + gap + ww, 64, f'{M64}<g transform="translate({64 + gap} 46)">{wm}</g>'))
wm2, ww2 = wordmark(32); W = max(ww2, 96)
write(ASSETS / 'lockup-stacked.svg', svg(W, 128, f'<g transform="translate({num((W - 64) / 2)} 0)">{M64}</g><g transform="translate({num((W - ww2) / 2)} 116)">{wm2}</g>'))

# src/theme/brand.ts — same mark for in-app Svg/Skia drawing
(ROOT / 'src/theme/brand.ts').write_text(
    '// Generated by scripts/gen-brand.py — do not edit by hand.\n'
    '/** Chef-hat mark in a 100×100 box (ink x 14–86, y 11–90). Solid fill, nonzero rule; no strokes. */\n'
    f"export const MARK_PATHS = [\n\t'{CROWN}',\n\t'{BAND}',\n] as const;\n"
    'export const MARK_BOX = 100;\n')
print('ok')
