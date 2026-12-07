# Ponx's KitcheNet — Project Context

## What this is

An **offline-only Android app** for a small family food-delivery business in Puerto Princesa. It replaces the manual daily routine of making menu collages, writing captions, tracking orders from memory or chats, and tracking unpaid balances (utang).

**Topology: one Main, many Field phones.** The same APK runs everywhere. At setup, each phone is configured as either:
- **Main** (exactly one; the mother's phone): has every feature and is the **source of truth**. It owns the food glossary, menus, prices, capacities, customers, and the payment ledger. It takes online orders, generates collages and captions, allocates servings to Field phones, and audits what the Field phones send back.
- **Field phone** (zero or more; the father's phone, possibly helpers later): delivers orders, sells walk-in, and collects payments. A Field phone only sees what the Main phone gives it. It works fully offline and syncs back to the Main phone when the two phones meet.

There is no server, no internet, and no accounts. Phones sync **directly with each other**.

## Current manual workflow (the problem)

1. The night before, the mother builds a menu collage by hand from food photos she took earlier, writes a caption (greeting, menu, prices, delivery date), posts it on Facebook, and forwards it to group chats (GCs).
2. Orders come in through Messenger and the GCs and are tracked from memory.
3. At about 2 AM they cook. The cooked amount is fixed, so overbooking gets sorted out by hand.
4. They deliver. The father also sells face to face to customers who didn't order online.
5. Who has paid is tracked informally, and utang gets lost.

## Goals (priority order)

1. **Menu publishing.** A food glossary by category. Build tomorrow's menu from it, then auto-generate collage image(s) and a Taglish caption to share.
2. **Orders and capacity.** Orders against the day's menu with name autocomplete. A demand total before cooking. After the cooked count is set, orders are filled first come, first served (FCFS), and shortages get a suggested replacement, a reduced quantity, or the line removed.
3. **Payments and utang.** Paid, partial, utang carried across days, and advance credit. Shareable receipt or invoice images.
4. **Field phones and audit.** A Field phone POS and delivery app that works offline, syncs peer to peer with the Main phone, and goes through Main-side audit.

## Out of scope

- Ingredient inventory. The only stock concept is **servings cooked per menu item**.
- Customer profiles or contact data. Customers are **names only**, plus an optional per-order note.
- Facebook or Messenger API integration. The app outputs an image and a caption; the user shares them by hand.
- Any server, cloud sync, or login.
- iPhone support, delivery fees, thermal printing, PDF output, and BIR-registered official receipts.
- Field phones taking online orders. Only the Main phone does that.

## Key decisions (confirmed)

| Topic | Decision |
|---|---|
| Platform | Android only, React Native + Expo (dev build via EAS, APK sideloaded) |
| Topology | One Main and N Field phones; the same APK, with the role chosen at setup |
| Data | Local SQLite on every device. The Main phone is authoritative |
| Sync transports | **Nearby P2P** (Google Nearby Connections over Bluetooth / Wi-Fi Direct) as the primary transport; **Local hotspot / LAN** (Main hosts, Field phones connect) as the second; **QR codes** for pairing and small syncs |
| Field phone abilities | POS walk-in sales from its own allocation, its delivery list with payment collection, and a view-only menu |
| Capacity split | The Main phone allocates X servings per dish **to each Field phone**. Online capacity = cooked − Σ Field phone allocations. Unsold allocation returns at shift close |
| Order units | Per dish with qty; rice meals / combos as their own items; add-ons |
| Combo capacity | Rice meals have their own count and don't deduct from the ulam count |
| Payments | Cash, GCash, Maya, Other; partial; utang across days; advance credit |
| Caption | Taglish, editable templates |
| Receipts | Shareable PNG only |
| Collage | 1:1 or 3:4; 1–3 highlights in a left column on page 1; sections with headings; tile size by tier (main big, side small); smart split keeps sections whole; she picks compact or roomy variant |
| Branding | "Ponx's KitcheNet": white/neutral UI with a purple accent |

## Domain glossary

- **Ulam:** a viand served with rice. **Rice meal:** a fixed ulam-plus-rice package with its own price. **Add-on:** extra rice, sauce, and the like.
- **Glossary:** the master list of dishes (photo, category, default price, best-seller flag).
- **Menu:** the line-up for one delivery date, with that day's prices and capacities.
- **Capacity / cooked count:** the servings actually cooked; TBD until set.
- **Allocation:** the servings of a menu item given to a specific Field phone.
- **Kulang (shortage):** an order line that capacity can't fill.
- **Utang:** an unpaid balance carried across days. **Advance:** a prepaid credit (negative balance).
- **Pairing:** a one-time QR scan that enrolls a Field phone with the Main phone.
- **Sync session:** a peer-to-peer exchange between the Main phone and one Field phone.
- **Shift close / audit:** the Main phone reviews a Field phone's day (sales, collections, unsold servings) and accepts it into the books.

## Constraints and risks

- **`expo-nearby-connections` is young (v1.0).** Prove it on two real phones first (P0). If it isn't reliable, write a small custom Expo module in Kotlin around `play-services-nearby`.
- **Nearby needs Google Play Services.** Newer Huawei phones don't have them, so those devices fall back to LAN or QR.
- **Nearby needs Bluetooth, Wi-Fi, and (on older Android versions) Location turned on**, plus runtime permissions. The UI has to walk the user through enabling them.
- **No cloud means a lost Main phone loses everything.** A full backup (to Google Drive through the share sheet) and restore are mandatory. The backup must include the Main phone's identity so paired Field phones keep working.
- **Phone clocks drift.** Sync must not depend on wall-clock ordering (see the sync spec in instructions.md).
- **FCFS uses the time an order was received, which is editable.** The mother often types in Messenger orders late.
- **Facebook crops portrait images to 4:5 in the feed,** so keep text out of the top and bottom ~5% of 3:4 images.
- **Generated documents are not BIR official receipts.** Label them "Order Slip" or "Acknowledgment Receipt" with a "Not an official receipt" footer.
- **Users are non-technical.** Large targets, little typing, confirmations, and undo.

## Assumptions (unconfirmed; change if wrong)

- The Main phone assigns each online order to a Field phone for delivery (or keeps it herself).
- One Main per business. Transferring the Main phone role to another phone happens only through backup and restore.
- UI labels are simple English with familiar Taglish terms (Utang, Kulang, Bayad). Prices are in PHP.

