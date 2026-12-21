import type { World } from '../world/World';

/**
 * A small round map (key N) that turns with the player: the path, the landmarks, the house and a north mark. One 2D canvas of 148 px,
 * redrawn about eight times a second, and nothing at all while hidden.
 */
const SIZE = 148, M_PER_PX = 1.7, MARK: Record<string, string> = { entrance: '#e8e2d0', honden: '#e8e2d0', summit: '#ffd9a6', koi: '#7fc6e8', lookout: '#b8e08a' };
export class Minimap {
  private cv = document.createElement('canvas'); private g = this.cv.getContext('2d')!; private acc = 0; shown: boolean;
  /** where the house is (null until it exists) */ house: { x: number; z: number } | null = null;
  constructor(private world: World, show: boolean) {
    const c = this.cv; c.width = c.height = SIZE * Math.min(2, devicePixelRatio || 1); c.setAttribute('aria-hidden', 'true');
    c.style.cssText = `position:fixed;right:14px;top:70px;width:${SIZE}px;height:${SIZE}px;z-index:4;border-radius:50%;border:2px solid rgba(244,234,216,.55);background:rgba(14,15,18,.5);pointer-events:none`;
    this.shown = show; c.style.display = show ? 'block' : 'none'; document.body.append(c);
    addEventListener('keydown', (e) => { if (e.code === 'KeyN' && !e.repeat && !e.metaKey && !e.ctrlKey) this.toggle(); });
  }
  toggle(): void { this.shown = !this.shown; this.cv.style.display = this.shown ? 'block' : 'none'; }
  update(dt: number, x: number, z: number, yaw: number): void {
    if (!this.shown) return; this.acc += dt; if (this.acc < 0.125) return; this.acc = 0;
    const g = this.g, k = this.cv.width / SIZE, cx = this.cv.width / 2, s = k / M_PER_PX, cy = cx, cos = Math.cos(yaw), sin = Math.sin(yaw);
    const px = (dx: number, dz: number): [number, number] => [cx + (dx * cos - dz * sin) * s, cy - (-dx * sin - dz * cos) * s];       // right = (cos, -sin), forward = (-sin, -cos): forward is up
    g.clearRect(0, 0, this.cv.width, this.cv.height); g.save(); g.beginPath(); g.arc(cx, cy, cx - 1, 0, 6.283); g.clip();
    const p = this.world.path, R = (SIZE / 2) * M_PER_PX * 1.2; g.strokeStyle = 'rgba(232,226,208,.8)'; g.lineWidth = 2.2 * k; g.beginPath(); let pen = false;
    for (let i = 0; i < p.count; i++) { const dx = p.xs[i] - x, dz = p.zs[i] - z; if (Math.abs(dx) > R || Math.abs(dz) > R) { pen = false; continue; } const [a, b] = px(dx, dz); if (pen) g.lineTo(a, b); else { g.moveTo(a, b); pen = true; } }
    g.stroke();
    for (const l of this.world.landmarks) { const c = MARK[l.id]; if (!c) continue; const [a, b] = px(l.x - x, l.z - z); g.fillStyle = c; g.beginPath(); g.arc(a, b, 3.2 * k, 0, 6.283); g.fill(); }
    if (this.house) { const [a, b] = px(this.house.x - x, this.house.z - z), ex = Math.min(cx - 8 * k, Math.max(-(cx - 8 * k), a - cx)), ey = Math.min(cx - 8 * k, Math.max(-(cx - 8 * k), b - cy)); g.fillStyle = '#ff9d4a'; g.beginPath(); g.arc(cx + ex, cy + ey, 4.5 * k, 0, 6.283); g.fill(); }
    const [nx, ny] = px(0, -1e4); const na = Math.atan2(ny - cy, nx - cx); g.fillStyle = '#ffd9a6'; g.font = `600 ${11 * k}px system-ui,sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('N', cx + Math.cos(na) * (cx - 10 * k), cy + Math.sin(na) * (cx - 10 * k));
    g.restore(); g.fillStyle = '#fff'; g.beginPath(); g.moveTo(cx, cy - 6 * k); g.lineTo(cx + 4.5 * k, cy + 5 * k); g.lineTo(cx - 4.5 * k, cy + 5 * k); g.closePath(); g.fill();
  }
  dispose(): void { this.cv.remove(); }
}
