# Chronicles

A collection of Chronicles strategy games.

## Repository Structure

```text
Chronicles
└── Eldermere
    ├── web/      # Chronicles of Eldermere — Three.js + TypeScript web client
    ├── android/  # Chronicles of Eldermere — Kotlin + Gradle Android app
    └── ios/      # Chronicles of Eldermere — Swift + UIKit + WKWebView iOS/iPadOS app
```

## Chronicles of Eldermere (Web)

- **Play live:** https://www.taylorlehman.com/chronicles/eldermere
- **Source:** [`Eldermere/web/`](./Eldermere/web/)

```bash
cd Eldermere/web
npm install
npm run dev
```

## Chronicles of Eldermere (Android)

- **Application ID:** `com.taylorlehman.chronicles.eldermere` (`minSdk 26`, `targetSdk 35`)
- **Source:** [`Eldermere/android/`](./Eldermere/android/)
- Offline-bundled Three.js 3D game via `WebViewAssetLoader` (`https://appassets.androidplatform.net/`), native Android 12+ SplashScreen & full-bleed Launch Loading Screen, edge-to-edge safe-area HUD insets, haptics bridge, and hierarchical native Back navigation.

```bash
cd Eldermere/android
./sync-web.sh
./gradlew assembleDebug
```

Install onto a connected device or emulator:

```bash
./gradlew installDebug
```

## Chronicles of Eldermere (iOS)

- **Bundle ID:** `com.taylorlehman.chronicles.eldermere` (`iOS 16.0+`, Universal iPhone & iPad)
- **Source:** [`Eldermere/ios/`](./Eldermere/ios/)
- Offline-bundled Three.js 3D game via `WKURLSchemeHandler` (`eldermere://app/index.html`), native LaunchScreen & full-bleed Launch Loading Screen, first-run portrait/landscape Sizzle Video intro (`AVPlayer`), safe-area HUD insets, `UIKit` haptics bridge, and in-place state reset.

```bash
cd Eldermere/ios
./sync-web.sh
xcodebuild -project Eldermere.xcodeproj \
  -scheme Eldermere \
  -sdk iphonesimulator \
  -destination 'generic/platform=iOS Simulator' \
  CODE_SIGNING_ALLOWED=NO \
  build
```

Run the XCTest suite on an iOS Simulator:

```bash
xcodebuild -project Eldermere.xcodeproj \
  -scheme Eldermere \
  -sdk iphonesimulator \
  -destination 'platform=iOS Simulator,name=iPhone 17 Pro' \
  test
```
