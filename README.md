# Ponx's KitcheNet

An offline Android app I built for my parents' home kitchen. Mom's **Main** phone makes the menu post, takes pre-orders and keeps utang and bayad. Dad's **Field** phone sells walk-ins, delivers and collects. The two phones sync over Wi-Fi with no internet.

- What it is and why: `docs/context.md`
- How it is built (rules): `docs/instructions.md`
- Look and colors: `docs/branding.md`
- Everything decided so far, and what is done: `docs/STATUS.md`

---

## 1. One-time setup (new laptop)

You need **Linux or macOS**, **git**, **[mise](https://mise.jdx.dev)** and the **Android SDK**.

1. Install mise, then in this folder run `mise install`. It installs the right **Node 22** and **Java 17** (the build fails with other Java versions).
2. Install the Android SDK (Android Studio does it, or the command-line tools) and set `ANDROID_HOME`, e.g. in `~/.zshrc`:
   `export ANDROID_HOME=/opt/android-sdk` and `export PATH="$PATH:$ANDROID_HOME/platform-tools"`
3. `npm install`
4. **Restore the signing key**: copy your backed-up `credentials/` folder (2 files: `kitchenet-release.jks`, `keystore.properties`) into this folder. It is git-ignored, so it never comes from GitHub. **Without it, updates will not install on the family phones.**

## 2. Change something

1. Start the preview in the browser: `mise run web`, then open http://localhost:8099
   - On first open pick **Try with demo data** (Main phone). For a Field phone, open http://127.0.0.1:8099 and pick **Try as Field phone (demo data)**: the two addresses keep separate data.
   - Database errors after a change? Open the page with `?reset` at the end (e.g. http://localhost:8099/?reset) to wipe that browser's test data.
   - It reloads by itself when you save a file.
2. Edit the code (see the map below).
3. Before building, check nothing broke:
   ```
   mise run test        # business rules (money, utang, sync…)
   mise run typecheck
   mise run lint
   ```
4. Save your work: `git add -A && git commit -m "what you changed"` and `git push`.

### Where things are

| You want to change… | Look in |
| --- | --- |
| A screen on Mom's phone | `app/(main)/…` (tabs: `menu`, `orders`, `bayad` = Benta, `more`) |
| A screen on Dad's phone | `app/(field)/…` (`sell`, `orders`, `benta`, `more`) |
| Buttons, cards, inputs used everywhere | `src/ui/` (`bits.tsx`, `Button.tsx`, `Txt.tsx`…) |
| Colors and fonts | `src/theme/tokens.ts` (use classes like `bg-primary`, `text-muted`; no hard-coded colors) |
| Money, utang, credit, dates, menu layouts (pure rules, with tests) | `src/domain/` |
| Saving and reading data | `src/db/repos/` (screens never write SQL themselves) |
| The database tables | `src/db/schema.ts`, then run `npx drizzle-kit generate` to make a migration |
| The menu picture (collage) | `src/render/` and `src/domain/layout/` |
| Sync between phones | `src/sync/` and `src/domain/sync/` |
| App name, icon, splash, version | `app.json` and the images in `assets/images/` (brand sources and generator: `branding/`, `scripts/gen-brand.py`). The next `mise run release:apk` picks them up. |

Money is stored in **centavos** (₱120 = `12000`) and only formatted on screen with `peso()`.

## 3. Build the APK for the family

1. **Bump the version** in `app.json` (every update, or Android refuses to install it):
   - `"version": "1.0.0"` → `"1.0.1"` (what people see)
   - `"versionCode": 1` → `2` (must always go up by at least 1)
2. **Close the web preview and other heavy apps**: the build needs most of the RAM (it was made on a 7.5 GB laptop).
3. Build:
   ```
   mise run release:apk
   ```
   About 5 minutes, or much longer the first time. The file appears in `dist/KitcheNet-<version>.apk`.
4. Optional check that it carries the right key (should end in `…91857640`):
   `$ANDROID_HOME/build-tools/*/apksigner verify --print-certs dist/KitcheNet-1.0.1.apk | grep SHA-256`
5. Send the APK through Google Drive (Messenger may refuse a 60 MB file). On the phone: tap it, allow installing from that app when asked, then **Update**. Their data stays.

### Install on a phone with a USB cable (for testing)
Turn on **Developer options → USB debugging** on the phone, plug it in, then:
```
adb devices                      # the phone should be listed
adb install -r dist/KitcheNet-1.0.1.apk
```

## 4. Keep the signing key safe

- `credentials/` is the only thing that lets you update the app on their phones. Keep **one copy off the laptop** (Google Drive or a USB stick) and update that copy if you ever replace the key.
- Never commit it (it is in `.gitignore`), never send it to anyone.
- If it is lost: the next APK must be signed with a new key, and phones must uninstall the old app first (which erases its data). Before that: sync Dad's phone with Mom's, make a backup on **Mom's phone** (More → Settings → Backup), save it to Google Drive, then after installing restore it there (same screen) and pair Dad's phone again.

## 5. When something goes wrong

| Problem | Fix |
| --- | --- |
| `Unsupported class file major version …` | Wrong Java. Run builds through mise (`mise run …`), which uses Java 17. |
| Build stops with `Killed`, or the laptop freezes | Out of memory. Close the browser and other apps and run it again. If a C++ step keeps dying, run its folder with one job, e.g. `ninja -C node_modules/@shopify/react-native-skia/android/.cxx/RelWithDebInfo/<hash>/arm64-v8a -j1`, then build again. |
| Phone says **App not installed** | Either the versionCode did not go up, or that phone has a copy signed with a different key (e.g. a test build): uninstall it first. |
| `credentials/ is missing` | Restore the folder from your backup (step 1.4). |
| TypeScript says a new screen's route does not exist | Run `npx expo start` for about a minute (it writes the route list), stop it, and typecheck again. |
| The `android/` folder is gone (fresh clone) | Nothing to do: `mise run release:apk` regenerates it every time (`expo prebuild`), with the signing re-applied by `plugins/withReleaseSigning.js`. |
| Web preview: "Could not open the database" | Use `mise run web` (plain `expo start --web` cannot open the database), or add `?reset` to the address. |

## 6. Development build (optional)

To see changes live on a real phone instead of the browser, build the development client once with `mise run build:apk` (needs an Expo account: `npx eas-cli login`), install it, then run `npx expo start --dev-client` and open the app. The family APK above does not need this.
