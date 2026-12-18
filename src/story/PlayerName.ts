import { cleanName, fillName, type NamePack, type Text } from '../packs/schema';

/**
 * The player's own name. Asked in the opening, kept only in this browser (localStorage, never sent anywhere; if storage is off it lives
 * in memory for the session), carved on the last gate and spoken by the mother and the ending screen. With no name the pack's fallback is used.
 */
let pack: NamePack | null = null; let current = '';

export const PlayerName = {
  /** called once by the journey; reads the saved name */
  configure(p: NamePack): void { pack = p; try { current = cleanName(localStorage.getItem(p.key) ?? '', p.maxLength); } catch { /* storage may be unavailable */ } },
  /** the name as kept, or '' when none was given */
  get: (): string => current,
  /** cleans and keeps a name; returns what was kept ('' when nothing usable) */
  set(raw: string): string {
    if (!pack) return '';
    current = cleanName(raw, pack.maxLength);
    try { if (current) localStorage.setItem(pack.key, current); else localStorage.removeItem(pack.key); } catch { /* storage may be unavailable */ }
    return current;
  },
  clear(): void { current = ''; if (pack) try { localStorage.removeItem(pack.key); } catch { /* storage may be unavailable */ } },
  /** a line with {name} and {mark} filled in (lines without them are returned as they are) */
  fill<T extends Text>(line: T): T { return pack && (line.en.includes('{') || line.ja.includes('{')) ? fillName(line, pack, current) : line; },
  /** what the gate and the last screen show: the name (or the fallback) and the small character beside it */
  plaque(): { name: string; mark: string } { return { name: current || pack?.fallback.en || '', mark: pack?.mark ?? '' }; },
};
