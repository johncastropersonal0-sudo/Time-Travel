# Fushimi Inari Taisha — Time Travel

A first-person recreation of Fushimi Inari Taisha in Three.js (WebGL 2) in four eras: Modern, Edo, Meiji and an imagined Reclaimed Future (~2126). One mountain, one coordinate space, four material / prop / lighting layers. Almost everything is generated in code; the koi, butterfly and lantern models were supplied.

## The journey
You do not choose the era. The mountain is climbed once, in five stages: **Modern → Edo → Meiji → 2126 → Modern**. In each stage, follow the fire guardian to the clues (a small blue flame burns over each), read them, then work the machine they belong to. Solving it starts the time travel: gates are built as time runs forward and taken down, by the same animation in reverse, as it runs back. A machine stays sealed until every clue of its stage has been read. Progress is saved in the browser; `O` → *Restart the journey* begins again.

Stages, clues, puzzles and texts are data: `src/packs/journey.pack.ts`. Everything that belongs to one era (light, number of gates, decay, skyline, moving things in the air and the valley, notes) is in `src/packs/<era>.pack.ts`. `npm run test:packs` checks all of them.

## The opening
A new game starts with a cutscene (`src/story/Opening.ts`, words in the journey pack): black, a voice, slow blinks from blurred to clear, getting up, and finding out that your memory is gone. The controls are locked until it ends. Space, E, H or a click goes on to the next sentence, Enter skips all of it, Esc pauses. To see it again: `O` → *Restart the journey*.

## The fire guardian
A blue flame spirit that floats ahead to show the way and comes closer to speak (`src/story/Guardian.ts`, its words in `src/ui/Speech.ts` and the journey pack). It greets you, and gives hints when you press `H`, after a wrong answer, and by itself after 30 seconds without getting any further. Each thing to find or solve has three hints; the third one of a machine is the answer. Five moods, each easing into the next: calm (bright blue), happy (gold), worried (pale blue), sad (dark blue), angry (red).

## More
[Architecture](docs/ARCHITECTURE.md) · [Write your own era](docs/WRITE-AN-ERA.md) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md) · `node scripts/licence-report.mjs` lists the licence of every dependency. Credits and the models whose licences are still to be confirmed: the site's credits page.

## Run
```
npm install
npm run dev          # http://localhost:5173
npm run build        # typecheck + production build
npm run typecheck
npm run textures     # regenerate public/textures/*.png (deterministic)
npm run test:textures
npm run test:packs     # data packs: fields, references between them, and the rules of the journey (no browser)
npm run verify:journey # plays all five stages with the keyboard, then travels back and forth quickly and looks for leaks (about 2 minutes)
npm run verify:visual -- --quick --quality=low --size=640x360   # screenshots to artifacts/screenshots/, fails on console / page / WebGL errors
```
The two `verify:` checks need Playwright (a devDependency; `npx playwright install chromium` once). They reuse a dev server already running on port 5173, otherwise they start their own. `verify:visual` uses the SwiftShader software renderer unless you pass `--gpu`, so it is slow; it checks errors, tree count and eye height, not how the pictures look. Do not save source files while one runs: the dev server reloads the page.

The checks move the camera and the era through `window.__DEBUG_CAMERA__` (`src/dev/testHook.ts`). It exists only on the dev server and only with `?test` in the address; it is not in the built game.

## The side path
Where the first stairs end, before the thousand gates, a paved path turns off to the right: signpost, lanterns, carp streamers. It leads to the Zen koi garden and, through the garden's east gate, to a lookout over the valley. Both are fictional.

## Developer panel
`Ctrl + Shift + D` opens it after a passcode: change era, go to a place, jump to or solve a stage, fly, move faster, set the weather, hide all text. While it is open the fire guardian is your assistant: happy, close by, and it carries out what you type in plain English ("go to edo and make it rain", "status", "note: the lamp is too dark", "help"), forgives typing mistakes, and speaks up when the game gets slow or reports an error. It follows rules (`src/dev/Assistant.ts`); it is not an AI model and sends nothing anywhere. It works only on a dev server (`npm run dev`) whose folder has a file `.env.local` with the line `VITE_DEV_PASSCODE=…`. That file is git-ignored, so it is not on GitHub, and the built game does not contain the panel at all.

## Controls
| Key | Action |
|---|---|
| click | start; Esc gives the mouse back |
| W A S D, Shift, C, Space | move, brisk walk, crouch, jump |
| E (or click) | inspect a clue, use a machine, light a lantern, read a note |
| R | back to the start of the current stage |
| V | weather and light: Overcast → Morning → Golden hour → Sunset → Twilight → Rain → … (independent of the era) |
| F | water reflection: planar mirror → screen-space (SSR) → environment map |
| M | mute audio (audio starts on the first click / key press) |
| O | settings: quality tier, dynamic resolution, reflections, weather, volume, reduce motion |
| H | ask the fire guardian for a hint; while it speaks: go on to the next sentence |
| L | Japanese / English labels |
| P or F3 | performance stats; Q ambient occlusion |

## Quality tiers
`High / Medium / Low` are chosen at start-up from GPU / device hints (`src/core/Quality.ts`), can be forced with `?quality=low|medium|high` or the settings panel, and lower their render size (then the tier) automatically when the game falls below 70 FPS or the screen's own refresh rate, whichever is lower. `?dyn=0` turns off dynamic resolution. A tier controls pixel ratio, MSAA samples, sun-shadow map size, ambient occlusion, god rays, bloom, planar water, tree LOD distances, ground-cover draw distance, particle / wildlife counts, the number of lamp lights, clear coat on lacquer, and how early far-away things switch to coarser copies. A device that had to be stepped down starts on the lower tier for the next three days instead of stuttering its way down again; choosing a tier in the settings forgets that.

## Rolling back
The work is committed in git (`git log`). `git checkout <commit> -- .` restores an earlier state; nothing outside this folder was changed.

More: `PROGRESS.md` (what was built, decisions, measurements), `WORLD_NOTES.md` (what is documented, uncertain or fictional), `src/assets/README.md` (textures and data files).
