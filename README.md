<div align="center">

<img src="./Eldermere/web/public/assets/crown/crown-full.webp" alt="The Star-Crown of Eldermere" width="112" />

# Chronicles of Eldermere

*Four Realms. One Crown.*

A sunlit low-poly 3D turn-based 4X tabletop strategy game for **Web**, **iOS / iPadOS**, and **Android**.

<img src="./Eldermere/ios/Eldermere/Resources/Assets.xcassets/SplashLoadingLandscape.imageset/splash_loading_landscape.jpg" alt="Chronicles of Eldermere — Panoramic Tabletop World" width="100%" />

</div>

---

## Overview

Long ago, the **Star-Crown** kept Eldermere at peace. When it shattered, its shards fell across four realms — **Valoria & Sunmark**, **Ashfell & Ironspire**, **Sylvanvale & Starhaven**, and **Deepforge & Stonehelm** — igniting a contest to reforge the Crown and write the realm's Chronicle.

**Chronicles of Eldermere** is a 100% client-side, offline-capable 4X strategy game built on a shared **Three.js + TypeScript** engine and packaged natively for the **Web**, **iOS/iPadOS**, and **Android**. Every match plays out on a tactile, low-poly tabletop diorama with asymmetric factions, a 3-Age tech Codex, ultimate Superpowers, a fast deterministic rules-based AI, and voiced guidance from **Alderwick the Star-Keeper**.

<table>
  <tr>
    <td align="center" width="140">
      <img src="./Eldermere/web/public/assets/wizard/alderwick-full-greet.webp" alt="Alderwick the Star-Keeper" width="110" />
    </td>
    <td>
      <strong>Guided by Alderwick the Star-Keeper</strong><br />
      <em>Grand Chronicler of Eldermere</em>
      <p>
        New commanders are welcomed through a 9-step voiced interactive tutorial covering Star-Crown shards, Sunshard economy, city upgrades, tactical combat, village capture, the Codex, unit training, and Age III Superpowers — all delivered via lightweight speech-bubble overlays that never block the 3D board.
      </p>
    </td>
  </tr>
</table>

---

## The Four Realms

Each faction starts with its own economy, signature trait, starting unit, 16-tech Codex, unique Champion, and game-turning Age III Superpower.

<table>
  <tr>
    <td align="center" width="25%">
      <img src="./Eldermere/web/public/assets/cities/humans_t4.webp" alt="Humans Tier 4 Citadel" width="145" /><br />
      <img src="./Eldermere/web/public/sprites/humans_rohirrim_knight.webp" alt="Sunmark Knight" width="84" /><br />
      <strong>Humans</strong><br />
      <sub>Valoria &amp; Sunmark</sub>
    </td>
    <td align="center" width="25%">
      <img src="./Eldermere/web/public/assets/cities/orcs_t4.webp" alt="Orcs Tier 4 Citadel" width="145" /><br />
      <img src="./Eldermere/web/public/sprites/orcs_uruk_berserker.webp" alt="Ironblood Berserker" width="84" /><br />
      <strong>Orcs</strong><br />
      <sub>Ashfell &amp; Ironspire</sub>
    </td>
    <td align="center" width="25%">
      <img src="./Eldermere/web/public/assets/cities/elves_t4.webp" alt="Elves Tier 4 Citadel" width="145" /><br />
      <img src="./Eldermere/web/public/sprites/elves_elven_sentinel.webp" alt="Elven Sentinel" width="84" /><br />
      <strong>Elves</strong><br />
      <sub>Sylvanvale &amp; Starhaven</sub>
    </td>
    <td align="center" width="25%">
      <img src="./Eldermere/web/public/assets/cities/dwarves_t4.webp" alt="Dwarves Tier 4 Citadel" width="145" /><br />
      <img src="./Eldermere/web/public/sprites/dwarves_ironbreaker.webp" alt="Ironbreaker" width="84" /><br />
      <strong>Dwarves</strong><br />
      <sub>Deepforge &amp; Stonehelm</sub>
    </td>
  </tr>
</table>

