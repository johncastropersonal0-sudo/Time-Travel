# PROGRESS — Fushimi Inari upgrade

## How we name things (to avoid confusion)
- Earlier work used "Milestone 1–3" (engine, buildings, eras). Those are finished and are not renamed.
- This upgrade uses **Parts A–H** and stages named by letter + number (A1, B3, ...). The old "Phase 1.1" style numbers are not used.
- "Milestone 4" (weather G, water F, koi, audio) is a separate, unbuilt backlog item and is not part of this upgrade.

## Rules
- Do ONE stage, then stop, report, and wait for "next". Split a stage if too big (B3a, B3b).
- Update this file after every stage: done, files changed, next.
- After each stage: no console errors; time travel (T/B), controls and HUD still work.
- Change nothing outside the current stage. No heavy new dependencies. Ask if unclear.
- **Hard rule:** never remove, hide, thin out, shrink or replace any existing tree in any era, including 2126. Overgrowth is added on and around trees. Check the tree count is unchanged after any vegetation change.
- Edo, Meiji and Modern keep working as before. Use instancing and shared materials.

## Checklist (user asked for everything in one pass; all stages built, with the gaps listed in the Log)
### Part A — Foundation
- [x] A1 Create PROGRESS.md and the folders
- [x] A2 Texture generators, data files and config files
- [x] A3 Asset README and a test that the textures load

### Part B — Kitsune
- [x] B1 Body, pose, chest and legs
- [x] B2 Head, ears, muzzle, eyes (same signed-distance surface as the body)
- [x] B3 Tail and carved fur (plume tail with fur grooves)
- [x] B4 Stone material (fine polished granite), woven bib with folds and knot, held items
- [x] B5 2126 version (cracks, chipped ear and tail tips, faded bib); only fox 0 and 3 (ruin) and fox 4 (modern) were viewed up close

### Part C — Reclaimed Future: gates and props
- [x] C1 Peeling paint and 13 broken gate variants with collapse animation (`gates.json`, G-key overlay)
- [x] C2 Vines and blossoms on gates (instanced)
- [x] C3 Toppled / leaning lanterns (shader-driven), bent / snapped / leaning rusted street lights with glass shards; roofs of the three halls, the Rōmon and the Temizuya cave in
- [x] C4 Cracked paths (voronoi cracks with grass creeping in, drawn by a shader on the stone and stair materials; not texture decals)

### Part D — Reclaimed Future: greenery and atmosphere
- [x] D1 Moss collars, vines, hanging moss and ferns on the existing trees (tree count unchanged: 1900 in every era)
- [x] D2 Pollen, cloud shadows, canopy dapple, wider shadow penumbra; light shafts in the halls (outside, the existing god rays; no new volumetric mist)
- [x] D3 Gradual build-up: every grow-material scales with the era blend, driven by `decay` in `eras.json`

### Part E — Era backgrounds
- [x] E1 Backdrop system (`Backdrop.ts`), Edo and Meiji layers
- [x] E2 Modern and 2126 layers
- [x] E3 Cross-fade during time travel (looked at Yotsutsuji looking back in all four eras)

### Part F — Enterable buildings
- [x] F1 Doors, wall and floor collision, walkable deck and steps (Honden, Okusha hall, summit shrine; Rōmon and Temizuya are not enterable)
- [x] F2 Interior props, lighting (one pooled hall light) and shadows (no shadow-casting interior lights)
- [x] F3 Smooth enter / exit transition (sun, sky, environment and exposure ease)

### Part G — Era-changing interiors
- [x] G1 Edo, Meiji and Modern interiors
- [x] G2 2126 ruined, overgrown interior (cave-in hole, fallen beams, rotted floor, moss, vines, shafts)
- [x] G3 Gradual change while standing inside (checked forward and backward)

### Part H — Polish
- [~] H1 Performance: draw calls dropped by hiding future-only growth in other eras and bigger cells; still over the 350 target in some views (see Log). Not measured on a real GPU.
- [x] H2 Tree count 1900 in every era checked; README, WORLD_NOTES and this file updated

