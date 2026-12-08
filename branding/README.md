# Ponx's KitcheNet — logo

Solid white chef hat (classic three-puff toque) with **PK** knocked out of the hat band, on purple `#7C3AED`. No outlines, no wordmark, no font dependency: "PK" is Plus Jakarta Sans ExtraBold converted to paths.

All files are generated from one script. Do not edit them by hand:

```sh
uv run --with fonttools --with skia-pathops scripts/gen-brand.py   # needs rsvg-convert + node_modules
```

| File | Size | Use |
|---|---|---|
| `logo.svg` | 1024 vector | **Master.** Purple rounded square + white mark |
| `logo-1024.png` | 1024 | Master as PNG (transparent corners) |
| `logo-mark-white.svg` / `logo-mark-white-1024.png` | vector / 1024 | Monochrome: white mark on transparent |
| `logo-mark-purple.svg` | vector | Purple mark on transparent (light backgrounds) |
| `app-icon-1024.png` | 1024 | App icon, full-bleed square (the OS applies its own mask) |
| `android-adaptive-foreground.png` | 1024 | Adaptive icon foreground: white mark inside the 66% safe zone, transparent |
| `android-adaptive-background.png` | 1024 | Adaptive icon background: solid `#7C3AED` |
| `android-adaptive-monochrome.png` | 1024 | Android 13+ themed-icon layer |
| `play-store-512.png` | 512 | Google Play listing icon (full-bleed; Play rounds the corners) |
| `facebook-profile-720.png` | 720 | Facebook page profile picture (full-bleed; FB crops to a circle, the mark stays inside it) |

The script also regenerates the app copies that `app.json` points to (`assets/images/icon.png`, `android-icon-*.png`, `splash-icon.png`, `favicon.png`), the SVGs in `assets/brand/` (mark + lockups, see `docs/branding.md`), and `src/theme/brand.ts` (the in-app mark).
