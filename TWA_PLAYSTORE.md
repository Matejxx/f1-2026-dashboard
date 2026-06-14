# F1 Newsletter — Android app (TWA) → Google Play

The site is already an installable **PWA** (manifest + service worker + icons).
This guide wraps that PWA as a **Trusted Web Activity (TWA)** — a thin native
Android app that runs your website full-screen, with no browser address bar — and
publishes it to the Google Play Store.

The TWA always loads the live site, so **every web update ships to the app
automatically**. You only rebuild the APK/AAB when you change the icon, name, or
splash colors.

---

## What you need (one-time)

| Thing | Cost | Notes |
|---|---|---|
| Node.js | free | already installed |
| Bubblewrap CLI | free | `npm i -g @bubblewrap/cli` — auto-downloads its own JDK + Android SDK, so **no Android Studio needed** |
| Google Play Developer account | **$25 one-time** | https://play.google.com/console/signup |

---

## Step 1 — Install Bubblewrap

```bash
npm i -g @bubblewrap/cli
bubblewrap doctor      # on first run it offers to download the JDK + Android SDK — say yes
```

## Step 2 — Generate the Android project

Run this **outside** the website repo (e.g. `~/f1-twa`) so the large Android
project and your signing key never get committed:

```bash
mkdir -p ~/f1-twa && cd ~/f1-twa
bubblewrap init --manifest https://www.f1newsletter.com/manifest.webmanifest
```

When prompted, use these answers (Enter accepts the default in brackets):

- **Application ID / package name:** `com.f1newsletter.twa`
  ⚠️ This must match `package_name` in `public/.well-known/assetlinks.json`. If you
  change it, change it in both places.
- **App name:** `F1 Newsletter`
- **Launcher name (short):** `F1 Newsletter`
- **Display mode:** `standalone`
- **Status bar color:** `#0e1117`
- **Splash screen color:** `#0e1117`
- **Icon / maskable icon:** accept (it pulls them from the manifest)
- **Signing key:** let it **create a new keystore**. It asks you to set a
  keystore password and a key password — **choose your own and store them in a
  password manager. You can never recover them; losing them means you can never
  update the app again.** (I can't enter these for you — do this step yourself.)

## Step 3 — Build the app

```bash
bubblewrap build
```

This produces:
- `app-release-bundle.aab` → upload this to Google Play
- `app-release-signed.apk` → for sideloading / quick testing on a device

## Step 4 — Wire up Digital Asset Links (removes the address bar)

`bubblewrap build` prints the signing **SHA-256 fingerprint** (also get it any
time with `keytool -list -v -keystore android.keystore -alias android`).

1. Copy that fingerprint (looks like `AB:CD:12:...:EF`).
2. Paste it into [`public/.well-known/assetlinks.json`](public/.well-known/assetlinks.json),
   replacing `REPLACE_WITH_SHA256_FINGERPRINT_FROM_BUBBLEWRAP`.
3. Commit + deploy the site.
4. Verify it's live:
   ```bash
   curl https://www.f1newsletter.com/.well-known/assetlinks.json
   ```

> **Play App Signing:** if you opt into Google Play App Signing (recommended,
> default), Google re-signs the app with *their* key. Then you must also add
> **Google's** SHA-256 (from Play Console → Setup → App signing) to the same
> `sha256_cert_fingerprints` array. The array can hold multiple fingerprints —
> keep both yours and Google's.

## Step 5 — Publish on Play Console

1. https://play.google.com/console → **Create app**.
2. Upload `app-release-bundle.aab` to **Internal testing** first (fastest review).
3. Fill the store listing:
   - Short + full description (reuse the site's meta description)
   - **Feature graphic** 1024×500, **phone screenshots** (≥2), **app icon** 512×512
     (`public/icon-512.png` works)
   - Privacy policy URL: `https://www.f1newsletter.com/privacy`
   - Content rating questionnaire, Data safety form, target audience
4. Roll out to Internal testing → install on your phone → confirm it opens
   full-screen with **no address bar** (that confirms assetlinks is correct).
5. Promote to **Production** when happy.

---

## Updating later

- **Website content / features:** nothing to do — the TWA loads the live site.
- **App icon, name, splash, or target URL:** edit, then in `~/f1-twa`:
  ```bash
  bubblewrap update      # picks up manifest changes
  bubblewrap build       # bump versionCode in twa-manifest.json first
  ```
  Upload the new `.aab` to Play Console.

## Files in this repo that support the app

| File | Purpose |
|---|---|
| `public/manifest.webmanifest` | PWA manifest — Bubblewrap reads this to build the app |
| `public/sw.js` | Service worker — offline support |
| `public/offline.html` | Offline fallback screen |
| `public/icon-*.png`, `apple-touch-icon.png` | App + home-screen icons |
| `public/.well-known/assetlinks.json` | Domain↔app verification (paste fingerprint here) |