## State of the project before Part A
- 4 eras (Modern, Edo, Meiji, Reclaimed Future) with data packs in `src/packs/`.
- Shadows: VSM, 2048 map, ±38 m sun frustum following the player; cast/receive flags set in only ~14 places.
- Textures are generated in code at startup, not saved as PNGs.
- Kitsune in `src/world/Props.ts`; overgrowth in `src/world/Overgrowth.ts`; skyline in `src/world/EraProps.ts`.
- Buildings are not enterable.

## Log
- A1: created this file and empty folders `src/data/`, `src/config/`, `public/textures/` (each holds a `.gitkeep`). No code changed. Next: A2.
- A2: added `scripts/gen-textures.mjs` (`npm run textures`, no dependencies, deterministic) which wrote 35 PNGs to `public/textures/`: stone, moss, paint_peel, wood, roof_tiles, cracked_ground, rust (each color + normal + rough), cloth_red (color + normal), vine_leaf_atlas, grass_fern_atlas, contact_blob, contact_blob_square, and skyline_{edo,meiji,modern,future}_{far,near}. Added `src/data/eras.json`, `src/data/buildings.json`, `src/config/overgrowth.js`, `src/config/shadows.js`, and a `textures` script in package.json. Nothing reads the new files yet (no game code changed); `npm run typecheck` and `npm run build` pass; the JSON and JS files parse and load. Known rough spots: the maple leaf lobes read a bit petal-like and the peeling paint pattern is large-scale; both can be refined when a stage uses them. Next: A3 (assets README + a test that the textures load).
- Fix before A3 (requested): fallen torii in the future era were sunk into the stair treads. In `src/world/World.ts` the fallen-gate `sink` went from 0.12 to -0.34 (negative = raised) so the lying pillars rest on the steps. Checked in a Senbon screenshot: a fallen pillar is now visible across the stairs. Other fallen gates not individually checked.
- A3: wrote `src/assets/README.md` (every texture and data file, purpose, how to regenerate; says plainly they are not wired in yet). Added `scripts/test-textures.mjs` / `npm run test:textures`: checks each of the 35 PNGs exists, has the right size and type, is not flat, and that atlases have transparency. It caught a flat `cracked_ground_rough.png`; fixed in the generator and regenerated. A browser check (Image decode from the dev server) loaded 35 of 35. typecheck and build pass. Part A complete. Next: B1 (kitsune body, pose, chest, legs).
- Extra request (between A3 and B1): (1) fallen gates in 2126 now block the path and must be jumped. `src/core/Colliders.ts` colliders take an optional absolute `top` height and `hit()` takes the player's feet height; a collider whose top is at or below the feet does not block. `src/player/Controller.ts` passes its feet height. `src/world/World.ts` adds, per fallen gate, low colliders (~0.6 m above the sloping gate) for both pillars and for the nuki/kasagi end across the full width. Test: walking uphill on Senbon stalled at a fallen gate for 30 s, and one jump (Space) cleared it. (2) Flowers and vines on 2126 gates: `src/world/Overgrowth.ts` now puts two vine strands on each pillar of every standing gate (previously one on one pillar), a vine draped along the crossbeam, two hanging strands, and blossom strands (new `flowerG` material, `drawFlower` texture in `src/materials/VegTextures.ts`, wired in `src/materials/Materials.ts`). They grow in with the time-lapse like the other overgrowth. Seen in a close-up screenshot: cream and yellow blossoms climbing a pillar. Tilted and fractured gates still get growth on one pillar only. Fallen gates have no vines or flowers yet. This overlaps stage C2, which will refine it. Tree count untouched.
- B1: new `src/world/Kitsune.ts`: the kitsune body is one smooth implicit surface (signed distance field with smooth unions, meshed with surface nets at 1.2 cm, normals from the field gradient, so no seams or flat shading). Seated pose with large haunches, torso, deep chest, shoulders, slender neck, straight forelegs, hind paws and front paws; per-statue variation (size, chest depth, leg slenderness, neck length, stance) from a seed. `src/world/Props.ts` `buildKitsune(attr, seed)` now uses it in place of the old lathe torso, haunch blobs, tube legs and paws; the old head, ears, tail, bib and held items are still the old parts and are replaced in B2, B3 and B4. `src/world/World.ts` gives each of the 6 statues a seed and records their positions; two debug hooks added in `src/main.ts`: `__DEBUG_CAMERA__.foxes()` and `setPose(x,y,z,yaw,pitch)` for close-up checks. Checked front, side and three-quarter screenshots of the first statue: smooth seated fox body, no console errors. Typecheck and build pass. Scene stats after: 222 draw calls, ~3.29M triangles in that view, 1900 trees (unchanged). Known: the stone surface still looks rough and noisy because the shared stone material is unchanged (B4 adds fine polished granite); the old tail is a broken-looking sheet (B3); the old head is a transitional fit on the new neck (B2). Next: B2 (head, ears, muzzle, eyes).

