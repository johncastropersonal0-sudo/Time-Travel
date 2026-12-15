import type { EraId } from '../materials/Weathering';
import { ERA_COUNT, packAt } from '../packs/registry';

/** View of an era slot derived from its validated Data Pack (see src/packs). */
export interface EraInfo {
  id: EraId;
  key: string;
  name: { en: string; ja: string };
  anchorYear: number;
  yearLabel: string;
  range: [number, number];
  note: { en: string; ja: string };
}

export function eraInfo(id: number): EraInfo {
  const p = packAt(id);
  return { id: id as EraId, key: String(p.id), name: { en: p.enTitle, ja: p.jpTitle }, anchorYear: p.anchorYear, yearLabel: p.yearLabel, range: p.range, note: { en: p.enNote, ja: p.jpNote } };
}
/** Live array-like access (`ERA_DATA[i]`) that always reads the current packs. */
export const ERA_DATA: readonly EraInfo[] = new Proxy([] as EraInfo[], {
  get: (_t, k) => (k === 'length' ? ERA_COUNT : typeof k === 'string' && /^\d+$/.test(k) ? eraInfo(Number(k)) : undefined),
});

/** "~1868–1912 · Meiji Period · 明治時代" depending on the H label mode. */
export function eraLabel(id: EraId, bilingual: boolean): string {
  const e = eraInfo(id);
  return bilingual ? `${e.yearLabel} · ${e.name.en} · ${e.name.ja}` : `${e.yearLabel} · ${e.name.en}`;
}
