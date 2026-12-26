import type * as THREE from 'three';
import type { Landmark } from '../world/World';

/** Performance HUD (P) + bilingual location line (L). */
export class HUD {
  private stats = document.getElementById('hud')!;
  private loc = document.getElementById('loc')!;
  private show = false;
  bilingual = true;
  /** the language key was pressed (the setting follows) */ onLanguage: ((bilingual: boolean) => void) | null = null;
  private frames = new Float32Array(60);
  private fi = 0; private fn = 0; private fsum = 0;
  private acc = 0;
  /** rolling average frame time in ms (used later for adaptive reflection fallback) */
  avgMs = 16.7;
  /** long ring of frame times for the 1% low (about 5 s at 60 fps) */
  private long = new Float32Array(300); private li = 0; private ln = 0; private sorted = new Float32Array(300);
  /** CPU ms per frame split into game update and render submit (set by main.ts) */
  cpuMs = 0; renderMs = 0;
  low1Ms = 0;

  constructor() {
    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      if (e.code === 'KeyP' || e.code === 'F3') { this.show = !this.show; this.stats.style.display = this.show ? 'block' : 'none'; }
      if (e.code === 'F3') e.preventDefault();
      if (e.code === 'KeyL') { this.bilingual = !this.bilingual; this.onLanguage?.(this.bilingual); }
    });
  }

  /** once per frame: frame-time statistics; true four times a second, when `draw` should be called (nothing builds text in between) */
  tick(dt: number): boolean {
    // O(1) rolling mean over the last 60 frames (no array churn in the hot path)
    const ms = dt * 1000;
    this.fsum += ms - this.frames[this.fi]; this.frames[this.fi] = ms;
    this.fi = (this.fi + 1) % 60; if (this.fn < 60) this.fn++;
    this.avgMs = this.fsum / this.fn;
    this.long[this.li] = ms; this.li = (this.li + 1) % 300; if (this.ln < 300) this.ln++;
    this.acc += dt;
    if (this.acc < 0.25) return false;
    this.acc = 0;
    return true;
  }

  /** `tier` is asked for only while the performance overlay is open */
  draw(r: THREE.WebGLRenderer, groundY: number, nearest: Landmark | null, extra: string, locLabel: string, elevLabel: string, tier: () => string): void {
    if (this.show) {
      // 1% low = mean of the slowest 1% of the last <=300 frames (only computed while the overlay is open, 4x a second)
      this.sorted.set(this.long.subarray(0, this.ln)); const srt = this.sorted.subarray(0, this.ln).sort(), k = Math.max(1, Math.ceil(this.ln * 0.01));
      let w = 0; for (let i = this.ln - k; i < this.ln; i++) w += srt[i]; this.low1Ms = w / k;
      const mem = (performance as unknown as { memory?: { usedJSHeapSize: number } }).memory;
      const pr = r.getPixelRatio();
      this.stats.textContent =
        `FPS       ${(1000 / this.avgMs).toFixed(0)}\n` +
        `Frame ms  ${this.avgMs.toFixed(1)}  (1% low ${this.low1Ms.toFixed(1)})\n` +
        `JS ms     update ${this.cpuMs.toFixed(1)}  render ${this.renderMs.toFixed(1)}\n` +
        `Draw calls ${r.info.render.calls}\n` +
        `Triangles ${r.info.render.triangles}\n` +
        `Geometries ${r.info.memory.geometries}  Textures ${r.info.memory.textures}\n` +
        `Heap      ${mem ? (mem.usedJSHeapSize / 1048576).toFixed(0) + ' MB' : 'n/a'}\n` +
        `Res       ${Math.round(innerWidth * pr)}x${Math.round(innerHeight * pr)} @${pr.toFixed(2)}x\n` +
        `Quality   ${tier()}`;
    }
    const name = nearest ? (this.bilingual ? `${nearest.en}  /  ${nearest.ja}` : nearest.en) : '';
    this.loc.textContent = `${extra}\n${name}\n${locLabel ? locLabel + ' · ' : ''}${elevLabel} ${groundY.toFixed(1)} m` + (this.bilingual ? `  標高 ${groundY.toFixed(0)}m` : '');
  }
}
