# Orion Mobile (iOS & Android)

Native offline wrappers for Orion using the exact same React/Vite build (`dist/`) as the web, Mac and Windows apps, bundled inside each app with persistent secure local storage, native file picking, downloads, and local notifications.

## Sync latest web assets

After editing `src/`, run from the repository root:

```sh
npm run build
node mobile/sync-web.mjs
```

This copies `dist/` (including KaTeX fonts and PDF.js workers) into:

- `mobile/ios/Orion/www/`
- `mobile/android/app/src/main/assets/www/`

## iOS (`mobile/ios/Orion.xcodeproj`)

**Requires:** macOS with full **Xcode 15+** (the iOS SDK and Simulator are not included in Command Line Tools alone).

- Entry point: SwiftUI (`OrionApp.swift`, `ContentView.swift`) hosting `WKWebView`.
- Offline serving: `BundledSchemeHandler.swift` serves `orion://app/` directly from `www/` with strict CSP and persistent `localStorage` / `IndexedDB` (no loopback HTTP server required).
- Native bridges (`NativeBridge.swift`):
  - `drive`: `UIDocumentPickerViewController` folder picker with security-scoped bookmarks for syncing `Orion.sync.zip` via **iCloud Drive / Files** (matching `src/drive.js` on Mac).
  - `notifications`: `UNUserNotificationCenter` scheduled local assessment reminders.
  - Downloads: `WKDownloadDelegate` opens the native share sheet (`UIActivityViewController`).

### Build & run on iOS

1. Run `npm run build && node mobile/sync-web.mjs`.
2. Open `mobile/ios/Orion.xcodeproj` in Xcode.
3. Select the **Orion** target → **Signing & Capabilities** → choose your Apple Developer Team.
4. Pick an iPhone simulator or connected iPhone and press **Run**.
5. To distribute via TestFlight or the App Store, choose **Product → Archive**.

## Android (`mobile/android/`)

**Requires:** JDK 17+, Android SDK (API 35), and Gradle (or **Android Studio**).

- Entry point: `MainActivity.kt` hosting `WebView` with `WebViewAssetLoader` serving `https://appassets.androidplatform.net/assets/www/` for persistent offline `localStorage`, `IndexedDB`, Web Crypto, and ES modules.
- No `INTERNET` permission is declared — Orion runs fully offline and opens external web links in the system browser.
- Native features:
  - **Folder sync (`Orion.sync.zip`)**: Storage Access Framework (`OpenDocumentTree` with persistable read/write permissions) via `OrionAndroid.driveRequest(...)`, matching `src/drive.js` on Mac and iOS (supports Google Drive, OneDrive, Proton Drive, and local folders with SHA-256 revision checks and 64 MB limit).
  - File upload (`onShowFileChooser`) for PDF/DOCX/DOC outlines, backups, and resources.
  - Backup & export download bridge saving via Storage Access Framework.
  - `ReminderReceiver.kt` + `AlarmManager` for offline assessment reminders (`POST_NOTIFICATIONS` on Android 13+).
  - Edge-to-edge midnight navy system bars matching Orion's Glacier theme.

### Build & run on Android

1. Run `npm run build && node mobile/sync-web.mjs`.
2. Open `mobile/android/` in Android Studio (let Gradle sync dependencies).
3. Select an emulator or connected Android device and press **Run**, or run `./gradlew assembleDebug` (after generating the Gradle wrapper inside Android Studio or with Gradle installed).
4. For Google Play, configure a release signing keystore and build an App Bundle (`bundleRelease`).

## Verification status on this build machine

- Web assets (`dist/`), Info.plist, XML resources, and Swift/Kotlin wrappers were generated and linted where tools are available locally.
- Compiling `.ipa` / iOS Simulator binaries requires full Xcode (`iphoneos` / `iphonesimulator` SDKs).
- Compiling `.apk` / `.aab` binaries requires JDK 17+ and the Android SDK/Gradle.
