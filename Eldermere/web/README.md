# Chronicles of Eldermere — Web Client & Core Engine

Shared **Three.js + TypeScript + Vite** client and deterministic 4X strategy engine powering the live web version as well as the offline-bundled **iOS** (`../ios/`) and **Android** (`../android/`) apps.

## Scripts

```bash
npm install          # Install dependencies
npm run dev          # Start local Vite dev server
npm run typecheck    # Run TypeScript compiler check (tsc --noEmit)
npm test             # Run Vitest unit, regression, audio & AI soak test suites
npm run build        # Typecheck and create production dist/ bundle
npm run preview      # Preview production dist/ bundle locally
npm run sim          # Run headless AI-vs-AI simulation harness
```

## Source Layout

```text
src/
├── game/    # Pure TypeScript rules engine, map generator, factions, units & 64-tech Codex (zero DOM/Three.js imports)
├── ai/      # Fast deterministic heuristic evaluator, tactical planner & Easy/Normal/Hard profiles
├── render/  # Locked 45° isometric Three.js board, 2.5D cities, sculpted 3D props, badges & animations
├── audio/   # Faction music crossfading, voiced Alderwick playback & procedural Web Audio SFX
├── ui/      # HUD, Codex drawer, Star-Crown forging ceremony, 9-step tutorial & native platform bridges
├── sim/     # Headless match runner for AI soak testing and balance tuning
└── styles/  # Tabletop theme, speech bubbles, Star-Crown & mobile WebView-safe CSS
```

## Syncing to Mobile Apps

After making changes here, rebuild and sync the web bundle into the native wrappers:

- **iOS:** `cd ../ios && ./sync-web.sh`
- **Android:** `cd ../android && ./sync-web.sh`
