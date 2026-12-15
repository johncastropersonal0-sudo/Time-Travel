import { SAFE_DEFAULTS, type EraDataPack, type PackId } from './schema';
import { validatePack } from './validator';
import { modernPack } from './modern.pack';
import { edoPack } from './edo.pack';
import { meijiPack } from './meiji.pack';
import { futurePack } from './future.pack';

export type PackState = 'idle' | 'opening' | 'ready' | 'fallback';
export interface OpenResult { id: PackId; pack: EraDataPack; state: PackState; issues: string[] }

/** The four era slots, in forward-travel order. The shader era bits (1, 2, 4, 8) follow this order. */
export const ERA_ORDER = ['modern', 'edo', 'meiji', 'future'] as const;
export const ERA_COUNT = ERA_ORDER.length;

type Loader = () => Promise<unknown> | unknown;
const loaders = new Map<string, Loader>([
  ['modern', () => modernPack], ['edo', () => edoPack], ['meiji', () => meijiPack], ['future', () => futurePack],
]);
const cache = new Map<string, OpenResult>();
const loadState = new Map<string, PackState>();
const inflight = new Map<string, Promise<OpenResult>>();
let lastKnownGood: EraDataPack = SAFE_DEFAULTS;

/** Opening is synchronous for built-in data; this is the shared validate-merge-cache step. */
function finish(id: string, raw: unknown): OpenResult {
  const v = validatePack(raw, lastKnownGood);
  let res: OpenResult;
  if (v.usable && v.pack.id === id) {
    if (v.issues.length) console.warn(`[packs] "${id}" opened with ${v.issues.length} repaired field(s):`, v.issues.slice(0, 8));
    res = { id, pack: v.pack, state: 'ready', issues: v.issues };
  } else {
    console.warn(`[packs] "${id}" is unusable (${v.usable ? 'id mismatch' : v.issues.join('; ')}); falling back to last known-good "${lastKnownGood.id}"`);
    res = { id, pack: lastKnownGood, state: 'fallback', issues: v.issues };
  }
  cache.set(id, res); loadState.set(id, res.state);
  return res;
}

/**
 * Opens (loads + validates + caches) a pack on demand. Never rejects: failures resolve to state 'fallback' carrying
 * the last known-good pack. Concurrent opens of the same id share one promise.
 */
export function openDataPack(id: PackId): Promise<OpenResult> {
  const hit = cache.get(id);
  if (hit) return Promise.resolve(hit);
  const running = inflight.get(id);
  if (running) return running;
  const loader = loaders.get(id);
  if (!loader) return Promise.resolve(finish(id, undefined));
  loadState.set(id, 'opening');
  const p = Promise.resolve()
    .then(loader)
    .then((raw) => finish(id, raw), (err) => { console.warn(`[packs] loader for "${id}" threw`, err); return finish(id, undefined); })
    .finally(() => inflight.delete(id));
  inflight.set(id, p);
  return p;
}

/** Cached result if the pack is already open (no async work). */
export function getOpenPack(id: PackId): OpenResult | undefined { return cache.get(id); }
export function packLoadState(id: PackId): PackState { return loadState.get(id) ?? 'idle'; }

/** Mark a pack as the safe fallback target (called when an era commits successfully). */
export function markKnownGood(id: PackId): void { const r = cache.get(id); if (r && r.state === 'ready') lastKnownGood = r.pack; }

/** Register or replace a loader (e.g. a dynamic `() => import('./custom.pack')`). Clears any cached copy of that id. */
export function registerPack(id: PackId, loader: Loader): void { loaders.set(id, loader); cache.delete(id); loadState.delete(id); }

// Built-ins are opened synchronously at module load so the world can be built from validated data immediately.
for (const id of ERA_ORDER) { const raw = loaders.get(id)!(); const r = finish(id, raw); if (r.state === 'ready' && id === 'modern') lastKnownGood = r.pack; }

/** Pack for era slot `i` (0..3); always returns something valid. */
export function packAt(i: number): EraDataPack { return (cache.get(ERA_ORDER[((i % ERA_COUNT) + ERA_COUNT) % ERA_COUNT])?.pack) ?? lastKnownGood; }

/** Bitmask (1 << slot) of the era slots whose pack satisfies `pred`. */
export function eraBits(pred: (p: EraDataPack) => boolean): number {
  let m = 0;
  for (let i = 0; i < ERA_COUNT; i++) if (pred(packAt(i))) m |= 1 << i;
  return m;
}
