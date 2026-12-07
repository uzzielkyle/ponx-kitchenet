# Ponx's KitcheNet — Branding Spec

Personality: **homey + premium**. Warm, calm, uncluttered. Purple is reserved for actions, highlights, and the brand mark. No decoration, patterns, or emoji in UI chrome.

## 1. Logo
- **Mark:** a simple chef hat (toque) outline, rounded strokes, with "PK" set inside the hat band. Single color, works at 24px.
- **Wordmark:** "Ponx's Kitche**N**et" in Plus Jakarta Sans. "Ponx's Kitche" in text color, **"Net"** in primary purple (#7C3AED), SemiBold. The capital N stays capitalized.
- **Lockups:** horizontal (mark left, wordmark right, gap = 0.5× mark height) and stacked (mark above, centered).
- Clear space: ≥ height of the "P" on all sides. Min sizes: mark 24px, horizontal lockup 120px wide.
- Deliver as SVG in `assets/brand/`: `mark.svg`, `mark-white.svg`, `lockup-horizontal.svg`, `lockup-stacked.svg`. Draw them as clean vector paths (no raster).
- Don't: stretch, add shadows/gradients, recolor outside the palette, put on busy photos.

## 2. App icon (Android adaptive)
- Background: solid #7C3AED. Foreground: white chef-hat mark with "PK", centered in the 66% safe zone.
- Monochrome layer: the mark alone (Android 13 themed icons).
- Splash: white background (#1C1A1F in dark), mark in purple, centered, no text.

## 3. Typography
- Family: **Plus Jakarta Sans** (via `@expo-google-fonts/plus-jakarta-sans`). Weights: 400, 500, 600, 700 only.
- Main-phone scale (px / line-height / weight): Display 28/34/700 · Title 22/28/700 · Heading 18/24/600 · Body 16/24/400 · Label 14/20/500 · Caption 12/16/500.
- Field phone: base 18, everything scaled +2px; minimum touch target 56px.
- Prices: tabular numbers (`fontVariant: ['tabular-nums']`), SemiBold.
- Collage and receipt titles only: **Fraunces** serif (700 for names/titles/sections, 400 for the tagline), via `@expo-google-fonts/fraunces` (owner decision 2026-12-08). App screens stay Plus Jakarta Sans.

## 4. Color (follows system light/dark)

| Token | Light | Dark |
|---|---|---|
| bg | #FFFFFF | #121014 |
| surface | #FAFAFA | #1C1A1F |
| surface-raised | #FFFFFF | #252229 |
| border | #E7E5EA | #34303A |
| text | #1C1A1F | #F4F2F7 |
| muted | #6B6672 | #A19BAA |
| primary | #7C3AED | #A78BFA |
| primary-pressed | #6D28D9 | #8B5CF6 |
| primary-tint | #F3EEFE | #2A1F47 |
| on-primary | #FFFFFF | #121014 |
| success (Paid) | #16A34A | #4ADE80 |
| warning (Partial/Kulang) | #D97706 | #FBBF24 |
| danger (Utang) | #DC2626 | #F87171 |

- Text contrast ≥ 4.5:1 in both modes (verify in a unit test over the token table).
- Status always pairs color with a label/icon, never color alone.
- **Generated images (collage, receipts) are always light mode**, regardless of system theme.

## 5. Shape, space, elevation
- Radius: cards 16, inputs/buttons 12, chips/pills full. Collage photos 24.
- Spacing scale: 4, 8, 12, 16, 24, 32, 48. Screen padding 16 (Field 20).
- Elevation: borders over shadows. One soft shadow for sheets/modals only (light: `0 4 16 rgba(28,26,31,0.08)`; dark: none, use surface-raised).

## 6. Components
- **Primary button:** filled purple, on-primary text, 48px tall (56 Field). One per screen.
- **Secondary:** primary-tint fill, purple text. **Tertiary:** text-only purple.
- **Destructive:** danger outline; confirm dialog; offer undo snackbar where cheap.
- **Status chips:** tint background + colored text: Paid / Partial / Unpaid / Credit / Kulang.
- **Cards:** surface, 1px border, radius 16, 16 padding.
- **Price pill:** purple fill, white text, full radius.
- Icons: `lucide-react-native`, 1.75 stroke, 24px (28 Field). Best seller = filled star in warning color.
- Empty states: muted line icon + one sentence naming the next action + primary button.

## 7. Collage & receipts (food-first, owner decision 2026-12-08)
- White background, text #1C1A1F; purple for price tags, ★ badges and the title.
- Header: the business's uploaded logo (Settings → Collage) + business name (Fraunces 700) + tagline (Fraunces 400) left; title right ("Menu for {weekday}, {date}" by default; editable in Settings, per post on Preview); page "n / N" muted. Without a logo the name stands alone.
- Page 1: full-width hero band with 1–3 highlighted dishes, name over a dark fade on the photo, price tag bottom-right. The band shrinks (42% → 22% of the body) only when that keeps the menu to fewer posts.
- Section headings: category name as written, Fraunces 700, thin gray rule to the right. Neighbouring side sections share one block ("Dessert · Drinks").
- Tiles: photo radius 20, price tag on the photo, name 600 below. A dish without a photo becomes a tint card with its name in Fraunces (no placeholder art).
- Footer: editable, default "{page} · {contact}"; separators around empty parts are dropped.
- Receipts: business logo (if any) + business name in Fraunces, then "Order Slip" / "Acknowledgment Receipt", tabular amounts right-aligned, footer "Not an official receipt. Salamat po! 💜".
- App screens: the Menu tab header shows the logo + business name once a logo is uploaded; the KitcheNet wordmark until then.

## 8. Voice
- Simple English + familiar Taglish terms (Utang, Kulang, Bayad, Salamat po). Polite ("po") in customer-facing text, plain in UI labels.
- Buttons are verbs: "Share menu", "Record bayad", "Sync now".

## 9. Implementation
- Single source: `src/theme/tokens.ts` (both modes) consumed by nativewind config and Skia renderers.
- Theme via `useColorScheme()`; no in-app toggle.

---
Implementation note: status text on tints uses `success-ink` / `warning-ink` / `danger-ink` tokens, because #16A34A and #D97706 are below 4.5:1 as text on white. The brand fills stay as listed.
