# Contributing

Thank you for looking. This is a small, fan-made project; keep changes small and focused.

1. `npm install`, then `npm run dev` and open the address it prints.
2. Before a pull request: `npx tsc --noEmit` and `npm run test:packs` must pass. If you touched the world or the story, also run `npm run verify:journey` (about two minutes, needs `npx playwright install chromium` once).
3. Rules that never bend: **1900 trees in every era** (`npm run verify:visual -- --gpu` checks it); keep the frame rate (anything costly must be switched off by the quality tiers in `src/core/Quality.ts`); every text is bilingual (English and Japanese); never commit keys, passcodes or `.env.local`.
4. Era look and wording live in data packs, not code: see [docs/WRITE-AN-ERA.md](docs/WRITE-AN-ERA.md). How the parts fit: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
5. New models or textures need a confirmed licence written down in your pull request.

Please be kind in issues and reviews.
