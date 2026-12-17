import { fbm, smooth } from '../core/noise';
import type { MountainPath, Nearest } from './MountainPath';

/** the land far from the path, as [x, z, height]: the valley floor in the south, low hills everywhere else */
const FAR_LAND: [number, number, number][] = [
  [-900, 160, -13.2], [-500, 240, -13.2], [-150, 270, -13.2], [150, 270, -13.2], [500, 230, -13.2], [850, 60, -8], [1100, -350, 14], [1200, -800, 34],
  [980, -1250, 52], [450, -1560, 62], [-100, -1620, 60], [-680, -1420, 50], [-1080, -1000, 30], [-1200, -500, 8], [-1120, -80, -10],
];
/** a level shelf the land has to meet besides the path: [x, z, radius, height] */
export type Terrace = [number, number, number, number];
/** the finest grid: metres per cell and the area it covers */
const CELL = 10, X0 = -1760, X1 = 1600, Z0 = -2200, Z1 = 360;
/** from here on south the land is level with the valley floor plane of the old eras (y -14) */
export const SOUTH = 330;

/**
 * The shape of the hills, shared by every era. The path keeps its own height; the land between its loops and down to the valley is the
 * gentlest surface that joins them: every point lies halfway (in slope) between the steepest way up and the steepest way down, solved
 * once at load from a coarse to a fine grid. Low, wide swells lie on top of it.
 */
export class Relief {
  private readonly nx = Math.round((X1 - X0) / CELL) + 1;
  private readonly nz = Math.round((Z1 - Z0) / CELL) + 1;
  private readonly h: Float32Array;

  constructor(path: MountainPath, private readonly terraces: Terrace[]) { this.h = this.solve(path); }

  private solve(path: MountainPath): Float32Array {
    let prev: Float32Array | null = null, pnx = 0;
    const n: Nearest = { d: 0, s: 0, hw: 0, py: 0, px: 0, pz: 0 };
    for (const [k, its] of [[16, 200], [8, 200], [4, 160], [2, 80], [1, 30]]) {
      const g = CELL * k, nx = Math.ceil((this.nx - 1) / k) + 1, nz = Math.ceil((this.nz - 1) / k) + 1, pnz = prev ? prev.length / pnx : 0;
      const h = new Float32Array(nx * nz), hold = new Uint8Array(nx * nz), near = g * 0.75;
      for (let j = 0, q = 0; j < nz; j++) for (let i = 0; i < nx; i++, q++) {
        const x = X0 + i * g, z = Z0 + j * g; path.nearest(x, z, n);
        if (n.d < n.hw + near) { h[q] = n.py; hold[q] = 1; continue; }
        const tr = this.terraces.find((t) => Math.hypot(x - t[0], z - t[1]) < t[2] + g * 0.3); if (tr) { h[q] = tr[3]; hold[q] = 1; continue; }
        const edge = far(x, z);
        if (edge.hold || edge.d < g * 0.6) { h[q] = z > 250 ? -13.2 : edge.y; hold[q] = 1; continue; }
        if (prev) { const i0 = Math.min(pnx - 2, i >> 1), j0 = Math.min(pnz - 2, j >> 1), fx = i / 2 - i0, fz = j / 2 - j0, c = j0 * pnx + i0; h[q] = (prev[c] * (1 - fx) + prev[c + 1] * fx) * (1 - fz) + (prev[c + pnx] * (1 - fx) + prev[c + pnx + 1] * fx) * fz; }
        else h[q] = edge.y + (n.py - edge.y) * edge.d / (edge.d + n.d);
      }
      const R2 = Math.SQRT2, off = [1, -1, nx, -nx, nx + 1, nx - 1, -nx + 1, -nx - 1];
      for (let it = 0; it < its; it++) for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) {
        const q = j * nx + i; if (hold[q]) continue;
        const c = h[q]; let up = -1e9, dn = 1e9, hu = c, hd = c, du = 1, dd = 1, sum = 0;
        for (let t = 0; t < 8; t++) { const y = h[q + off[t]], r = t < 4 ? 1 : R2, s = (y - c) / r; if (t < 4) sum += y; if (s > up) { up = s; hu = y; du = r; } if (s < dn) { dn = s; hd = y; dd = r; } }
        h[q] = 0.7 * ((dd * hu + du * hd) / (du + dd)) + 0.3 * sum / 4;
      }
      prev = h; pnx = nx;
    }
    return prev!;
  }

  /** the solved surface: smooth (cubic B-spline) between the grid points; no allocation */
  base(x: number, z: number): number {
    const { h, nx, nz } = this, u = Math.min(nx - 3.001, Math.max(1, (x - X0) / CELL)), v = Math.min(nz - 3.001, Math.max(1, (z - Z0) / CELL)), i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
    const a0 = (1 - a) ** 3 / 6, a1 = (3 * a ** 3 - 6 * a * a + 4) / 6, a3 = a ** 3 / 6, a2 = 1 - a0 - a1 - a3, b0 = (1 - b) ** 3 / 6, b1 = (3 * b ** 3 - 6 * b * b + 4) / 6, b3 = b ** 3 / 6;
    let q = (j - 1) * nx + i - 1, s = 0;
    for (let t = 0; t < 4; t++, q += nx) s += (t === 0 ? b0 : t === 1 ? b1 : t === 2 ? 1 - b0 - b1 - b3 : b3) * (h[q] * a0 + h[q + 1] * a1 + h[q + 2] * a2 + h[q + 3] * a3);
    return s;
  }

  /** ground height; `n` = the nearest point of the path */
  height(x: number, z: number, n: Nearest): number {
    const off = n.d - n.hw; let still = 1;
    for (const t of this.terraces) still *= smooth(t[2], t[2] + 50, Math.sqrt((x - t[0]) ** 2 + (z - t[1]) ** 2));
    let h = this.base(x, z);
    h += fbm(x * 0.0085 + 3, z * 0.0085 - 8, 2) * 15 * still * smooth(8, 70, off);      // low, wide swells
    h += fbm(x * 0.06, z * 0.06, 2) * 0.9 * smooth(4, 22, off);                              // a gentle unevenness underfoot
    h += (n.py - 0.6 + 0.3 * smooth(0, 2, off) - h) * (1 - smooth(1.5, 7, off));          // the shoulder of the path
    const flat = smooth(SOUTH - 60, SOUTH - 5, z);
    return h + (-13.2 - h) * flat - 0.9 * flat * (1 - smooth(SOUTH + 5, SOUTH + 60, z));
  }
}

/** the far land around (x, z): its height, how far away it is, and whether (x, z) already lies on or beyond it */
function far(x: number, z: number): { y: number; d: number; hold: boolean } {
  let a = 0, b = 0, best = 1e9, inside = false;
  for (let i = 0, j = FAR_LAND.length - 1; i < FAR_LAND.length; j = i++) {
    const p = FAR_LAND[j], o = FAR_LAND[i], ex = o[0] - p[0], ez = o[1] - p[1], u = Math.min(1, Math.max(0, ((x - p[0]) * ex + (z - p[1]) * ez) / (ex * ex + ez * ez)));
    const d = Math.hypot(x - p[0] - ex * u, z - p[1] - ez * u), w = 1 / (d * d + 400); a += w * (p[2] + (o[2] - p[2]) * u); b += w; best = Math.min(best, d);
    if ((o[1] > z) !== (p[1] > z) && x < (ex * (z - p[1])) / ez + p[0]) inside = !inside;
  }
  return { y: a / b, d: best, hold: !inside };
}
