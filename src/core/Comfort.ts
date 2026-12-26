/**
 * What the comfort settings ask of everything that moves or flashes. The settings panel writes it, the scenes read it when they need it.
 * `still` (reduce motion): no shaking, no blinking eyes, no hard cuts. `soft` (limit flashes): no flash, no stutter, nothing full white.
 */
export const comfort = { still: false, soft: false };

/** eyes that open once and slowly, instead of blinking: how far (0..1) at second `t` of a scene whose eyes are clear at `end` */
export function slowOpen(t: number, end: number): number { const u = Math.min(1, Math.max(0, (t - end * 0.3) / (end * 0.62))); return u * u * (3 - 2 * u); }

let sheet: HTMLDivElement | null = null, timer = 0;
/** the view is about to jump somewhere else: with reduced motion the new place fades in out of the dark instead of a hard cut */
export function veil(): void {
  if (!comfort.still) return; if (!sheet) { sheet = document.createElement('div'); sheet.id = 'veil'; sheet.setAttribute('aria-hidden', 'true'); document.body.append(sheet); }
  const s = sheet; s.className = 'on'; clearTimeout(timer); timer = window.setTimeout(() => { s.className = ''; }, 90);
}
