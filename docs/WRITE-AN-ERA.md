# Write your own era

An era is one file of data. You do not write rendering code.

1. Copy `src/packs/edo.pack.ts` to `src/packs/<yours>.pack.ts` and change the values: `anchorYear`, `range`, titles, `atmosphere` (light and fog), `gates` (how many, what they are made of), `overgrowth`, `props`, `decay` (0 to 1), `backdrop`, `ambience`, and a bilingual `notes` entry for every landmark.
2. Every text needs `en` and `ja` (the game is bilingual). Keep both filled in.
3. Register it in `src/packs/registry.ts` (the four built-in slots are `ERA_ORDER`; a new slot also needs its shader era bit, see the comment above `ERA_ORDER`).
4. Run `npm run test:packs`. The output lists every repaired or rejected field with its path, for example `notes.honden.ja`.
5. Run the game and check the trees: the count must stay 1900 (`npm run verify:visual -- --gpu`).

A minimal way to experiment without adding a slot: edit the values in an existing pack and watch the dev server reload.
