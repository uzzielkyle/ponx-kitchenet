# Ponx's KitcheNet — Branding Spec

Personality: **homey + premium**. Warm, calm, uncluttered. Purple is reserved for actions, highlights, and the brand mark. No decoration, patterns, or emoji in UI chrome.

## 1. Logo
- **Mark:** a solid chef hat (classic toque, three puffs), no outlines, with "PK" (Plus Jakarta Sans ExtraBold, as paths) knocked out of the hat band. Single color, works at 24px. App/store/social logo: white mark on a #7C3AED rounded square; files and sizes in `branding/README.md` (owner decision 2026-12-08).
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

## 7. Collage & receipts (owner decisions 2026-12-08)
- **Layouts** (Settings default, per post on Preview): Hero + grid · Even grid · Bento (first dish 2×2) · Magazine (big photos, names on the photo, first dish 2 wide) · Menu board (thumbnail, name, dotted leader, price) · Few photos + list (photo strip of up to 4 dishes with photos, then the full list) · Text only (1–2 columns).
- Small neighbouring sections in the photo layouts share one row (e.g. Ulam | Dessert · Drinks).
- **Photos have square corners.** Prices on photos are **round badges** (accent circle, white ring); in list layouts prices are plain text after a dotted leader.
- **Occasion themes** (`collageThemes` in tokens.ts, auto by delivery date in `domain/theme`, changeable per post): Christmas (Dec 1–25, parol), New Year (Dec 26–Jan 2, confetti), Chinese New Year (lunar table to 2035, coins), Valentine's (Feb 7–14, hearts), Holy Week (Palm Sunday–Easter, palms), Summer (Mar 20–May 31, sun), Mother's Day week (flowers), Father's Day week (stripes), Independence Day (Jun 8–12, sun and stars), Undas (Oct 28–Nov 2, candles); manual only: Back to school, Vacation, Birthday, Wedding. All light backgrounds; text, muted text, badges and cards are tested at ≥ 4.5:1.
- **Everyday backgrounds** (Everyday theme): food doodles, banig weave, soft color wash, plain white. Motifs are faint vector shapes drawn behind everything.
- Header: uploaded logo + business name (Fraunces 700) + tagline (Fraunces 400) left; title right in the theme accent; page "n / N".
- Section headings: category name as written, Fraunces 700, thin rule. Dishes without photos become tint cards with the name in Fraunces.
- Footer: editable, default "{page} · {contact}".
- Receipts: business logo (if any) + business name in Fraunces, then "Order Slip" / "Acknowledgment Receipt", tabular amounts right-aligned, footer "Not an official receipt. Salamat po! 💜".
- App screens: the Menu tab header shows the logo + business name once a logo is uploaded.

## 8. Voice
- Simple English + familiar Taglish terms (Utang, Kulang, Bayad, Salamat po). Polite ("po") in customer-facing text, plain in UI labels.
- Buttons are verbs: "Share menu", "Record bayad", "Sync now".

## 9. Implementation
- Single source: `src/theme/tokens.ts` (both modes) consumed by nativewind config and Skia renderers.
- Theme via `useColorScheme()`; no in-app toggle.

---
Implementation note: status text on tints uses `success-ink` / `warning-ink` / `danger-ink` tokens, because #16A34A and #D97706 are below 4.5:1 as text on white. The brand fills stay as listed.