| Realm | Starting Unit & Tech | Signature Trait | Champion | Age III Superpower |
| :--- | :--- | :--- | :--- | :--- |
| **Humans**<br />*Valoria & Sunmark* | Rider · `Riding` | **Beacon Network** — Road-connected cities (or within 4 tiles of Capital) earn `+1★/turn`; units starting on a Road gain `+1 MOV`. | **Sunmark Knight**<br />*Persist* (extra attack on kill) | **Raise Watchtower** — Fortifies a 25 HP frontier bastion with Range 2 volleys. |
| **Orcs**<br />*Ashfell & Ironspire* | Warrior · `Pillage` | **Spoils of War** — Killing an enemy grants `+2★` immediately; capturing a Village or City grants `+4★`. | **Ironblood Berserker**<br />*Bloodlust* (full 3.5 ATK at any HP) | **Volcanic Cataclysm** — Unleashes a 3×3 volcanic eruption across revealed land. |
| **Elves**<br />*Sylvanvale & Starhaven* | Archer · `Woodland Lore` | **Woodland Grace** — Zero movement penalty through forests; untouched Ancient Woods grant `+1★/turn` (up to `+3★/city`). | **Elven Sentinel**<br />*Skirmish* (Range 2 strike & fade) | **Starlit Eclipse** — Wields celestial Starlight across the sky (`+1 MOV` & `+1 ATK`). |
| **Dwarves**<br />*Deepforge & Stonehelm* | Defender · `Delving` | **Deep Mines** — Traverse Mountains from Turn 1 with `1.75× DEF`; Mountain Mines grant `+1★/turn` and `+2 Pop`. | **Ironbreaker**<br />*Stalwart* (immune to Persist, `-1` ranged dmg) | **Awaken Fire Drake** — Summons a winged Fire Drake flying freely over peaks and sea. |

---

## Key Features

- **Sunlit Low-Poly 3D Tabletop Renderer:** Locked 45° isometric Three.js scene with flat-shaded sculpted mountains, forests, ruins, 8-neighbor diagonal roads, 4-tier faction citadels (including under-siege & Starlit Eclipse night lighting), glowing Beacon Network watch-fires, and veteran unit promotions.
- **Star-Crown Forging:** Each realm begins with 1 of 4 interlocking Crown shards. Eliminating rivals transfers their shards in an animated forge ceremony until all four tribe jewels reunite around the central Starlight keystone.
- **Asymmetric 3-Age Codex:** 64 faction-specific technologies (16 per realm across 4 pillars). Research 3 technologies to reach **Age II**, and 7 technologies to enter **Age III** and unlock your realm's one-shot Superpower.
- **Fast Deterministic Rules-Based AI:** Pure TypeScript tactical planner & evaluator across **Easy**, **Normal**, and **Hard** difficulties — no LLMs, no network calls, ~2 ms average turn time, verified by 20-match headless AI-vs-AI soak tests.
- **Voiced Host, Faction Music & Procedural SFX:** 5 instrumental tracks (faction select + 4 distinct in-game realm soundtracks), 34 voiced Alderwick lines with automatic music ducking, and synthesized unit/UI/combat sound effects (Web Audio API on Web/Android, native `AVAudioPlayer` DSP synth on iOS).
- **Mobile Battery Optimization:** 3-tier adaptive rendering (`0 fps` when hidden/backgrounded, `~12.5 fps` idle ambient, `60 fps` active cap), on-demand shadow maps, mobile DPR caps, and native app lifecycle suspension.

---

## Repository Structure

This repository is the **`Chronicles`** monorepo, currently housing **Chronicles of Eldermere**:

```text
chronicles/
├── README.md
└── Eldermere/
    ├── README.md             # Eldermere module index
    ├── ART_STYLE_GUIDE.md    # Sunlit Low-Poly Tabletop Miniature lighting, palette & shader guide
    ├── web/                  # Shared Three.js + TypeScript + Vite engine & web client
    │   ├── src/
    │   │   ├── game/         # Pure TypeScript rules engine, map generator, factions, units & techs
    │   │   ├── ai/           # Deterministic heuristic evaluator, tactical planner & difficulty profiles
    │   │   ├── render/       # Three.js isometric scene, 2.5D cities, sculpted 3D props & animations
    │   │   ├── audio/        # Music crossfader, Alderwick VO manager & procedural SFX synth
    │   │   ├── ui/           # HUD, Codex drawer, Star-Crown ceremony, tutorial & native bridges
    │   │   └── sim/          # Headless AI-vs-AI simulation harness
    │   ├── public/           # WebP unit sprites, 2.5D city tiers, modular Star-Crown & audio assets
    │   ├── scripts/          # Simulation runner, sprite pipeline & headless 3D Crown asset renderer
    │   └── tests/            # Vitest unit, regression, audio & 20-match AI soak tests
    ├── ios/                  # Universal iPhone & iPad Swift + UIKit + WKWebView app (iOS 16+)
    │   ├── Eldermere/        # WKURLSchemeHandler (with HTTP Range audio), AVAudioPlayer SFX, sizzle intro
    │   ├── EldermereTests/   # XCTest suite (scheme resolver, audio engine, sizzle, bridge, battery)
    │   └── sync-web.sh       # Builds web bundle & syncs into iOS Resources/www
    ├── android/              # Kotlin + Gradle Android app (minSdk 26, targetSdk 35)
    │   ├── app/              # WebViewAssetLoader, portrait/landscape sizzle intro, haptics & back nav
    │   └── sync-web.sh       # Builds web bundle & syncs into Android assets/www
    └── tools/
        └── tech-tree-editor/ # Local interactive Codex tech-tree inspection & editing tool
```