## Note on the later pasted spec (needs your decision)
A newer pasted block said "do everything below in one pass" and adds requirements beyond this checklist: per-part damageable gates with 13 ruin variants in `gates.json`, a collapse animation, a `kitsune.json`, a debug overlay on the G key (G is already planned for weather), dust/splinter effects, a canopy dapple mask, and more textures. Still working stage by stage until told otherwise; those extras are not on the checklist yet.

- One-pass build (after "accomplish them all at once"): new files `src/world/Interiors.ts`, `Backdrop.ts`, `ContactBlobs.ts`, `TreeGrowth.ts`, `Pollen.ts`, `src/config/*.d.ts`; changed `Weathering.ts` (cloud / dapple masks, decay-driven growth, crack and topple options), `Materials.ts`, `Props.ts`, `EraProps.ts`, `World.ts`, `Buildings.ts`, `Era.ts`, `main.ts`, `Interact.ts`, `Overgrowth.ts`, `scripts/gen-textures.mjs`, `scripts/test-textures.mjs`, docs. 50 textures now (`npm run test:textures` OK). Checked in headless Chromium on the user's dev server: 0 console / page / shader errors across all four eras, interiors in Modern, Edo, Meiji and 2126, a forward Meiji -> 2126 timelapse and a backward one while standing inside the Honden (hall ruin amount 0.33 -> 0.99 -> 1.00 forward, back to 0 on rewind), the backdrops at Yotsutsuji in all four eras, 2126 views at Senbon, Rōmon, Honden, Okusha. One real bug found and fixed on the way: `patch` is a reserved GLSL word (crack shader failed to compile and the era was restored).
- Tree count: 1900 in Modern, Edo, Meiji and 2126 (`stats().trees`).
- Draw calls / triangles (headless counter, includes the AO pass, so roughly double the real draws): Modern 266-406 / 3.8-5.2M, Edo 272-418, Meiji 266-398, 2126 381-569 / 4.5-6.1M depending on view. This is above the 350 target in several views, especially 2126, and higher than before this pass (222-279 / ~3M). Frame rate was not measured on a real GPU (headless software rendering, about 1 fps).
- Not done / partial: the Rōmon and Temizuya are not enterable; no audio (so no creak or crash sounds); interior lights cast no shadows; no new volumetric mist outside; the `casters` and `interior` blocks of `shadows.js`, most of `buildings.json` and `overgrowth.js` are descriptive (not read); six generated textures are not used by the game (listed in `src/assets/README.md`); the shadow cast/receive flags were not audited object by object; only fox 0 and 3 (2126) and fox 4 (Modern) were viewed close-up; Edo and Meiji interiors were viewed from one angle each (paper lamps with tatami, gas lamps with carpet) and look dark in the headless renderer.
