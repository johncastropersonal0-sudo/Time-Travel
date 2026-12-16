# Fushimi Inari Taisha — Time Travel

A first-person, procedural (no downloaded models) recreation of Fushimi Inari Taisha in Three.js (WebGL 2) with four eras you can travel between: Modern, Edo, Meiji and an imagined Reclaimed Future (~2126). One mountain, one coordinate space, four material / prop / lighting layers.

## Run
```
npm install
npm run dev          # http://localhost:5173
npm run build        # typecheck + production build
npm run typecheck
npm run textures     # regenerate public/textures/*.png (deterministic)
npm run test:textures
npm run verify:visual -- --quick --quality=low --size=640x360   # screenshots to artifacts/screenshots/, fails on console / page / WebGL errors
```
`verify:visual` needs Playwright (`npm i -D playwright && npx playwright install chromium`, already a devDependency). It reuses a dev server already running on port 5173, otherwise starts its own. It uses the SwiftShader software renderer unless you pass `--gpu`, so it is slow; it checks errors, tree count and eye height, not how the pictures look.

## Controls
| Key | Action |
|---|---|
| click | lock the pointer |
| W A S D, Shift, C, Space | move, brisk walk, crouch, jump |
| 1–8 | teleport to the landmarks (8 = koi garden) |
| R | reset position |
| T / B (or click the year at the top after Esc) | time travel forward / backward |
| V | weather and light: Overcast → Morning → Golden hour → Sunset → Twilight → Rain → … (independent of the era) |
| F | water reflection: planar mirror → screen-space (SSR) → environment map |
| M | mute audio (audio starts on the first click / key press) |
| O | settings: quality tier, dynamic resolution, reflections, weather, volume, reduce motion |
| P or F3 | performance stats; H JP / EN labels; Q ambient occlusion; E light a lantern / read a note; G gate-variant overlay |

## Quality tiers
`High / Medium / Low` are chosen at start-up from GPU / device hints (`src/core/Quality.ts`), can be forced with `?quality=low|medium|high` or the settings panel, and lower their render size (then the tier) automatically when the game falls below 70 FPS or the screen's own refresh rate, whichever is lower. `?dyn=0` turns off dynamic resolution. A tier controls pixel ratio, MSAA samples, sun-shadow map size, ambient occlusion, god rays, bloom, planar water, tree LOD distances, ground-cover draw distance and particle / wildlife counts.

## Rolling back
The work is committed in git (`git log`). `git checkout <commit> -- .` restores an earlier state; nothing outside this folder was changed.

More: `PROGRESS.md` (what was built, decisions, measurements), `WORLD_NOTES.md` (what is documented, uncertain or fictional), `src/assets/README.md` (textures and data files).
