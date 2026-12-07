# Ponx's KitcheNet — Build Instructions

Read `context.md` first. This file says **how** to build the app. If the two files conflict, ask rather than guess.

**Working rules:** Build, don't re-plan. Follow the phases in order (P0→P4). Each reply: only new/changed files, complete and runnable; never repeat unchanged code. Ask only if a decision changes the data model or sync. Pure logic goes in `src/domain` with `node:test` tests (run: `node --experimental-strip-types --test`). Main phone = mother (everything); Field phone = delivery/POS. Done so far: `src/domain/layout` (collage engine, tested), `src/domain/money.ts`.

## 1. Stack

- **Expo** (latest SDK), TypeScript strict, Expo Router. EAS **development build** → Android APK (not Expo Go; native modules are required).
- **DB:** `expo-sqlite` + `drizzle-orm` (migrations via drizzle-kit). **UI state:** `zustand` (transient only).
- **Rendering:** `@shopify/react-native-skia` draws the collage and receipt PNGs offscreen.
- **Media/IO:** `expo-image-picker`, `expo-image-manipulator` (max 1600px, JPEG 0.85), `expo-file-system`, `expo-sharing`, `expo-clipboard`, `expo-document-picker`, `react-native-zip-archive`.
- **P2P:** `expo-nearby-connections` (fallback: a custom Kotlin Expo module wrapping `play-services-nearby`).
- **LAN:** `react-native-tcp-socket` (the Main phone runs a TCP server).
- **QR:** `react-native-qrcode-svg` (show) and `expo-camera` barcode scanning (read).
- **Crypto/compression:** `@noble/hashes`, `@noble/ciphers`, `fflate`. **Other:** `uuid` (v7), `date-fns`, `nativewind`, Jest.

No backend, cloud SDK, auth service, or analytics.

## 2. Architecture rules

