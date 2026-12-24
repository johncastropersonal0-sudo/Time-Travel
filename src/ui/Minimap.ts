import type { World } from '../world/World';

/**
 * A small round map (key N) that turns with the player: the path, the landmarks, the house and a north mark. One 2D canvas of 148 px,
 * redrawn about eight times a second, and nothing at all while hidden.
 */
const SIZE = 148, M_PER_PX = 1.7, /** colour, colour of the colour-blind-safe set (blue, yellow, white: apart for every kind of colour vision), and a shape of its own */ MARK: Record<string, [string, string, 'square' | 'peak' | 'ring' | 'dot']> = { entrance: ['#e8e2d0', '#ffffff', 'square'], honden: ['#e8e2d0', '#ffffff', 'square'], summit: ['#ffd9a6', '#f0e442', 'peak'], koi: ['#7fc6e8', '#56b4e9', 'ring'], lookout: ['#b8e08a', '#f0e442', 'dot'] };
export class Minimap {
  private cv = document.createElement('canvas'); private g = this.cv.getContext('2d')!; private acc = 0; shown: boolean;
  /** where the house is (null until it exists) */ house: { x: number; z: number } | null = null;
  /** the way stones (none until they stand), and the era whose gates are drawn */ stones: readonly { x: number; z: number }[] = []; era = 0;
  constructor(private world: World, show: boolean) {
    const c = this.cv; c.width = c.height = SIZE * Math.min(2, devicePixelRatio || 1); c.setAttribute('aria-hidden', 'true');
    c.style.cssText = `position:fixed;right:14px;${show ? 'top:70px' : 'bottom:14px'};width:${SIZE}px;height:${SIZE}px;z-index:4;border-radius:50%;border:2px solid rgba(244,234,216,.55);background:rgba(14,15,18,.5);pointer-events:none`;
    this.shown = show; c.style.display = show ? 'block' : 'none'; document.body.append(c);
    addEventListener('keydown', (e) => { if (e.code === 'KeyN' && !e.repeat && !e.metaKey && !e.ctrlKey) this.toggle(); });
  }
  /** colour-blind-safe colours, high contrast */ private safe = false; private bold = false;
  style(safe: boolean, bold: boolean): void { this.safe = safe; this.bold = bold; this.cv.style.background = bold ? '#000' : 'rgba(14,15,18,.5)'; this.cv.style.borderColor = bold ? '#fff' : 'rgba(244,234,216,.55)'; this.acc = 1; }
  toggle(): void { this.shown = !this.shown; this.cv.style.display = this.shown ? 'block' : 'none'; }
  update(dt: number, x: number, z: number, yaw: number): void {
    if (!this.shown) return; this.acc += dt; if (this.acc < 0.125) return; this.acc = 0;
    const g = this.g, k = this.cv.width / SIZE, cx = this.cv.width / 2, s = k / M_PER_PX, cy = cx, cos = Math.cos(yaw), sin = Math.sin(yaw);
    const px = (dx: number, dz: number): [number, number] => [cx + (dx * cos - dz * sin) * s, cy - (-dx * sin - dz * cos) * s];       // right = (cos, -sin), forward = (-sin, -cos): forward is up
    g.clearRect(0, 0, this.cv.width, this.cv.height); g.save(); g.beginPath(); g.arc(cx, cy, cx - 1, 0, 6.283); g.clip();
    const p = this.world.path, R = (SIZE / 2) * M_PER_PX * 1.2; g.strokeStyle = this.bold ? '#fff' : 'rgba(232,226,208,.8)'; g.lineWidth = (this.bold ? 3 : 2.2) * k; g.beginPath(); let pen = false;
    for (let i = 0; i < p.count; i++) { const dx = p.xs[i] - x, dz = p.zs[i] - z; if (Math.abs(dx) > R || Math.abs(dz) > R) { pen = false; continue; } const [a, b] = px(dx, dz); if (pen) g.lineTo(a, b); else { g.moveTo(a, b); pen = true; } }
    g.stroke();
    g.fillStyle = this.safe ? '#e69f00' : '#ff6a45'; const bit = [1, 2, 4, 8][this.era], G = this.world.gateLine, gw = 4.6 * k; for (let i = 0; i < G.length; i++) { const t = G[i], dx = t.x - x, dz = t.z - z; if (!(t.mask & bit) || Math.abs(dx) > R || Math.abs(dz) > R || i % 2) continue; const [a, b] = px(dx, dz), an = Math.atan2(-(-t.rx * sin - t.rz * cos), t.rx * cos - t.rz * sin); g.save(); g.translate(a, b); g.rotate(an); g.fillRect(-gw / 2, -0.6 * k, gw, 1.2 * k); g.restore(); }       // the gates, across the path
    for (const s of this.stones) { const [a, b] = px(s.x - x, s.z - z); g.save(); g.translate(a, b); g.rotate(0.785); g.fillStyle = this.safe ? '#56b4e9' : '#ffb347'; g.strokeStyle = this.bold ? '#fff' : '#1a120c'; g.lineWidth = k; g.fillRect(-2.6 * k, -2.6 * k, 5.2 * k, 5.2 * k); g.strokeRect(-2.6 * k, -2.6 * k, 5.2 * k, 5.2 * k); g.restore(); }
    for (const l of this.world.landmarks) { const c = MARK[l.id]; if (!c) continue; const [a, b] = px(l.x - x, l.z - z); g.fillStyle = g.strokeStyle = c[this.safe ? 1 : 0]; g.lineWidth = 1.8 * k; g.beginPath(); if (c[2] === 'square') g.rect(a - 3 * k, b - 3 * k, 6 * k, 6 * k); else if (c[2] === 'peak') { g.moveTo(a, b - 4.6 * k); g.lineTo(a + 4.4 * k, b + 3.4 * k); g.lineTo(a - 4.4 * k, b + 3.4 * k); g.closePath(); } else g.arc(a, b, 3.2 * k, 0, 6.283); if (c[2] === 'ring') g.stroke(); else g.fill(); }
    if (this.house) { const [a, b] = px(this.house.x - x, this.house.z - z), ex = Math.min(cx - 8 * k, Math.max(-(cx - 8 * k), a - cx)), ey = Math.min(cx - 8 * k, Math.max(-(cx - 8 * k), b - cy)); const hx = cx + ex, hy = cy + ey; g.fillStyle = this.safe ? '#fff' : '#ff9d4a'; g.strokeStyle = '#1a120c'; g.lineWidth = k; g.beginPath(); g.moveTo(hx, hy - 6.2 * k); g.lineTo(hx + 5.6 * k, hy - 0.8 * k); g.lineTo(hx + 3.8 * k, hy - 0.8 * k); g.lineTo(hx + 3.8 * k, hy + 4.6 * k); g.lineTo(hx - 3.8 * k, hy + 4.6 * k); g.lineTo(hx - 3.8 * k, hy - 0.8 * k); g.lineTo(hx - 5.6 * k, hy - 0.8 * k); g.closePath(); g.fill(); g.stroke(); }
    const [nx, ny] = px(0, -1e4), na = Math.atan2(ny - cy, nx - cx); g.textAlign = 'center'; g.textBaseline = 'middle';          // the compass: a ring with the four directions
    for (let i = 0; i < 16; i++) { const a = na + i * Math.PI / 8; if (i % 4 === 0) { g.fillStyle = i ? '#f4ead8' : '#ffb36a'; g.font = `600 ${(i ? 9.5 : 12) * k}px system-ui,sans-serif`; g.fillText('NESW'[i / 4], cx + Math.cos(a) * (cx - 10 * k), cy + Math.sin(a) * (cx - 10 * k)); } else { g.strokeStyle = 'rgba(244,234,216,.6)'; g.lineWidth = k; g.beginPath(); g.moveTo(cx + Math.cos(a) * (cx - 3 * k), cy + Math.sin(a) * (cx - 3 * k)); g.lineTo(cx + Math.cos(a) * (cx - 7 * k), cy + Math.sin(a) * (cx - 7 * k)); g.stroke(); } }
    g.restore(); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(cx, cy - 6 * k); g.lineTo(cx + 4.5 * k, cy + 5 * k); g.lineTo(cx - 4.5 * k, cy + 5 * k); g.closePath(); g.fill();
  }
  dispose(): void { this.cv.remove(); }
}
