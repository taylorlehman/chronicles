# Chronicles of Eldermere — Unified Art & Asset Look-and-Feel Guide

> **Canonical Aesthetic:** **"Sunlit Low-Poly Tabletop Diorama Miniature"**
> Every 3D board tile, character unit, structure, relic, UI showcase miniature, and opening sizzle frame belongs to the exact same tactile tabletop world—like hand-crafted matte-satin painted wooden/resin board-game pieces bathed in morning sunlight.

---

## 1. Core Design Philosophy

Comparing the opening sizzle video diorama (`eldermere_sizzle.mp4`), Alderwick the Star-Keeper (`public/assets/wizard/alderwick-*.webp`), and the redesigned Polytopia-style realm warriors (`public/sprites/*.webp`), every signature Eldermere asset shares five non-negotiable visual traits:

1. **Tactile Chunky Low-Poly Sculpture (Never Flat Paper Vector):**
   - Forms are unmistakably **3D solid volumes** with real wall thickness, beveled rims, chamfered collars, and distinct planar facets—never thin flat cutouts, hairlines, or 2D vector stickers.
   - Helmets, shields, towers, cliffs, trees, and the Star-Crown look like physical tabletop miniatures you could pick up off a wooden board.
2. **Crisp Flat-Shaded Facets with Zero Ink Outlines:**
   - **Never use black comic outlines or cartoon wireframe stroke grids.**
   - Every edge and plane separates cleanly through **planar lighting value contrast** (bright sunlit top-left planes vs. rich saturated mid-tone front planes vs. chromatic warm/cool shadow planes) plus subtle top-edge chamfers.
   - Where a bare miniature floats over high-contrast backgrounds (such as snow, clouds, or parchment), separation comes from physical miniature rim bevels and soft warm/dark ambient drop depth—not heavy outline strokes.
3. **Satin-Matte Surface Response (Not Shiny Chrome, Not Chalk):**
   - Surfaces look like satin-lacquered beechwood or matte painted vinyl: soft broad speculars and clean planar shifts without mirror-like PBR black reflections or noisy grunge textures.
   - In Three.js: keep `metalness` modest (`0.12–0.18` on gold/bronze, `0.04` on stone/cloth/wood) and `roughness` in the satin-matte band (`0.40–0.52` for gold/metal, `0.68–0.85` for stone/terrain), using `flatShading: true` so every triangular/quad face reads cleanly.
4. **Chromatic Shadows — Never Muddy Gray or Pure Black:**
   - Following `Eldermere/web/scripts/generate_polytopia_sprites.mjs`:
     - **Gold / Brass / Amber** shadows shift warm toward honey-bronze / burnt ochre (`#A86A14` / `#7A470E`), never olive-gray.
     - **Stone / Steel / Dark Navy** shadows shift toward deep cool slate-indigo (`#3A475D` / `#1E293B`), never muddy charcoal.
     - **Skin / Leather / Wood** shadows shift warm toward umber (`#5C3426`).
5. **Slightly Elevated Tabletop Diorama Camera:**
   - Hero UI relics and units sit at an inviting miniature diorama pitch (`~14°–22°` downward elevation) so thickness, hollow interiors (e.g., inside the Star-Crown bowl), and bevel rims read immediately at both HUD icon scale (`~64–84px`) and modal hero scale (`~220px+`).

---

## 2. Unified Lighting & Shading Rig

All future rendered 3D assets, WebP unit sprites, and custom relics should lock to this exact directional sun rig so pieces look lit in the same physical room:

- **Global Key Light Vector:** Upper-left-front sun (`LIGHT_DIR = normalize(-0.56, 0.74, 0.37)` in Y-up 3D space).
  - *Left & top planes* receive warm sunlight (`SUN_TINT = rgb(255, 252, 236)`).
  - *Front-center planes* retain saturated hero base color.
  - *Right & underside planes* fall cleanly into chromatic shadow without losing saturation.
- **Bounce / Fill Light:** Soft warm-cream hemisphere fill from above (`#FFF6E0`) + warm golden-terracotta table bounce from below (`#C88A3B`) so underside cavities (like the Star-Crown inner bowl or helmet brims) glow warmly instead of collapsing to black.
- **Rim Catchlight:** Gentle cool-white back-right rim (`~0.25–0.35` intensity) to detach silhouettes cleanly over dark midnight scrims as well as sunlit grass/water.
- **Flat-Shade Banding Targets (from `shadeFlatColor`):**
  - **Gold (`material = 'gold'`):** Highlight `40%` toward `#FFFCEB`, shadow `42%` toward `rgb(72, 38, 12)`.
  - **Silver / Steel (`material = 'metal'`):** Highlight `38%` toward `#FFFCEB`, shadow `46%` toward `rgb(22, 32, 60)`.
  - **Matte Stone / Cloth (`material = 'matte'`):** Highlight `25%` toward `#FFFCEB`, shadow `42%` toward `rgb(22, 32, 60)`.

---

## 3. Canonical Color Palette & Material Reference