- Pure logic lives in `src/domain/{layout,capacity,ledger,caption,sync}`, with no React or DB imports and full unit tests.
- DB access only through `src/db/repos`. Screens never write SQL.
- **Money is integer centavos.** Format only at display time (`₱1,250`).
- Every syncable row has: `id` (UUIDv7), `origin_device_id`, `seq` (the origin device's monotonic counter), `updated_at` (display only), and `deleted_at`.
- Routes live in `app/(main)/…` and `app/(field)/…`. A Field phone never mounts Main routes.
- Receipt and order numbers are per device, with a prefix: `M-000123`, `F1-000045`.

## 3. Data model

```
settings(key, value)   -- role, device_id, device_label, main_id, pair_key (Field phone), pin_hash,
                       -- business_name, page_name, contact_no, logo_path, caption templates, default_aspect, last_backup_at
devices(id, label, role, pair_key, paired_at, revoked_at)     -- Main only
peer_cursors(peer_id, last_seq_received, last_seq_acked)
categories(id, name, sort_order, tier 'main'|'side', show_in_collage, is_addon)   -- seed: Ulam, Rice Meals, Dessert, Drinks, Add-ons
dishes(id, name, category_id, default_price, is_best_seller, photo_path, notes, archived)
menus(id, delivery_date, aspect '1:1'|'3:4', status 'draft'|'posted'|'capacity_set'|'closed', show_price)
menu_items(id, menu_id, dish_id, price, is_highlight, capacity NULL, sort_order)
allocations(id, menu_item_id, field_id, qty)
customers(id, name, name_normalized, merged_into_id)
orders(id, number, menu_id, customer_id NULL, source 'online'|'walkin', received_at, note,
       assigned_field_id NULL, status 'open'|'delivered'|'cancelled', audited_at NULL)
order_lines(id, order_id, menu_item_id, qty, unit_price, filled_qty NULL,
            resolution NULL|'replaced'|'reduced'|'removed', replaced_by_line_id)
payments(id, number, customer_id, order_id NULL, amount, method 'cash'|'gcash'|'maya'|'other',
         reference, paid_at, audited_at NULL)
shift_closes(id, field_id, menu_id, summary_json, accepted_at)   -- Main-owned; written by Main at Accept
delivery_events(id, order_id, field_id, kind 'delivered', at)     -- Field-owned delivery marks
corrections(id, target_table, target_id, kind 'void'|'adjust'|'merge', amount NULL, into_id NULL, reason)  -- Main-owned
```

**Decided 2026-12-07:** `audited_at` is a Main-local column, never synced (Main never edits Field rows). Each device keeps a `next_seq` counter in settings, bumped in the same transaction as every syncable write. An order counts as delivered if any `delivery_events` row exists for it. Balances and reports apply `corrections`.

**Balance** = Σ charges (filled qty × price on non-cancelled orders) − Σ payments. Positive = utang; negative = advance. Always computed, never stored.

## 4. Sync (`src/domain/sync`)

**Ownership** (this prevents conflicts):
- **Main-owned** (Field phones get read-only copies): categories, dishes, menus, menu_items, allocations, customers, online orders, and their lines.
- **Field-owned** (created only by that Field phone): its walk-in orders and lines, payments, delivery marks (sent as `delivery_events` rows, not edits to Main orders), and proposed new customer names.
- The Main phone never edits Field phone rows. To fix one, it writes correction rows (void or adjust) that reference the original. This keeps an audit trail.

**Protocol** (the same across all transports):
1. Handshake: `{device_id, role, main_id, last_seq_received_from_you}`, authenticated with HMAC-SHA256 using `pair_key`. Reject unknown or revoked devices.
2. Each side sends its changes after the peer's cursor as a batch: `{from, seq_range, rows[], hmac}`, compressed with fflate. LAN payloads are also encrypted with XChaCha20-Poly1305 using `pair_key`.
3. The receiver upserts by `id` (idempotent; it ignores rows that violate ownership), then acks `seq`. Cursors advance only on ack.
4. **Main → Field phone sends a filtered slice only:** the current menu(s) (without photos), prices, that Field phone's allocations, its assigned deliveries with each customer's balance snapshot, and the customer name list.
5. Rows the Main phone receives from a Field phone carry `audited_at = NULL` until shift close.

**Transports** share one `SyncTransport` interface (`connect`, `send(bytes)`, `onReceive`, `close`). The Sync screen tries them in this order:
- **Nearby:** the Main phone advertises and the Field phone discovers. Strategy `P2P_STAR` (the Main phone is the hub). Use payloads under 1 MB; send photos never.
- **LAN/hotspot:** the Main phone turns on its phone hotspot and starts the TCP server. The Field phone scans the Main phone's QR, which holds `{ip, port, session_token}`, then connects. Messages are length-prefixed JSON frames.
- **QR:** used for pairing, plus small syncs as a paged multi-QR sequence ("1/4", "2/4"…; compress, then base45). If the data needs more than 8 codes, prompt the user to use Nearby or LAN instead.

**Pairing:** on the Main phone, Settings → Field phones → Add shows a QR with `{main_id, field_id, label, pair_key}`. The Field phone scans it, which sets its role to Field phone. Revoking a Field phone blocks all its future syncs.

Test: double delivery, out-of-order batches, interrupted transfers, a revoked device, and ownership violations.

## 5. Features

### 5.1 Glossary (Main)
Dishes grouped by category, with search. Each card shows the photo, name, price, and a ★ for best sellers. Add or edit: name, category, default price, photo (cropped square), best-seller toggle, notes. Archive (don't delete) dishes used in past menus. Categories can be renamed, reordered, and flagged.

### 5.2 Menu builder (Main)
Pick the date (default: tomorrow), then tap dishes to add them, or copy a previous menu. Per item: a price override and **Highlight** (max 3). Choose the aspect. A live preview shows the pages and caption. Share saves the PNGs and opens the share sheet; Copy caption copies it. Then mark the menu `posted`.

### 5.3 Collage layout engine (`src/domain/layout`, implemented + tested)
- Canvas 1080×1080 or 1080×1440; header (logo, "Menu for {date}", page n/N) and footer (page name · contact; no order cutoff — owner decision 2026-12-08) from Settings. 3:4 keeps content out of top/bottom 5%.
- **Highlights:** 1–3 dishes marked Highlight appear big, stacked in a **left column on page 1** (~40% width); they are not repeated in their sections.
- **Sections with headings** (ULAM, RICE MEALS, …) in category order; best sellers first in each section, then name.
- **Tile tiers:** categories are `main` (target 300px tiles) or `side` (target 210px). Tiles may shrink to 150px to fit more; shrinking costs a penalty.
- **Smart split:** sections are atomic (split only if one section can't fit a page alone → "ULAM (CONT.)"). DP over section boundaries minimizes `pageWeight·pages + shrink penalty + emptiness`. Variants: **compact** (fewest posts) and **roomy** (bigger tiles, may add a post); identical results collapse to one. She taps one.
- Tiles: rounded photo (24px), name below, purple price pill, ★ for best sellers, placeholder if no photo. White background, purple accents.

### 5.4 Caption (Taglish, editable template)
```
Good morning po! ☀️ Menu natin for {weekday}, {date} 🍽️
{per category} {CATEGORY}
 • {name}{★} – ₱{price}
Delivery: {weekday}, {date}
Order na po, PM lang! Salamat po 💜 — Ponx's KitcheNet
```
Outputs a full caption plus an optional caption per page. Highlights get a "⭐ Highlights:" line first.

### 5.5 Orders and capacity (Main)
- New order: name (autocomplete), tap items with a qty stepper, a note, **received at** (editable; FCFS uses it), and an assigned Field phone.
- Before cooking: a **demand view** showing the total ordered per item (the cooking guide).
- **Set cooked count**, prefilled with demand, then set per-Field phone allocations.
- Allocation (a pure function): `online_cap = capacity − Σ allocations`. Fill online lines sorted by `(received_at, id)`. Re-running it recomputes `filled_qty` but keeps resolutions the mother already made.
- **Kulang queue:** suggestions rank same category → enough remaining → price within ±20% → best seller → closest price. The actions are Replace, Reduce, or Remove, and "Copy message" gives the customer text: "Hi {name}! Sorry po, ubos na ang {dish}. Pwede po palitan ng {alt} (₱{price})?"
- A dashboard per item: cooked / allocated / online ordered / filled / remaining.

### 5.6 Payments, utang, customers
- Record a payment: customer, amount, method, reference, and date, optionally linked to an order. Unlinked payments apply to the oldest unpaid orders first; any excess becomes advance credit.
- The Utang list is sorted by amount and shows the oldest unpaid date. The customer ledger is a timeline with a running balance. Status chips: Paid / Partial / Unpaid / Credit.
- Autocomplete matches normalized names by prefix or fuzzy match (Levenshtein ≤ 2). The Main phone can merge duplicates. Field phone-proposed names show up at audit with merge suggestions.

### 5.7 Receipts (Skia PNG, 1080 wide)
An **Order Slip** (lines, total, previous balance, amount due) and an **Acknowledgment Receipt** (adds payments, method, and remaining balance or credit). Footer: "Not an official receipt. Salamat po! 💜"

### 5.8 Field app
Minimum 56px targets, 18px base font, high contrast, no nested menus.
- **Sell:** a grid of its allocated items showing what remains. Tap items into a cart, then Charge: optional name, then Paid / Partial / Utang, then the method. Items at zero are disabled.
- **Deliveries:** its assigned orders, each with the amount due (including the balance snapshot). Actions: Delivered, Collect.
- **Menu:** view only. **Summary:** sold vs allocated, cash and e-wallet totals, utang created.
- **Sync:** one button that tries Nearby, then LAN, then offers QR. It shows the last sync time.
- A Field phone can't edit the glossary, menus, prices, allocations, or other Field phones' data.

### 5.9 Audit / shift close (Main)
For each Field phone and menu: sales vs allocation, unsold servings (returned to remaining), collections by method, expected vs reported cash, new names, and delivery marks. **Accept** sets `audited_at`. Any differences get recorded as correction rows. Reports separate audited from unaudited totals.

### 5.10 Settings
Business name, logo, caption templates, default aspect, categories, Field phones (pair or revoke), PIN (required to change role or restore), **Backup / Restore** (a zip of the DB, photos, and Main identity, sent through the share sheet), and a backup reminder after 7 days.

## 6. Phases (each phase ships an APK; don't start the next until the current one passes)

| Phase | Scope | Done when |
|---|---|---|
| **P0** | Spike: `expo-nearby-connections` on 2 real Androids | Discovery, a 500 KB payload, a reconnect, and 10 sequential syncs all succeed. If not, build the Kotlin module |
| **P1** | Setup, theme, DB, glossary, menu builder, layout, collage + caption, backup | A 10-item menu becomes balanced PNGs + caption, shared in < 3 min; layout tests pass |
| **P2** | Customers, orders, demand view, cooked count, allocation, Kulang queue | 30 orders over 8 items with a shortfall resolve FCFS correctly |
| **P3** | Payments, ledger, utang, credit, merge, receipts | Balances correct across 3 menus with partial, advance, and FIFO payments |
| **P4** | Roles, pairing, sync (all 3 transports), Field app, audit | Full loop with 2 Field phones: allocate → sell offline → sync → audit. Re-sync is a no-op |

## 7. Quality

- No `any` in `src/domain`; ≥ 90% coverage there. Destructive actions need confirmation, with undo where cheap.
- Everything works in airplane mode (Nearby turns its own radios on). Test on a 2–3 GB RAM Android; render < 2s per page.
- Walk the user through enabling permissions and radios (Bluetooth, Wi-Fi, Location, Nearby devices).
- Labels: Glossary, Menu, Orders, Kulang, Bayad, Utang, Field phones, Sync, Audit, Settings. Empty states name the next action.

## 8. Theme

White/neutral base; purple is for actions and highlights only. bg `#FFFFFF`, surface `#FAFAFA`, border `#E7E5EA`, text `#1C1A1F`, muted `#6B6672`, primary `#7C3AED` (pressed `#6D28D9`, tint `#F3EEFE`), success `#16A34A` (Paid), warning `#D97706` (Partial/Kulang), danger `#DC2626` (Utang). Font: Inter or Plus Jakarta Sans. Radius 16 for cards, 12 for inputs. Collage: white background, dark text, purple accents only.
