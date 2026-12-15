import { ERA_DATA, eraLabel } from '../era/EraData';
import type { EraId } from '../materials/Weathering';

/**
 * Time readout. Two elements:
 *  - #year (top, small, clickable): always shows the settled era label and dims while a timelapse runs.
 *  - #clock (dead centre, pointer-events: none): appears for the duration of a timelapse. The year ticks
 *    year-by-year from the old era's anchor to the new one (forward or backward) with a direction-tinted
 *    rewind/advance effect (vignette, converging or expanding rings, a sweeping scan band, split-colour digits),
 *    holds on the landing year for a moment, then fades out smoothly.
 * Per frame it only writes one text node when the integer year changes; all motion is CSS transform/opacity.
 */
export class YearTicker {
  private top = document.getElementById('year')!;
  private clock = document.getElementById('clock')!;
  private num = document.getElementById('cnum')!;
  private sub = document.getElementById('csub')!;
  private mode: 'settled' | 'ticking' | 'hold' | 'fade' = 'settled';
  private from = 2026; private to = 2026; private lastNum = ''; private lastTop = ''; private lastSub = '';
  private t = 0; private settled: EraId = 0; private lastLang = true;

  constructor(private bilingual: () => boolean) { this.setTop(eraLabel(0, true)); this.top.style.opacity = '0.6'; }

  private setTop(text: string): void { if (text !== this.lastTop) { this.top.textContent = text; this.lastTop = text; } }
  private setNum(text: string): void { if (text !== this.lastNum) { this.num.textContent = text; this.lastNum = text; } }
  private setSub(text: string): void { if (text !== this.lastSub) { this.sub.textContent = text; this.lastSub = text; } }

  /** call once per frame with the transition state */
  update(dt: number, active: boolean, progress: number, from: EraId, target: EraId, committed: EraId, dir: 1 | -1): void {
    const bi = this.bilingual();
    if (active && this.mode !== 'ticking') {
      this.mode = 'ticking';
      this.from = ERA_DATA[from].anchorYear; this.to = ERA_DATA[target].anchorYear;
      this.clock.className = 'on ' + (dir < 0 ? 'back' : 'fwd');
      this.clock.style.transition = 'opacity .25s ease-out'; this.clock.style.opacity = '1';
      this.top.style.transition = 'opacity .3s'; this.top.style.opacity = '0.18';
      const e = ERA_DATA[target];
      this.setSub((dir < 0 ? '◀◀  ' : '▶▶  ') + (bi ? `${e.name.en} · ${e.name.ja}` : e.name.en));
    }
    switch (this.mode) {
      case 'ticking':
        if (!active) { this.mode = 'hold'; this.t = 0; this.setNum(String(this.to)); break; }
        this.setNum(String(Math.round(this.from + (this.to - this.from) * progress)));
        break;
      case 'hold':
        this.t += dt;
        if (this.t >= 0.7) {
          this.mode = 'fade'; this.t = 0; this.settled = committed;
          this.clock.style.transition = 'opacity 1.4s ease-in'; this.clock.style.opacity = '0';
          this.setTop(eraLabel(committed, bi));
          this.top.style.transition = 'opacity 1.2s ease-in'; this.top.style.opacity = '0.6';
        }
        break;
      case 'fade':
        this.t += dt;
        if (this.t >= 1.5) { this.mode = 'settled'; this.clock.className = ''; }
        break;
      default:
        if (bi !== this.lastLang || committed !== this.settled) { this.lastLang = bi; this.settled = committed; this.setTop(eraLabel(this.settled, bi)); }
    }
  }
}