---

## Getting Started

### Prerequisites

| Target | Requirements |
| :--- | :--- |
| **Web** | Node.js 18+ and npm |
| **iOS / iPadOS** | macOS with Xcode 16+ (targets `iOS 16.0+`) |
| **Android** | JDK 17 and Android SDK (`compileSdk 35`, `minSdk 26`) |

---

### Web Client (`Eldermere/web`)

Play online at **[taylorlehman.com/chronicles/eldermere](https://www.taylorlehman.com/chronicles/eldermere)**, or run locally:

```bash
cd Eldermere/web
npm install
npm run dev
```

Typecheck, run the full Vitest suite (including the 20-match AI soak test), and create a production build:

```bash
npm run typecheck
npm test
npm run build
```

Run headless AI-vs-AI balance simulations:

```bash
npm run sim
```

---

### iOS / iPadOS App (`Eldermere/ios`)

- **Bundle ID:** `com.taylorlehman.chronicles.eldermere` · **Deployment Target:** `iOS 16.0+` (Universal iPhone & iPad)
- Bundles the web client offline via `WKURLSchemeHandler` (`eldermere://app/index.html`) with RFC 7233 `Range` audio streaming, native `AVAudioPlayer` procedural SFX synthesis, LaunchScreen + full-bleed Launch Loading Screen, first-run portrait/landscape Sizzle Video intro (`AVPlayer`), safe-area HUD insets, and `UIKit` haptics.

Sync the latest web build and compile for the iOS Simulator:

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

---

### Android App (`Eldermere/android`)

- **Application ID:** `com.taylorlehman.chronicles.eldermere` · **`minSdk 26` / `targetSdk 35`**
- Bundles the web client offline via `WebViewAssetLoader` (`https://appassets.androidplatform.net/`), native Android 12+ SplashScreen & full-bleed Launch Loading Screen, first-run portrait/landscape Sizzle Video intro, edge-to-edge safe-area HUD insets, haptics bridge, and hierarchical native Back navigation.

Sync the latest web build, compile the debug APK, and run unit tests & lint:

```bash
cd Eldermere/android
./sync-web.sh
./gradlew assembleDebug testDebugUnitTest lintDebug
```

Install onto a connected device or emulator:

```bash
./gradlew installDebug
```

> **Note:** Always run `./sync-web.sh` inside `Eldermere/ios/` or `Eldermere/android/` after modifying `Eldermere/web/` so the bundled offline assets stay in sync.

---

## Architecture & Testing

- **Decoupled Simulation Core:** Everything under [`Eldermere/web/src/game/`](./Eldermere/web/src/game/) and [`Eldermere/web/src/ai/`](./Eldermere/web/src/ai/) is pure TypeScript with **zero Three.js or DOM dependencies**, allowing deterministic turn execution, fast unit testing, and headless multi-match AI evaluation.
- **Cross-Platform Test Coverage:**
  - **Web (Vitest):** 17 test suites covering core rules, combat, economy, Star-Crown progression, Codex Ages & Superpowers, 9-step tutorial, persistence, audio management, 3D visuals/roads/beacons, battery pacing, AI turn lifecycle, and 20-match AI-vs-AI soak stability.
  - **iOS (XCTest):** Custom URL scheme & byte-range resolution, native audio engine, sizzle intro state machine, JS bridge, and battery lifecycle tests.
  - **Android (JUnit + Lint):** Sizzle intro state machine, viewport transforms, and WebView bridge tests with zero-error Android Lint enforcement.
- **Visual Direction:** See [`Eldermere/ART_STYLE_GUIDE.md`](./Eldermere/ART_STYLE_GUIDE.md) for the canonical *"Sunlit Low-Poly Tabletop Diorama Miniature"* lighting rig, material palette, 5-jewel Star-Crown spec, and mobile WebView GPU guidelines.
