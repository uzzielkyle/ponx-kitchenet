# Ponx's KitcheNet

Offline-only Android app (Expo SDK 58, Expo Router, TS strict). Spec: `docs/context.md` (what/why), `docs/instructions.md` (how), `docs/branding.md` (look). Progress: `docs/STATUS.md`.

## Architecture rules (instructions.md §2)
- Pure logic in `src/domain/{layout,capacity,ledger,caption,sync}`: no React, no DB imports, `node:test` tests, no `any`. Relative imports with `.ts` extensions.
- DB access only via `src/db/repos`. Screens never write SQL.
- Money = integer centavos; format only at display (`peso()` in `src/domain/money.ts`).
- Syncable rows: `id` (UUIDv7), `origin_device_id`, `seq` (origin's monotonic counter), `updated_at` (display only), `deleted_at`. `audited_at` is Main-local, never synced.
- Main never edits Field rows; it writes `corrections` rows. Field never edits Main rows; delivery marks are `delivery_events`.
- Routes: `app/(main)/…` and `app/(field)/…`. A Field phone never mounts Main routes.
- Numbers per device with prefix: `M-000123`, `F1-000045`.
- Colors only from `src/theme/tokens.ts` (Tailwind classes `bg-primary`, `text-muted`…). Generated images use `imageColors` (always light).
- Native-only modules (nearby, tcp-socket, zip, camera, sharing) are wrapped in `src/platform/*` with `.web.ts` twins so `expo start --web` works.

## Commands (mise)
- `mise run test` — domain tests (`node --experimental-strip-types --test "src/domain/**/*.test.ts"`)
- `mise run typecheck` · `mise run lint`
- `mise run build:apk` — local EAS development APK
- `mise run web` — UI preview at http://localhost:8099 (proxy adds the COOP/COEP headers SQLite needs; plain `expo start --web` cannot open the DB); `npx expo start --dev-client` — on emulator/device
- `npx drizzle-kit generate` — new migration after editing `src/db/schema.ts`

## Phases
P0 → P4 in order (instructions.md §6). P0 was skipped by request: Nearby is UNVERIFIED ON DEVICE. After each phase: tests + typecheck pass, update `docs/STATUS.md`, commit `feat: P<n> …`.
