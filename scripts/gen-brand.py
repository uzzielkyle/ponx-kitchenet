"""Generates assets/brand/*.svg and the Android icon PNGs. Run: uv run --with fonttools scripts/gen-brand.py"""
import subprocess
from pathlib import Path
from fontTools.ttLib import TTFont
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen

ROOT = Path(__file__).resolve().parent.parent
FONT = ROOT / 'node_modules/@expo-google-fonts/plus-jakarta-sans/600SemiBold/PlusJakartaSans_600SemiBold.ttf'
OUT = ROOT / 'assets/brand'; OUT.mkdir(parents=True, exist_ok=True)
IMG = ROOT / 'assets/images'
TEXT, PRIMARY = '#1C1A1F', '#7C3AED'

# Chef hat (toque) in a 64x64 box: puffed crown + band with "PK" drawn as strokes.
MARK = ('<g fill="none" stroke="{c}" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">'
        '<path d="M18 36C9 35 7 25 14 21C14 13 23 9 29 13C31 7 41 7 43 13C49 9 57 15 53 22C60 26 56 36 46 36"/>'
        '<rect x="18" y="36" width="28" height="18" rx="3"/>'
        '<path d="M25 50V40h4a3 3 0 0 1 0 6h-4M36 40v10M42 40l-6 5 6 5" stroke-width="3"/></g>')

def text_path(s, size):
    f = TTFont(FONT); gs = f.getGlyphSet(); cmap = f.getBestCmap(); upm = f['head'].unitsPerEm
    sc = size / upm; x = 0; d = []
    for ch in s:
        g = cmap[ord(ch)]
        pen = SVGPathPen(gs)
        gs[g].draw(TransformPen(pen, (sc, 0, 0, -sc, x, 0)))
        d.append(pen.getCommands()); x += gs[g].width * sc
    return ' '.join(d), x

def wordmark(size):
    a, wa = text_path("Ponx's Kitche", size)
    b, wb = text_path('Net', size)
    return (f'<path fill="{TEXT}" d="{a}"/><g transform="translate({wa:.2f} 0)"><path fill="{PRIMARY}" d="{b}"/></g>', wa + wb)

def svg(w, h, body): return f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w:.0f} {h:.0f}" width="{w:.0f}" height="{h:.0f}">{body}</svg>\n'

(OUT / 'mark.svg').write_text(svg(64, 64, MARK.format(c=PRIMARY)))
(OUT / 'mark-white.svg').write_text(svg(64, 64, MARK.format(c='#FFFFFF')))
wm, ww = wordmark(40)  # cap height ~ 28 at 40px
gap = 32  # 0.5 x mark height
(OUT / 'lockup-horizontal.svg').write_text(svg(64 + gap + ww, 64, f'{MARK.format(c=PRIMARY)}<g transform="translate({64 + gap} 46)">{wm}</g>'))
wm2, ww2 = wordmark(32)
W = max(ww2, 96)
(OUT / 'lockup-stacked.svg').write_text(svg(W, 128, f'<g transform="translate({(W - 64) / 2:.2f} 0)">{MARK.format(c=PRIMARY)}</g><g transform="translate({(W - ww2) / 2:.2f} 116)">{wm2}</g>'))

# Android adaptive icon: 1024 canvas, mark inside the 66% safe zone (~ 440px wide).
def icon(name, body, bg=None):
    rect = f'<rect width="1024" height="1024" fill="{bg}"/>' if bg else ''
    p = OUT / f'_{name}.svg'
    p.write_text(svg(1024, 1024, rect + body))
    subprocess.run(['rsvg-convert', '-w', '1024', '-h', '1024', '-o', str(IMG / f'{name}.png'), str(p)], check=True)
    p.unlink()
placed = lambda c: f'<g transform="translate(292 272) scale(6.9)">{MARK.format(c=c)}</g>'
icon('android-icon-foreground', placed('#FFFFFF'))
icon('android-icon-background', '', PRIMARY)
icon('android-icon-monochrome', placed('#000000'))
icon('icon', placed('#FFFFFF'), PRIMARY)
icon('splash-icon', placed(PRIMARY))
icon('favicon', placed('#FFFFFF'), PRIMARY)
print('ok', ww, ww2)
