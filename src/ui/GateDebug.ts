import * as THREE from 'three';
import { VARIANTS, type GateRuins } from '../world/GateRuins';

/** G key: panel with the number of gates per ruin variant plus a floating label over every gate within 40 m. */
export class GateDebug {
  private panel = document.createElement('div');
  private pool: HTMLDivElement[] = [];
  private on = false;
  private v = new THREE.Vector3();
  constructor(private ruins: GateRuins) {
    Object.assign(this.panel.style, { position: 'fixed', left: '12px', top: '80px', padding: '8px 10px', font: '12px/1.45 ui-monospace,monospace', color: '#dfe', background: 'rgba(10,20,14,0.72)', border: '1px solid rgba(160,220,180,0.35)', borderRadius: '6px', zIndex: '40', display: 'none', pointerEvents: 'none', whiteSpace: 'pre' });
    document.body.appendChild(this.panel);
    const rows = VARIANTS.map((k) => `${k.padEnd(22)} ${String(ruins.counts[k]).padStart(3)}`);
    this.panel.textContent = `Reclaimed Future gates (${ruins.count})\n` + rows.join('\n') + '\n\n[G] hide';
    console.info('[gates] ruin variant counts', { ...ruins.counts });
    addEventListener('keydown', (e) => { if (e.code === 'KeyG' && !e.repeat) this.toggle(); });
  }
  toggle(): void { this.on = !this.on; this.panel.style.display = this.on ? 'block' : 'none'; if (!this.on) this.pool.forEach((d) => (d.style.display = 'none')); }
  update(cam: THREE.PerspectiveCamera): void {
    if (!this.on) return;
    let n = 0;
    for (const g of this.ruins.gates) {
      if ((g.x - cam.position.x) ** 2 + (g.z - cam.position.z) ** 2 > 1600 || n >= 28) continue;
      this.v.set(g.x, g.y + 4.2, g.z).project(cam);
      if (this.v.z > 1 || Math.abs(this.v.x) > 1.1 || Math.abs(this.v.y) > 1.1) continue;
      let d = this.pool[n]; if (!d) { d = document.createElement('div'); Object.assign(d.style, { position: 'fixed', font: '11px ui-monospace,monospace', color: '#fff', background: 'rgba(0,0,0,0.55)', padding: '1px 5px', borderRadius: '3px', zIndex: '39', pointerEvents: 'none', transform: 'translate(-50%,-50%)' }); document.body.appendChild(d); this.pool.push(d); }
      d.style.display = 'block'; d.textContent = g.variant; d.style.left = `${(this.v.x * 0.5 + 0.5) * innerWidth}px`; d.style.top = `${(-this.v.y * 0.5 + 0.5) * innerHeight}px`; n++;
    }
    for (let i = n; i < this.pool.length; i++) this.pool[i].style.display = 'none';
  }
}
