# Architecture

One mountain, one coordinate space, four eras. The land, the stone path and the 1900 trees are the same in every time; what changes is data.

## Era packs (`src/packs/`)
- `schema.ts`: the types. `EraDataPack` holds one era: light, gates, overgrowth, props, decay, backdrop, ambience and a note per landmark. `JourneyPack` holds the story: stages, clues, machines, the ending, the player-name rules and the house's spoken lines (`home.spots`).
- `<era>.pack.ts`: plain data for `modern`, `edo`, `meiji`, `future`. No code.
- `validator.ts`: `validatePack` and `validateJourney` check every field, repair what can be repaired and reject what cannot. Text fields are checked for presence, and the house lines must be non-empty in both languages.
- `registry.ts`: opens a pack, validates it, caches it. A broken pack falls back to the last known-good one, so the game never crashes on bad data.
- `npm run test:packs` runs 659 checks on all of it, with no browser.

## Eras (`src/era/`)
`Era.ts` is the era manager: it holds the current era, runs time travel (gates rising or coming down along the path) and tells the world and the lighting rig what to show. `EraData.ts` turns a validated pack into the values the renderer reads.

## World (`src/world/`)
`World.ts` builds the terrain, path (`MountainPath.ts`), forest, gates, props, water, weather and wildlife once. Era layers are switched by the era manager. Colliders are per era (`src/core/Colliders.ts`).

## Quality (`src/core/Quality.ts`)
Three tiers (`low`, `medium`, `high`) hold every number that costs frame time (pixel ratio cap, shadows, AO, particles, LOD). `AdaptiveQuality` lowers the render scale, then the tier, when frames run long. Settings (key `O`) can cap the render scale and the frame rate.

## Story (`src/story/`)
`Journey.ts` runs the five stages, clues and machines from the journey pack; `Guardian.ts`, `Opening.ts`, `Flashback.ts` (the memory scenes) and `Ending.ts` are the cutscenes. `WorldHouse.ts` and `HomeLife.ts` are the playable house.

## Tests and tools (`scripts/`)
`test-packs.mjs` (data), `verify-journey.mjs` (plays the story with the keyboard), `verify-visual.mjs` (screenshots, errors, tree count), `verify-world.mjs`, `verify-start.mjs`. The dev-only test hook is `src/dev/testHook.ts` and is not in the public build.