### A. Hero Gold (Star-Crown, Knights' Helmets, Alderwick's Trim & Wand Star)
Matches `humans_rohirrim_knight.webp` helmet, `alderwick-magic.webp` floating crown, and the sizzle Star-Crown:
| Tone Role | Hex Range | Usage |
| :--- | :--- | :--- |
| Sunlit Edge / Bevel Highlight | `#FFF099` – `#FCE36D` | Upper-left spire planes, bezel rims, top collar lip |
| Hero Mid Gold | `#F5C23B` – `#E8AE2C` | Main front crown facets & knight armor plates |
| Shaded Warm Gold | `#CF8F1C` – `#B87816` | Right-side body facets, spire flanks |
| Deep Inner Cavity | `#9E6312` – `#7E4B0D` | Hollow interior wall & floor of the crown bowl |

### B. Dormant / Uncollected Relic Stone (Unforged Star-Crown Pieces)
Matches the carved mountain stonework and castle masonry in the sizzle video—never flat dark blue wireframe!
| Tone Role | Hex Range | Usage |
| :--- | :--- | :--- |
| Top Chamfer Highlight | `#8C9DB5` – `#7B8CA3` | Lit upper-left beveled edges of unforged pieces |
| Mid Faceted Slate | `#5E6F88` – `#52627A` | Main carved matte stone body |
| Shaded Indigo-Slate | `#3B495E` – `#2D394D` | Right/lower shadowed planes |
| Recessed Socket Well | `#1F2838` | Carved pyramidal cradle waiting for a tribe gem |

### C. Canonical 5-Jewel Star-Crown Gem Specification
Every Star-Crown jewel is a **chunky 3D faceted pyramidal diamond (lozenge)** protruding from a raised beveled gold setting along the cylindrical front band—not flat painted stickers. The **largest central diamond is pure luminous white** so it clearly represents Eldermere's unified Starlight and is never confused with any of the four tribes:

| Position | Slot / Realm | Jewel Color | Facet Palette (Sunlit -> Shadow -> Bezel) |
| :--- | :--- | :--- | :--- |
| **1 (Far Left)** | Humans (`Valoria & Sunmark`) | **Royal Sapphire Blue** | `#93C5FD` / `#3B82F6` / `#1D4ED8` / `#1E3A8A` |
| **2 (Inner Left)** | Elves (`Sylvanvale & Starhaven`) | **Emerald Green** | `#6EE7B7` / `#10B981` / `#059669` / `#045D41` |
| **3 (Center Biggest)** | **Neutral Unity Keystone (Not a Tribe)** | **Pure Luminous White** | `#FFFFFF` / `#F8FAFC` / `#E2E8F0` / `#CBD5E1` (alabaster `#E8EEF5`–`#CBD5E1` when dormant; pure radiant `#FFFFFF` when 4/4 ignited) |
| **4 (Inner Right)** | Dwarves (`Deepforge & Stonehelm`) | **Vivid Forge Amber-Orange** | `#FED7AA` / `#FB923C` / `#EA580C` / `#9A3412` |
| **5 (Far Right)** | Orcs (`Ashfell & Ironspire`) | **Molten Crimson Red** | `#FCA5A5` / `#EF4444` / `#DC2626` / `#881313` |

---

## 4. Technical & Runtime Constraints (Web + Android WebView)

- **Format & Resolution:**
  - Export hero UI miniatures and sprites as transparent **lossy-high / lossless WebP (`q=92+`)** at `512×512` (unit sprites) or `512×384` (4:3 modular Crown layers, rendered at `2×` supersampling `1024×768` and downsampled cleanly for crisp edges).
  - Resolve runtime paths cleanly via `import.meta.env.BASE_URL` so assets load identically on local Vite dev, `/chronicles/eldermere/` on Firebase Hosting, and `/assets/www/` inside Android `WebViewAssetLoader`.
- **Android WebView GPU Safety (CRITICAL — see `AGENT_HANDOFF.md` §3):**
  - **NEVER** use `<feGaussianBlur>`, SVG glow `<filter>`s, CSS `backdrop-filter`, or heavy animated `box-shadow` spreads over the WebGL canvas.
  - Keep all animations pure GPU `transform` + `opacity` (plus crisp SVG `<clipPath>` / polygon sparkles without blur).
  - Under `html.android-webview`, strip heavy CSS `filter: drop-shadow(...)` if layered over the live 3D map, relying instead on baked miniature bevel lighting.

---

## 5. Prompt Template for Future Gemini Image & Sizzle Video Assets

When generating or restyling new Eldermere artwork with Gemini Image / Omni Video models, include this exact style anchor block:

```text
Style anchor — Chronicles of Eldermere:
Clean sunlit low-poly 3D tabletop diorama miniature style matching Battle of Polytopia
and tactile painted wooden/resin board-game pieces. Crisp flat-shaded polygonal facets,
chunky thick solid geometry and beveled edges, warm upper-left golden directional sunlight
with luminous chromatic shadows (warm honey-amber shadows on gold, cool slate-blue shadows
on stone/steel). Satin-matte painted finish—NO dark ink outlines, NO wireframe grid lines,
NO photorealistic noise, NO grunge or dark metalness reflections.
```
