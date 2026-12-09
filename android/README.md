# Rupantorsoft Android app

An Android app for [rupantorsoft.com](https://rupantorsoft.com). It shows the
live website inside a native shell, so every change to the site appears in the
app straight away, with no app update needed.

## What the app adds

- Splash screen with the Rupantorsoft logo, dark brand theme and launcher icon
- Bottom tabs: হোম, সফটওয়্যার, Post Pilot, অ্যাকাউন্ট (login, or the dashboard when signed in)
- Pull to refresh, a loading bar, and an offline screen with a retry button
- Back button walks back through pages; press twice on the first page to exit
- Login stays signed in between launches (Supabase keeps the session in the WebView's storage)
- Links to other sites open in an in-app browser tab; mailto, tel, WhatsApp and
  Facebook links open their apps
- Deep links: `https://rupantorsoft.com/...` and `rupantorsoft://saas/postpilot`
- Pages you have opened before still show from cache when offline
- The app adds `RupantorsoftApp/<version>` to the user agent, so the site can
  tell it is running in the app

## Build

GitHub Actions builds a debug APK on every pull request that touches
`android/` (workflow **Android app**). Download it from the run's
**Artifacts** section (`rupantorsoft-debug-apk`).

To build locally you need JDK 17 and the Android SDK (Android Studio sets both up):

```bash
cd android
./gradlew assembleDebug      # app/build/outputs/apk/debug/app-debug.apk
```

## Releasing to Google Play

1. Create an upload key once and keep it safe (never commit it):
   `keytool -genkey -v -keystore rupantorsoft-upload.jks -keyalg RSA -keysize 2048 -validity 10000 -alias upload`
2. Create `android/keystore.properties` (ignored by git):
   ```
   storeFile=../rupantorsoft-upload.jks
   storePassword=…
   keyAlias=upload
   keyPassword=…
   ```
3. Raise `versionCode` and `versionName` in `app/build.gradle.kts`, then run
   `./gradlew bundleRelease` and upload `app/build/outputs/bundle/release/app-release.aab`.
4. `play_store_icon_512.png` is the 512×512 store icon.

### Opening rupantorsoft.com links in the app without asking

On Android 12 and newer, website links open in the app automatically only after
the domain is verified. Publish `/.well-known/assetlinks.json` on the site with
the SHA-256 fingerprint of the Play app signing key (Play Console → App
integrity). Until then, people can turn it on under the app's
**Open by default** settings.

## Known limit

Google blocks its sign-in page inside apps' web views, so the Post Pilot
"Google দিয়ে লগইন" button opens in a browser tab, and the session ends up in
that browser rather than the app. Email and password login works fully inside
the app. Making Google sign-in return to the app needs a redirect URL for the
app added in Supabase Auth settings and a small change to `login.js`.
