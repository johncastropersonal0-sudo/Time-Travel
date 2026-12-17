import * as THREE from 'three';

export interface SegDef { name: string; len: number; grade: number; width: number; tread: number }
export interface Seg extends SegDef { s0: number; s1: number; e0: number; n: number; riser: number }
export interface Nearest { d: number; s: number; hw: number; py: number; px: number; pz: number }

/** Single continuous centreline shared by every era (world-continuity rule). */
const CTRL: [number, number][] = [
  [0, 0], [0, -70], [10, -140], [-20, -210], [-90, -250], [-170, -260], [-240, -300],
  [-250, -380], [-190, -440], [-110, -470], [-30, -520], [40, -580], [60, -660],
];

/** Authoring lengths in metres (rescaled to the curve); grade = rise per metre of path. */
const DEFS: SegDef[] = [
  { name: 'plaza', len: 40, grade: 0, width: 12, tread: 1 },
  { name: 'approach', len: 30, grade: 0.47, width: 5, tread: 0.34 },
  { name: 'courtyard', len: 50, grade: 0, width: 16, tread: 1 },
  { name: 'honden-rise', len: 60, grade: 0.4, width: 5, tread: 0.34 },
  { name: 'senbon', len: 250, grade: 0.22, width: 3.4, tread: 0.34 },
  { name: 'okusha', len: 30, grade: 0, width: 8, tread: 1 },
  { name: 'mid-stairs', len: 150, grade: 0.3, width: 4, tread: 0.34 },
  { name: 'yotsutsuji', len: 40, grade: 0, width: 12, tread: 1 },
  { name: 'upper-stairs', len: 200, grade: 0.38, width: 3.6, tread: 0.34 },
  { name: 'summit', len: 30, grade: 0, width: 8, tread: 1 },
];

export class MountainPath {
  readonly segs: Seg[] = [];
  readonly total: number;
  readonly count: number;
  readonly xs: Float32Array; readonly zs: Float32Array;
  readonly tx: Float32Array; readonly tz: Float32Array;
  readonly hwArr: Float32Array;
  private curve: THREE.CatmullRomCurve3;
  private last = 0;
  private gap = 0;        // largest distance between neighbouring samples

  constructor() {
    this.curve = new THREE.CatmullRomCurve3(CTRL.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
    const L = this.curve.getLength();
    const authored = DEFS.reduce((a, d) => a + d.len, 0);
    const k = L / authored;
    let s = 0, e = 0;
    for (const d of DEFS) {
      const n = Math.max(1, Math.round((d.len * k) / d.tread));
      const len = n * d.tread;
      const riser = d.grade * d.tread;
      this.segs.push({ ...d, s0: s, s1: s + len, e0: e, n, riser });
      s += len;
      e += n * riser;
    }
    this.total = s;
    this.count = Math.floor(s) + 1;
    this.xs = new Float32Array(this.count); this.zs = new Float32Array(this.count);
    this.tx = new Float32Array(this.count); this.tz = new Float32Array(this.count);
    this.hwArr = new Float32Array(this.count);
    const p = new THREE.Vector3(), t = new THREE.Vector3();
    for (let i = 0; i < this.count; i++) {
      const u = Math.min(1, i / this.total);
      this.curve.getPointAt(u, p);
      this.curve.getTangentAt(u, t);
      this.xs[i] = p.x; this.zs[i] = p.z;
      if (i) this.gap = Math.max(this.gap, Math.hypot(p.x - this.xs[i - 1], p.z - this.zs[i - 1]));
      const l = Math.hypot(t.x, t.z) || 1;
      this.tx[i] = t.x / l; this.tz[i] = t.z / l;
      this.hwArr[i] = this.segAt(i).width / 2;
    }
  }

  segIndexAt(s: number): number {
    for (let i = this.segs.length - 1; i >= 0; i--) if (s >= this.segs[i].s0) return i;
    return 0;
  }
  segAt(s: number): Seg { return this.segs[this.segIndexAt(s)]; }

  /** Continuous (un-stepped) path elevation. */
  smoothY(s: number): number {
    const g = this.segAt(Math.min(s, this.total - 1e-4));
    const u = Math.min(Math.max(s, 0), this.total) - g.s0;
    return g.e0 + g.grade * Math.min(u, g.s1 - g.s0);
  }

  /** Elevation of the actual walkable tread/landing surface at s. */
  steppedY(s: number): number {
    const g = this.segAt(Math.min(Math.max(s, 0), this.total - 1e-4));
    if (g.grade === 0) return g.e0;
    const k = Math.min(g.n - 1, Math.max(0, Math.floor((s - g.s0) / g.tread)));
    return g.e0 + (k + 1) * g.riser;
  }

  pointAt(s: number, out = new THREE.Vector3()): THREE.Vector3 {
    this.curve.getPointAt(Math.min(1, Math.max(0, s / this.total)), out);
    return out;
  }
  tangentAt(s: number, out = new THREE.Vector3()): THREE.Vector3 {
    this.curve.getTangentAt(Math.min(1, Math.max(0, s / this.total)), out);
    out.y = 0;
    return out.normalize();
  }

  /** `out` is filled and returned when given (no allocation) */
  nearest(x: number, z: number, out?: Nearest): Nearest {
    const { xs, zs, count, gap } = this;
    let bi = this.last, best = (x - xs[bi]) ** 2 + (z - zs[bi]) ** 2, bd = Math.sqrt(best);            // the last answer is usually close to this one
    for (let i = 0; i < count; i++) {
      const dx = x - xs[i], dz = z - zs[i];
      const d2 = dx * dx + dz * dz;
      if (d2 < best) { best = d2; bi = i; bd = Math.sqrt(d2); } else { const skip = (Math.sqrt(d2) - bd) / gap - 0.01; if (skip > 1) i += Math.floor(skip) - 1; }   // the next samples cannot be nearer yet
    }
    this.last = bi;
    const dx = x - xs[bi], dz = z - zs[bi];
    const along = dx * this.tx[bi] + dz * this.tz[bi];
    const cross = dx * this.tz[bi] - dz * this.tx[bi];
    const s = Math.min(this.total, Math.max(0, bi + Math.max(-1, Math.min(1, along))));
    const beyond = Math.abs(along) > 1.0 && (bi === 0 || bi === count - 1);
    const d = beyond ? Math.sqrt(best) : Math.abs(cross);
    const n = out ?? { d: 0, s: 0, hw: 0, py: 0, px: 0, pz: 0 };
    n.d = d; n.s = s; n.hw = this.hwArr[bi]; n.py = this.smoothY(s); n.px = xs[bi]; n.pz = zs[bi];
    return n;
  }
}
