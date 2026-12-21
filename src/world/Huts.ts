import * as THREE from 'three';
import { L, MEAN, REPEAT, TINT_MAX, type Layer } from './HutMaterial';

export type V3 = [number, number, number];
type C = [number, number, number];
export type Rand = () => number;
const hex = (h: number): C => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const WHITE: C = [1, 1, 1];
const pick = <T>(r: Rand, a: readonly T[]): T => a[Math.floor(r() * a.length) % a.length];
const shade = (c: C, k: number): C => [c[0] * k, c[1] * k, c[2] * k];

/**
 * Collects the faces of a building or prop (floor at y 0, front towards +z). Every face gets texture coordinates in metres along its own
 * plane, a tint that darkens towards the ground, and its surface layer. `far` asks for the few-triangle version drawn in the distant valley.
 */
export class Shape {
  readonly pos: number[] = []; readonly nrm: number[] = []; readonly col: number[] = []; readonly hut: number[] = []; readonly idx: number[] = [];
  private lit = 0;
  constructor(readonly r: Rand, readonly far = false) {}

  /** a flat face through 3 or 4 points; `out`: roughly which way it looks. `panels`: the surface is laid out as that many panels across and up. */
  face(l: Layer, c: C, out: V3, p: V3[], panels?: [number, number]): void {
    const a = p[0], b = p[1], d = p[p.length - 1], ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const len = Math.hypot(nx, ny, nz); if (len < 1e-9) return;
    const flip = nx * out[0] + ny * out[1] + nz * out[2] < 0, k = (flip ? -1 : 1) / len; nx *= k; ny *= k; nz *= k;
    // u runs level, v up the face
    let tx = nz, tz = -nx; const t = Math.hypot(tx, tz); if (t < 0.05) { tx = 1; tz = 0; } else { tx /= t; tz /= t; }
    const bx = ny * tz, by = nz * tx - nx * tz, bz = -ny * tx, s = 1 / REPEAT[l], lit = l + 0.04 + 0.9 * ((this.lit += 0.618034) % 1), n0 = this.pos.length / 3, uv = panels ? [[0, 0], [panels[0], 0], [panels[0], panels[1]], [0, panels[1]]] : null;
    const put = (i: number): void => {
      const [x, y, z] = p[i], ao = 0.66 + 0.34 * Math.min(1, Math.max(0, (y + 0.2) / 1.1));
      this.pos.push(x, y, z); this.nrm.push(nx, ny, nz); this.col.push(c[0] * ao, c[1] * ao, c[2] * ao);
      if (uv) this.hut.push(uv[i][0], uv[i][1], lit); else this.hut.push((x * tx + z * tz) * s, (x * bx + y * by + z * bz) * s, lit);
    };
    for (let i = 0; i < p.length; i++) put(i);
    for (let i = 1; i + 1 < p.length; i++) this.idx.push(n0, n0 + (flip ? i + 1 : i), n0 + (flip ? i : i + 1));
  }

  /** box standing on y, turned about its own middle */
  box(l: Layer, c: C, w: number, h: number, d: number, x: number, y: number, z: number, yaw = 0, under = false): void {
    const cs = Math.cos(yaw), sn = Math.sin(yaw), P = (i: number, j: number, k: number): V3 => { const a = i * w / 2, b = k * d / 2; return [x + a * cs + b * sn, y + j * h, z - a * sn + b * cs]; }, N = (a: number, b: number): V3 => [a * cs + b * sn, 0, -a * sn + b * cs];
    this.face(l, c, N(0, 1), [P(-1, 0, 1), P(1, 0, 1), P(1, 1, 1), P(-1, 1, 1)]); this.face(l, c, N(0, -1), [P(1, 0, -1), P(-1, 0, -1), P(-1, 1, -1), P(1, 1, -1)]);
    this.face(l, c, N(1, 0), [P(1, 0, 1), P(1, 0, -1), P(1, 1, -1), P(1, 1, 1)]); this.face(l, c, N(-1, 0), [P(-1, 0, -1), P(-1, 0, 1), P(-1, 1, 1), P(-1, 1, -1)]);
    this.face(l, c, [0, 1, 0], [P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), P(-1, 1, -1)]); if (under) this.face(l, c, [0, -1, 0], [P(-1, 0, 1), P(1, 0, 1), P(1, 0, -1), P(-1, 0, -1)]);
  }
  /** square timber from a to b */
  beam(l: Layer, c: C, a: V3, b: V3, t: number, t2 = t): void {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]).normalize(), s = new THREE.Vector3().crossVectors(d, Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize(), u = new THREE.Vector3().crossVectors(s, d);
    const P = (e: V3, i: number, j: number): V3 => [e[0] + s.x * i * t / 2 + u.x * j * t2 / 2, e[1] + s.y * i * t / 2 + u.y * j * t2 / 2, e[2] + s.z * i * t / 2 + u.z * j * t2 / 2], at = (v: THREE.Vector3, k: number): V3 => [v.x * k, v.y * k, v.z * k];
    for (const [i0, j0, i1, j1, v, k] of [[1, -1, 1, 1, s, 1], [-1, 1, -1, -1, s, -1], [1, 1, -1, 1, u, 1], [-1, -1, 1, -1, u, -1]] as const) this.face(l, c, at(v, k), [P(a, i0, j0), P(b, i0, j0), P(b, i1, j1), P(a, i1, j1)]);
    if (!this.far) { this.face(l, c, at(d, 1), [P(b, -1, -1), P(b, 1, -1), P(b, 1, 1), P(b, -1, 1)]); this.face(l, c, at(d, -1), [P(a, -1, -1), P(a, 1, -1), P(a, 1, 1), P(a, -1, 1)]); }
  }
  /** round branch or trunk from a to b */
  limb(l: Layer, c: C, a: V3, b: V3, r0: number, r1: number, n = this.far ? 3 : 6): void {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]), len = d.length(); d.divideScalar(len); const s = new THREE.Vector3(d.y, -d.x, 0.001).normalize(), u = new THREE.Vector3().crossVectors(d, s), n0 = this.pos.length / 3, k = 1 / REPEAT[l];
    for (let i = 0; i <= n; i++) { const t = (i / n) * Math.PI * 2, x = s.x * Math.cos(t) + u.x * Math.sin(t), y = s.y * Math.cos(t) + u.y * Math.sin(t), z = s.z * Math.cos(t) + u.z * Math.sin(t); for (const [e, q, v] of [[a, r0, 0], [b, r1, len]] as const) { this.pos.push(e[0] + x * q, e[1] + y * q, e[2] + z * q); this.nrm.push(x, y, z); this.col.push(c[0], c[1], c[2]); this.hut.push((i / n) * Math.max(1, Math.round(r0 * 6.3 * k * 2)) / 2, v * k, l + 0.1); } }
    for (let i = 0; i < n; i++) { const q = n0 + i * 2; this.idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3); }
  }
  /** upright round form: rings of [radius, height] */
  lathe(l: Layer, c: C, x: number, y: number, z: number, n: number, rings: [number, number][], sx = 1, sz = 1): void {
    const P = (i: number, q: number): V3 => { const a = (i / n) * Math.PI * 2; return [x + Math.cos(a) * rings[q][0] * sx, y + rings[q][1], z + Math.sin(a) * rings[q][0] * sz]; };
    for (let q = 0; q + 1 < rings.length; q++) for (let i = 0; i < n; i++) {
      const a = ((i + 0.5) / n) * Math.PI * 2, dy = rings[q][0] - rings[q + 1][0], out: V3 = [Math.cos(a) * 0.5, Math.abs(dy) < 1e-3 ? 0 : dy * 2, Math.sin(a) * 0.5];
      const f = [P(i, q), P(i + 1, q), P(i + 1, q + 1), P(i, q + 1)]; this.face(l, c, out, rings[q + 1][0] < 1e-3 ? [f[0], f[1], f[2]] : rings[q][0] < 1e-3 ? [f[0], f[2], f[3]] : f);
    }
  }
  /** lumpy ball: clipped bushes, tree crowns, stones; `n` sides, `m` rings */
  blob(l: Layer, c: C, x: number, y: number, z: number, rx: number, ry: number, rz = rx, n = this.far ? 5 : 9, m = this.far ? 2 : 5): void {
    const wob = this.r() * 9, n0 = this.pos.length / 3, u0 = this.r(), around = Math.max(1, Math.round((Math.PI * 2 * rx) / REPEAT[l])), up = (ry + rx) * 0.9 / REPEAT[l];
    for (let j = 0; j <= m; j++) for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2, t = j / m, e = -0.35 + t * (Math.PI / 2 + 0.35), k = 1 + 0.09 * Math.sin((i % n / n) * 18.85 + wob + j) + 0.06 * Math.sin((i % n / n) * 31.4 - wob * 2 + j * 2), q = Math.cos(e) * (j === m ? 0 : k), px = Math.cos(a) * q, py = Math.sin(e) * k, pz = Math.sin(a) * q, nx = px / rx, ny = py / ry, nz = pz / rz, g = 1 / Math.hypot(nx, ny, nz), dark = 0.62 + 0.5 * Math.max(0, py);      // round shading, darker below
      this.pos.push(x + px * rx, y + py * ry, z + pz * rz); this.nrm.push(nx * g, ny * g, nz * g); this.col.push(c[0] * dark, c[1] * dark, c[2] * dark); this.hut.push(u0 + (i / n) * around, u0 + t * up, l + 0.1);
    }
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) { const a = n0 + j * (n + 1) + i, b = a + n + 1; this.idx.push(a, b, a + 1); if (j < m - 1) this.idx.push(a + 1, b, b + 1); }
  }

  /** gable roof, ridge along x, walls w x d reaching up to y; `curve`: how much the slope sags */
  gable(l: Layer, c: C, w: number, d: number, y: number, rise: number, over: number, end: number, th: number, curve = 0, dz = 0): void {
    const K = this.far || curve === 0 ? 1 : 3, X = w / 2 + end, slope = rise / (d / 2), P = (s: number, t: number, q: number, x: number): V3 => [x, y - over * slope * 0.8 + (rise + over * slope * 0.8) * t - curve * Math.sin(Math.PI * t) - q, dz + s * (d / 2 + over) * (1 - t)], dark = shade(c, 0.5);
    for (const s of [-1, 1]) {
      for (let k = 0; k < K; k++) {
        const a = k / K, b = (k + 1) / K; this.face(l, c, [0, 1, s * 0.5], [P(s, a, 0, -X), P(s, a, 0, X), P(s, b, 0, X), P(s, b, 0, -X)]); if (this.far) continue;
        this.face(L.wood, dark, [0, -1, -s * 0.5], [P(s, a, th, -X), P(s, a, th, X), P(s, b, th, X), P(s, b, th, -X)]);
        for (const e of [-1, 1]) this.face(l, shade(c, 0.8), [e, 0, 0], [P(s, a, th, e * X), P(s, b, th, e * X), P(s, b, 0, e * X), P(s, a, 0, e * X)]);
      }
      this.face(l, shade(c, 0.72), [0, 0, s], [P(s, 0, th, -X), P(s, 0, th, X), P(s, 0, 0, X), P(s, 0, 0, -X)]);
    }
  }
  /** the triangles of wall under a gable roof */
  gableEnds(l: Layer, c: C, w: number, d: number, y: number, rise: number, dz = 0): void { for (const e of [-1, 1]) this.face(l, c, [e, 0, 0], [[e * w / 2, y, dz - d / 2], [e * w / 2, y, dz + d / 2], [e * w / 2, y + rise, dz]]); }
  /** hipped roof; `ridge`: length of the ridge, `top`: half depth where it stops (0 = all the way up), `bulge` > 0 for thatch, < 0 for a swept tile roof. Returns the height and half depth where it ends. */
  hip(l: Layer, c: C, w: number, d: number, y: number, rise: number, over: number, ridge: number, th: number, bulge = 0.12, stop = 1, dz = 0): [number, number, number] {
    const K = this.far ? 1 : 3, drop = over * rise / (d / 2) * 0.4, at = (t: number): [number, number, number] => [THREE.MathUtils.lerp(w / 2 + over, ridge / 2, t), y - drop + (rise + drop) * (t + bulge * Math.sin(Math.PI * t)), THREE.MathUtils.lerp(d / 2 + over, 0, t)];
    const R = (t: number, q = 0): V3[] => { const [x, h, z] = at(t); return [[-x, h - q, dz + z], [x, h - q, dz + z], [x, h - q, dz - z], [-x, h - q, dz - z]]; }, O: V3[] = [[0, 0.6, 1], [1, 0.6, 0], [0, 0.6, -1], [-1, 0.6, 0]];
    for (let k = 0; k < K; k++) { const a = R((k / K) * stop), b = R(((k + 1) / K) * stop); for (let s = 0; s < 4; s++) { const f = [a[s], a[(s + 1) % 4], b[(s + 1) % 4], b[s]]; this.face(l, c, O[s], Math.abs(f[2][0] - f[3][0]) + Math.abs(f[2][2] - f[3][2]) < 0.05 ? f.slice(0, 3) : f); } }
    if (!this.far) { const a = R(0), b = R(0, th), i: V3[] = [[-w / 2, y, dz + d / 2], [w / 2, y, dz + d / 2], [w / 2, y, dz - d / 2], [-w / 2, y, dz - d / 2]]; for (let s = 0; s < 4; s++) { const n = (s + 1) % 4; this.face(l, shade(c, 0.7), [O[s][0], 0, O[s][2]], [b[s], b[n], a[n], a[s]]); this.face(L.wood, [0.25, 0.2, 0.16], [0, -1, 0], [b[s], b[n], i[n], i[s]]); } }
    const e = at(stop); return [e[0], e[1], e[2]];
  }
  /** a panel just in front of a wall: side 0 front, 1 right, 2 back, 3 left; (x, y) = middle of its foot along that wall, `at` = distance of the wall */
  panel(l: Layer, c: C, side: number, at: number, x: number, y: number, w: number, h: number, nu = 1, nv = 1): void {
    const a = side * Math.PI / 2, cs = Math.cos(a), sn = Math.sin(a), P = (i: number, j: number): V3 => { const u = x + i * w / 2, z = at + 0.035; return [u * cs + z * sn, y + j * h, -u * sn + z * cs]; };
    this.face(l, c, [sn, 0, cs], [P(-1, 0), P(1, 0), P(1, 1), P(-1, 1)], l === L.shoji || l === L.glass ? [nu, nv] : undefined);
  }

  /** copy everything into `to`, standing at (x, y, z); `tint` colours it over (moss) */
  into(to: Baked, x: number, y: number, z: number, yaw = 0, k = 1, tint: C = WHITE): void {
    const c = Math.cos(yaw), s = Math.sin(yaw), { pos: p, nrm: n } = this, n0 = to.pos.length / 3;
    for (let i = 0; i < p.length; i += 3) {
      const a = p[i] * k, b = p[i + 2] * k; to.pos.push(x + a * c + b * s, y + p[i + 1] * k, z - a * s + b * c); to.nrm.push(n[i] * c + n[i + 2] * s, n[i + 1], -n[i] * s + n[i + 2] * c);
      to.col.push(this.col[i] * tint[0], this.col[i + 1] * tint[1], this.col[i + 2] * tint[2]); to.hut.push(this.hut[i], this.hut[i + 1], this.hut[i + 2]);
    }
    for (const v of this.idx) to.idx.push(n0 + v);
  }
}
export interface Baked { pos: number[]; nrm: number[]; col: number[]; hut: number[]; idx: number[] }
export const baked = (): Baked => ({ pos: [], nrm: [], col: [], hut: [], idx: [] });
/** packed for the GPU: 36 bytes a corner; tints are stored divided by TINT_MAX */
export function bakedGeometry(b: Baked): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry(), n = b.pos.length / 3, nrm = new Int8Array(n * 4), col = new Uint16Array(n * 4);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { nrm[i * 4 + k] = Math.round(b.nrm[i * 3 + k] * 127); col[i * 4 + k] = Math.min(65535, b.col[i * 3 + k] * (65535 / TINT_MAX)); }
  for (let i = 0; i < n; i++) col[i * 4 + 3] = 65535;
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(b.pos), 3)); g.setAttribute('normal', new THREE.BufferAttribute(nrm, 4, true)); g.setAttribute('color', new THREE.BufferAttribute(col, 4, true)); g.setAttribute('aHut', new THREE.BufferAttribute(new Float32Array(b.hut), 3));
  g.setIndex(n > 65535 ? new THREE.BufferAttribute(new Uint32Array(b.idx), 1) : new THREE.BufferAttribute(new Uint16Array(b.idx), 1)); g.computeBoundingSphere();
  return g;
}
/** the same corner in a plain colour (the far valley has no textures) */
export const plainColour = (s: Shape, i: number): C => { const m = MEAN[Math.floor(s.hut[i + 2] + 0.001)]; return [s.col[i] * m[0], s.col[i + 1] * m[1], s.col[i + 2] * m[2]]; };

// ---------- colours ----------
const THATCH = [0xc9ae7c, 0xa58e69, 0x8d7a5e, 0xb89a62, 0x9a8f7a].map(hex), TILE = [0x7c828c, 0x6b6f76, 0x8d8f92, 0x5d646e, 0x8a7d74].map(hex), WOOD = [0x8a6647, 0x6f533b, 0x9c7a56, 0x5b4636, 0x84705c].map(hex), DARK = [0x3c2c20, 0x4a3626, 0x33261d].map(hex);
const PLASTER = [0xf2ead8, 0xe3cfa4, 0xd9b98a, 0xefe7dc, 0xcaa57c].map(hex), STONE = [0xd2cec4, 0xc2bdb0, 0xdcd5c3].map(hex), CLOTH = [0x24406b, 0x7d2b25, 0x2f5040, 0x5a2d5e, 0x8a6a2a].map(hex);
const CLAP = [0xf1efe6, 0xbfd2c0, 0xe7cfa6, 0xb9cad6, 0xd9b3a3].map(hex), SIDING = [0xefece4, 0xd8c7a8, 0x9fb0bb, 0xb08d6f, 0x6e747a, 0xe3d9c8, 0xc5b1a0].map(hex), METAL = [0x54616e, 0x7a3b30, 0x3f5548, 0x8b9096, 0x2f3338, 0x8f6a45].map(hex), LEAF = [0x5f8f3c, 0x476f34, 0x7fa043, 0x3b6138].map(hex);

/** footprint of a building and the top of its chimney or smoke hole (0 = none) */
export interface Foot { w: number; d: number; h: number; smoke?: V3 }
export type Design = (s: Shape) => Foot;

/** thatched farmhouse: hipped roof, veranda, paper doors, crossed logs on the ridge */
const minka = (roof: Layer) => (s: Shape): Foot => {
  const r = s.r, w = 8.4 + r() * 4.4, d = 6 + r() * 1.8, h = 2.75 + r() * 0.3, th = pick(r, THATCH), pl = pick(r, PLASTER), dk = pick(r, DARK), tin = pick(r, METAL), rise = 3.5 + r() * 1.3, ridge = w * (0.34 + r() * 0.16), tall = r() < 0.35;
  s.box(L.plaster, pl, w, h, d, 0, 0, 0); s.hip(roof, roof === L.thatch ? th : tin, w, d, h, rise, 1.05, ridge, roof === L.thatch ? 0.55 : 0.25, roof === L.thatch ? 0.1 : 0.02);
  s.box(roof === L.thatch ? L.thatch : L.metal, roof === L.thatch ? shade(th, 0.75) : shade(tin, 0.8), ridge + 0.9, 0.42, 0.75, 0, h + rise - 0.16, 0);
  if (!s.far) {
    s.box(L.wood, dk, w + 0.08, 0.95, d + 0.08, 0, 0, 0); for (let i = 0; i <= 5; i++) for (const z of [-1, 1]) s.box(L.wood, dk, 0.17, h, 0.1, (i / 5 - 0.5) * (w - 0.17), 0, z * d / 2);
    const n = Math.max(3, Math.round(w * 0.5)), x0 = w * 0.1; s.panel(L.shoji, WHITE, 0, d / 2 + 0.05, x0, 0.4, n * 0.95, 1.8, n, 1); s.panel(L.wood, WOOD[0], 0, d / 2 + 0.06, -w * 0.36, 0, w * 0.18, 2, 1, 1);
    s.box(L.wood, pick(r, WOOD), w * 0.72, 0.12, 0.95, w * 0.1, 0.36, d / 2 + 0.5); for (let i = 0; i < 4; i++) s.box(L.wood, dk, 0.13, h - 0.75, 0.13, w * 0.1 + (i / 3 - 0.5) * w * 0.7, 0, d / 2 + 0.8);
    s.panel(L.shoji, WHITE, 1, w / 2 + 0.05, 0, 1, 1.5, 1, 2, 0.6); s.panel(L.lattice, WHITE, 3, w / 2 + 0.05, 0.4, 1, 1.6, 0.9);
    if (roof === L.thatch) for (let i = 0; i < 5; i++) { const x = (i / 4 - 0.5) * ridge; for (const z of [-1, 1]) s.beam(L.wood, dk, [x, h + rise + 0.75, -z * 0.35], [x, h + rise - 0.45, z * 0.95], 0.15); }
    if (tall) { s.box(L.wood, dk, ridge * 0.45, 0.5, 0.8, 0, h + rise + 0.2, 0); s.gable(L.thatch, th, ridge * 0.45, 0.8, h + rise + 0.7, 0.4, 0.3, 0.25, 0.14); }
  }
  return { w: w + 0.4, d: d + 1.6, h: h + rise, smoke: [0, h + rise + 0.5, 0] };
};
/** praying-hands farmhouse of the mountains: steep thatch almost to the ground, several floors of paper windows in the gable */
const gassho: Design = (s) => {
  const r = s.r, w = 9 + r() * 4, d = 7 + r() * 1.6, h = 2.3, rise = 6.2 + r() * 1.6, th = pick(r, THATCH), bd = pick(r, WOOD), dk = pick(r, DARK), pl = pick(r, PLASTER);
  s.box(L.wood, bd, w, h, d, 0, 0, 0); s.gable(L.thatch, th, w, d, h, rise, 0.75, 0.7, 0.6); s.gableEnds(L.plaster, pl, w, d, h, rise - 0.35);
  if (!s.far) {
    for (const e of [1, 3]) { for (const [y, n] of [[h + 0.25, 4], [h + 2.1, 2], [h + 3.9, 1]] as const) { s.panel(L.shoji, WHITE, e, w / 2, 0, y, n * 0.85, 1.05, n, 0.7); s.panel(L.wood, dk, e, w / 2 + 0.02, 0, y - 0.3, d * (1 - (y - h) / rise) * 0.8, 0.16); } s.panel(L.shoji, WHITE, e, w / 2 + 0.02, 0.3, 0.2, 2.7, 1.8, 3, 1); }
    s.panel(L.shoji, WHITE, 0, d / 2 + 0.02, 0.6, 0.15, 4.2, 1.8, 5, 1); s.box(L.thatch, shade(th, 0.7), w + 1.7, 0.4, 0.8, 0, h + rise - 0.3, 0); for (let i = 0; i < 7; i++) s.beam(L.wood, dk, [(i / 6 - 0.5) * w, h + rise + 0.15, -0.9], [(i / 6 - 0.5) * w, h + rise + 0.15, 0.9], 0.12);
  }
  return { w: w + 0.6, d: d + 0.6, h: h + rise, smoke: [0, h + rise + 0.5, 0] };
};
/** storehouse with thick fireproof walls: white or black plaster over a dark foot, small shuttered windows */
const kura: Design = (s) => {
  const r = s.r, w = 5.6 + r() * 2.6, d = 4.4 + r() * 1.2, h = 4.1 + r() * 1.2, rise = 1.7, col = pick(r, [0xf6f3ea, 0xf6f3ea, 0x4a4a4c, 0xe6d6b4].map(hex)), ti = pick(r, TILE);
  s.box(L.plaster, col, w, h, d, 0, 0, 0); s.gable(L.tile, ti, w, d, h, rise, 0.55, 0.45, 0.3, 0.08); s.gableEnds(L.plaster, col, w, d, h, rise);
  s.box(L.tile, shade(ti, 0.7), w + 0.95, 0.34, 0.4, 0, h + rise - 0.05, 0);
  if (!s.far) {
    s.box(L.tile, [0.32, 0.33, 0.35], w + 0.08, 1.15, d + 0.08, 0, 0, 0); s.box(L.plaster, shade(col, 0.92), w + 0.2, 0.22, d + 0.2, 0, h - 0.3, 0, 0, true);
    s.box(L.plaster, shade(col, 0.95), 1.9, 2.3, 0.28, 0, 0, d / 2 + 0.1); s.panel(L.wood, pick(r, DARK), 0, d / 2 + 0.22, 0, 0.1, 1.2, 1.95); s.gable(L.tile, ti, 2.1, 0.9, 2.5, 0.4, 0.2, 0.15, 0.1, 0, d / 2 + 0.35);
    for (const e of [1, 3]) { s.panel(L.lattice, WHITE, e, w / 2, 0, h - 1.2, 0.8, 0.7); for (const k of [-1, 1]) s.box(L.plaster, shade(col, 0.95), 0.18, 0.8, 0.5, (e === 1 ? 1 : -1) * (w / 2 + 0.12), h - 1.25, k * 0.68); }
    s.panel(L.lattice, WHITE, 0, d / 2, 0, h - 1.15, 0.8, 0.7);
  }
  return { w: w + 0.3, d: d + 0.5, h: h + rise };
};
/** town house: lattice front, a low upper floor, cloth over the door */
const machiya: Design = (s) => {
  const r = s.r, w = 6.4 + r() * 4, d = 6.4 + r() * 1.6, h1 = 2.7, h2 = 1.5 + r() * 0.8, rise = 1.9 + r() * 0.5, pl = pick(r, PLASTER), dk = pick(r, DARK), ti = pick(r, TILE), cl = pick(r, CLOTH);
  s.box(L.wood, pick(r, WOOD), w, h1, d, 0, 0, 0); s.box(L.plaster, pl, w, h2, d - 0.5, 0, h1, -0.25); s.gable(L.tile, ti, w, d - 0.5, h1 + h2, rise, 0.7, 0.35, 0.22, 0.1, -0.25); s.gableEnds(L.plaster, pl, w, d - 0.5, h1 + h2, rise, -0.25);
  if (!s.far) {
    s.box(L.tile, shade(ti, 0.7), w + 0.75, 0.3, 0.36, 0, h1 + h2 + rise - 0.04, -0.25);
    s.face(L.tile, ti, [0, 1, 0.4], [[-w / 2 - 0.25, h1 - 0.12, d / 2 + 0.95], [w / 2 + 0.25, h1 - 0.12, d / 2 + 0.95], [w / 2 + 0.25, h1 + 0.42, d / 2 - 0.5], [-w / 2 - 0.25, h1 + 0.42, d / 2 - 0.5]]); s.face(L.wood, shade(dk, 0.6), [0, -1, 0], [[-w / 2 - 0.25, h1 - 0.24, d / 2 + 0.95], [w / 2 + 0.25, h1 - 0.24, d / 2 + 0.95], [w / 2 + 0.25, h1 + 0.2, d / 2 - 0.4], [-w / 2 - 0.25, h1 + 0.2, d / 2 - 0.4]]);
    s.face(L.tile, shade(ti, 0.6), [0, 0, 1], [[-w / 2 - 0.25, h1 - 0.24, d / 2 + 0.95], [w / 2 + 0.25, h1 - 0.24, d / 2 + 0.95], [w / 2 + 0.25, h1 - 0.12, d / 2 + 0.95], [-w / 2 - 0.25, h1 - 0.12, d / 2 + 0.95]]);
    const door = (r() - 0.5) * w * 0.5, left = door - 1 + w / 2, right = w / 2 - door - 1; if (left > 0.8) s.panel(L.lattice, WHITE, 0, d / 2, -w / 2 + left / 2, 0.35, left - 0.2, 1.9); if (right > 0.8) s.panel(L.lattice, WHITE, 0, d / 2, w / 2 - right / 2, 0.35, right - 0.2, 1.9);
    s.panel(L.shoji, WHITE, 0, d / 2, door, 0.05, 1.8, 1.95, 2, 1); s.panel(L.plaster, cl, 0, d / 2 + 0.5, door, 1.5, 1.8, 0.75); const n = Math.round(w / 1.6); for (let i = 0; i < n; i++) s.panel(L.lattice, WHITE, 0, d / 2 - 0.5, (i + 0.5 - n / 2) * 1.5, h1 + 0.65, 1, h2 * 0.45);
    for (let i = 0; i < 5; i++) s.box(L.wood, dk, 0.15, h1, 0.09, (i / 4 - 0.5) * (w - 0.15), 0, d / 2 + 0.01); s.panel(L.lattice, WHITE, 1, w / 2, 0, 1, 1.2, 0.9);
  }
  return { w: w + 0.2, d: d + 0.6, h: h1 + h2 + rise };
};
/** Meiji merchant shopfront (the street in the benchmark picture): dark timber two storeys, shuttered shop below, balcony above, deep tiled eaves with paper lanterns hung from them */
const shopfront: Design = (s) => {
  const r = s.r, w = 5.4 + r() * 2.8, d = 7 + r() * 1.4, h1 = 3.0, h2 = 2.5, rise = 2.1, wd = pick(r, [0x8a6240, 0x7a5638, 0x946a44].map(hex)), pl = pick(r, PLASTER), ti = pick(r, TILE), cl = pick(r, CLOTH), dk = pick(r, DARK);
  s.box(L.wood, wd, w, h1, d, 0, 0, 0); s.box(L.wood, shade(wd, 0.9), w, h2, d - 0.4, 0, h1, -0.2);
  s.gable(L.tile, ti, w, d - 0.4, h1 + h2, rise, 0.8, 0.5, 0.24, 0.1, -0.2); s.gableEnds(L.plaster, pl, w, d - 0.4, h1 + h2, rise, -0.2);
  if (!s.far) {
    s.box(L.tile, shade(ti, 0.7), w + 0.9, 0.3, 0.4, 0, h1 + h2 + rise - 0.04, -0.2);
    s.face(L.tile, ti, [0, 1, 0.5], [[-w / 2 - 0.3, h1 - 0.1, d / 2 + 1.1], [w / 2 + 0.3, h1 - 0.1, d / 2 + 1.1], [w / 2 + 0.3, h1 + 0.5, d / 2 - 0.2], [-w / 2 - 0.3, h1 + 0.5, d / 2 - 0.2]]);
    s.face(L.wood, shade(dk, 0.6), [0, -1, 0], [[-w / 2 - 0.3, h1 - 0.22, d / 2 + 1.1], [w / 2 + 0.3, h1 - 0.22, d / 2 + 1.1], [w / 2 + 0.3, h1 + 0.2, d / 2 - 0.2], [-w / 2 - 0.3, h1 + 0.2, d / 2 - 0.2]]);
    s.panel(L.lattice, WHITE, 0, d / 2 + 0.02, -w * 0.16, 0.3, w * 0.62, 2.3); s.panel(L.shoji, WHITE, 0, d / 2 + 0.03, w * 0.34, 0.1, 1.6, 2.2, 2, 1);
    s.panel(L.plaster, cl, 0, d / 2 + 0.5, w * 0.34, 1.7, 1.7, 0.8); s.panel(L.shoji, WHITE, 0, d / 2 - 0.2, 0, h1 + 0.35, w * 0.8, 1.7, Math.round(w / 1.3), 1);
    s.box(L.wood, dk, w + 0.3, 0.1, 0.9, 0, h1 + 0.02, d / 2 + 0.45, 0, true); for (const x of [-1, 1]) s.box(L.wood, dk, 0.1, 0.9, 0.08, x * (w / 2 + 0.1), h1 + 0.1, d / 2 + 0.8);
    s.box(L.wood, dk, w + 0.3, 0.08, 0.08, 0, h1 + 1.0, d / 2 + 0.88);
    for (let i = 0; i < 6; i++) s.box(L.wood, dk, 0.14, h1, 0.1, (i / 5 - 0.5) * (w - 0.14), 0, d / 2 + 0.02);
    for (const x of [-w * 0.36, w * 0.0, w * 0.36]) { s.beam(L.wood, dk, [x, h1 - 0.1, d / 2 + 0.95], [x, h1 - 0.45, d / 2 + 0.95], 0.015); s.box(L.shoji, [1.5, 0.85, 0.55], 0.5, 0.72, 0.5, x, h1 - 1.2, d / 2 + 0.95); s.box(L.wood, dk, 0.58, 0.06, 0.58, x, h1 - 0.5, d / 2 + 0.95); s.box(L.wood, dk, 0.58, 0.06, 0.58, x, h1 - 1.26, d / 2 + 0.95); }
  }
  return { w: w + 0.3, d: d + 1.2, h: h1 + h2 + rise };
};
/** roadside tea house: open front, bark roof with a small gable on top, red benches */
const chaya: Design = (s) => {
  const r = s.r, w = 5.2 + r() * 1.6, d = 4.2 + r() * 0.6, h = 2.4, bark = pick(r, [0x7d6a55, 0x8f7a5c, 0x6c6456].map(hex)), dk = pick(r, DARK), pl = pick(r, PLASTER), cl = pick(r, CLOTH), rise = 2.2, ridge = w * 0.52;
  s.box(L.plaster, pl, w, h, d * 0.55, 0, 0, -d * 0.225); const [, y, z] = s.hip(L.thatch, bark, w, d, h, rise, 0.9, ridge, 0.22, -0.05, 0.6); s.gable(L.thatch, bark, ridge + 1, z * 2, y - 0.05, rise * 0.55, 0.12, 0.3, 0.16); s.gableEnds(L.lattice, WHITE, ridge + 1, z * 2, y - 0.1, rise * 0.5);
  if (!s.far) {
    for (const x of [-1, 0, 1]) s.box(L.wood, dk, 0.15, h, 0.15, x * (w / 2 - 0.1), 0, d / 2 - 0.1); s.box(L.wood, pick(r, WOOD), w, 0.4, d * 0.45, 0, 0, d * 0.275); s.panel(L.shoji, WHITE, 0, d * 0.05, 0, 0.42, w * 0.8, 1.8, 4, 1); s.box(L.wood, dk, w, 0.18, 0.14, 0, h - 0.2, d / 2 - 0.1);
    for (let i = 0; i < 3; i++) s.panel(L.plaster, cl, 0, d / 2 - 0.02, (i - 1) * w * 0.28, h - 0.95, w * 0.24, 0.75);
    for (const x of [-0.9, 1.1]) { s.box(L.plaster, [0.62, 0.07, 0.05], 1.5, 0.07, 0.7, x, 0.42, d / 2 + 1.1, 0, true); for (const k of [-0.6, 0.6]) s.box(L.wood, dk, 0.09, 0.42, 0.5, x + k, 0, d / 2 + 1.1); }
    const ux = w / 2 + 0.5, uz = d / 2 + 1.2; s.beam(L.wood, dk, [ux, 0, uz], [ux, 2.5, uz], 0.07); s.lathe(L.plaster, [0.66, 0.08, 0.06], ux, 2.1, uz, 12, [[1.35, 0], [0.7, 0.36], [0, 0.5]]); s.lathe(L.plaster, [0.4, 0.05, 0.04], ux, 2.07, uz, 12, [[1.35, 0], [0, 0.42]]);
  }
  return { w: w + 0.2, d, h: h + rise };
};
/** woodcutter's hut: rough boards, a shingle roof held down by stones, firewood along the wall */
const woodhut: Design = (s) => {
  const r = s.r, w = 3.8 + r() * 1.6, d = 3.2 + r() * 0.8, h = 2 + r() * 0.3, bd = pick(r, WOOD), rf = pick(r, WOOD), dk = pick(r, DARK), rise = 0.9 + r() * 0.5;
  s.box(L.wood, bd, w, h, d, 0, 0, 0); s.gable(L.wood, shade(rf, 0.85), w, d, h, rise, 0.5, 0.45, 0.1); s.gableEnds(L.wood, bd, w, d, h, rise);
  if (!s.far) {
    s.panel(L.wood, dk, 0, d / 2, -w * 0.15, 0, 1, 1.75); s.panel(L.lattice, WHITE, 0, d / 2, w * 0.28, 0.95, 0.8, 0.6); for (const x of [-1, 1]) for (const z of [-1, 1]) s.box(L.wood, dk, 0.15, h, 0.15, x * w / 2, 0, z * d / 2);
    for (const z of [-1, 1]) { const y = h + rise * 0.42; s.beam(L.wood, dk, [-w / 2 - 0.4, y + 0.1, z * d * 0.31], [w / 2 + 0.4, y + 0.1, z * d * 0.31], 0.1); for (let i = 0; i < 5; i++) s.blob(L.stone, pick(r, STONE), (i / 4 - 0.5) * w + (r() - 0.5) * 0.3, y + 0.16, z * d * 0.31 + 0.02, 0.17 + r() * 0.06, 0.13); }
    for (let j = 0; j < 4; j++) for (let i = 0; i < 6 - (j >> 1); i++) s.beam(L.wood, shade(pick(r, WOOD), 1.15), [w / 2 + 0.08, 0.13 + j * 0.23, (i - 2.5 + (j % 2) * 0.5) * 0.26], [w / 2 + 0.72, 0.13 + j * 0.23, (i - 2.5 + (j % 2) * 0.5) * 0.26], 0.2);
  }
  return { w: w + 1, d: d + 0.3, h: h + rise, smoke: [w * 0.2, h + rise + 0.2, 0] };
};
/** rice store on stilts with a ladder */
const takakura: Design = (s) => {
  const r = s.r, w = 3.6 + r() * 0.8, d = 3 + r() * 0.6, f = 1.5 + r() * 0.5, h = 1.5, th = pick(r, THATCH), bd = pick(r, WOOD), dk = pick(r, DARK);
  s.box(L.wood, bd, w, h, d, 0, f, 0, 0, true); s.hip(L.thatch, th, w, d, f + h, 2.5, 0.7, w * 0.35, 0.4, 0.1); for (const x of [-1, 1]) for (const z of [-1, 1]) s.box(L.wood, dk, 0.24, f, 0.24, x * (w / 2 - 0.3), 0, z * (d / 2 - 0.3));
  if (!s.far) { for (const x of [-1, 1]) for (const z of [-1, 1]) s.box(L.stone, STONE[0], 0.7, 0.12, 0.7, x * (w / 2 - 0.3), f - 0.16, z * (d / 2 - 0.3), 0, true); for (const x of [-0.28, 0.28]) s.beam(L.wood, dk, [x, 0, d / 2 + 1.1], [x, f + 0.15, d / 2 + 0.05], 0.09); for (let i = 1; i < 6; i++) { const t = i / 6; s.beam(L.wood, dk, [-0.28, f * t, d / 2 + 1.1 - t * 1.05], [0.28, f * t, d / 2 + 1.1 - t * 1.05], 0.06); } s.panel(L.wood, dk, 0, d / 2, 0, f + 0.1, 0.9, 1.2); s.box(L.thatch, shade(th, 0.75), w * 0.35 + 0.7, 0.3, 0.55, 0, f + h + 2.35, 0); }
  return { w, d, h: f + h + 2.5 };
};
/** wooden house in the western style of the 1880s: painted boards, tall windows, a porch on columns */
const western: Design = (s) => {
  const r = s.r, w = 8 + r() * 3, d = 6.6 + r() * 1.4, h = 5.6, c = pick(r, CLAP), ti = pick(r, TILE), trim = hex(0xf6f2e6), green = pick(r, [0x35594a, 0x6b3a2c, 0x2f4558].map(hex));
  s.box(L.clap, c, w, h, d, 0, 0, 0); s.hip(L.tile, ti, w, d, h, 2.1, 0.5, w * 0.4, 0.2, 0);
  if (!s.far) {
    s.box(L.plaster, trim, w + 0.16, 0.22, d + 0.16, 0, 2.75, 0, 0, true); s.box(L.plaster, trim, w + 0.2, 0.26, d + 0.2, 0, h - 0.3, 0, 0, true); for (const x of [-1, 1]) for (const z of [-1, 1]) s.box(L.plaster, trim, 0.26, h, 0.26, x * w / 2, 0, z * d / 2);
    const n = Math.round(w / 2.1), win = (side: number, at: number, x: number, y: number): void => { s.panel(L.plaster, trim, side, at, x, y - 0.1, 1.15, 1.85); s.panel(L.glass, WHITE, side, at + 0.03, x, y, 0.9, 1.62); for (const k of [-1, 1]) s.panel(L.clap, green, side, at + 0.02, x + k * 0.72, y, 0.42, 1.62); };
    for (const y of [0.7, 3.4]) { for (let i = 0; i < n; i++) if (y > 1 || Math.abs(i - (n - 1) / 2) > 0.6) win(0, d / 2, (i - (n - 1) / 2) * (w / n), y); for (const e of [1, 3]) for (const z of [-1, 1]) win(e, w / 2, z * d * 0.24, y); }
    s.box(L.plaster, trim, 3.2, 0.2, 1.9, 0, 2.75, d / 2 + 0.95, 0, true); s.gable(L.tile, ti, 3.2, 1.9, 2.95, 0.6, 0.2, 0.15, 0.12, 0, d / 2 + 0.95); for (const x of [-1.4, 1.4]) s.lathe(L.plaster, trim, x, 0, d / 2 + 1.75, 8, [[0.16, 0], [0.13, 2.75]]); s.panel(L.wood, green, 0, d / 2 + 0.02, 0, 0, 1.4, 2.2);
    s.box(L.brick, WHITE, 0.6, 2.2, 0.6, w * 0.28, h + 0.6, -d * 0.12);
  }
  return { w: w + 0.2, d: d + 0.3, h: h + 2.1, smoke: [w * 0.28, h + 3, -d * 0.12] };
};
/** red brick workshop: tall windows, a stack */
const brickhall: Design = (s) => {
  const r = s.r, w = 11 + r() * 6, d = 6.5 + r() * 1.5, h = 4.4 + r() * 1.2, k = 0.85 + r() * 0.35, c: C = [k, k, k], ti = pick(r, TILE), sy = 9 + r() * 4;
  s.box(L.brick, c, w, h, d, 0, 0, 0); s.gable(L.tile, ti, w, d, h, 2.3, 0.35, 0.25, 0.2); s.gableEnds(L.brick, c, w, d, h, 2.3); s.lathe(L.brick, c, -w * 0.36, 0, -d / 2 - 0.9, s.far ? 5 : 10, [[0.75, 0], [0.5, sy], [0.6, sy + 0.1], [0.6, sy + 0.5]]);
  if (!s.far) { const n = Math.round(w / 2.4); for (let i = 0; i < n; i++) { const x = (i + 0.5 - n / 2) * (w / n); for (const e of [0, 2]) if (!(e === 0 && i === (n >> 1))) { s.panel(L.plaster, STONE[2], e, d / 2, x, 1.05, 1.25, 2.5); s.panel(L.glass, WHITE, e, d / 2 + 0.03, x, 1.15, 1, 2.25, 1, 2); } } s.panel(L.wood, pick(r, DARK), 0, d / 2 + 0.02, ((n >> 1) + 0.5 - n / 2) * (w / n), 0, 2, 2.9); s.box(L.plaster, STONE[2], w + 0.12, 0.25, d + 0.12, 0, h - 0.5, 0, 0, true); for (const e of [1, 3]) s.panel(L.glass, WHITE, e, w / 2, 0, h + 0.2, 1.1, 1.1); }
  return { w: w + 0.2, d: d + 2.2, h: h + 2.3, smoke: [-w * 0.36, sy + 0.8, -d / 2 - 0.9] };
};
/** village school of the Meiji years: long and white, with a little clock tower */
const school: Design = (s) => {
  const r = s.r, w = 13 + r() * 4, d = 6.4, h = 3.8, c = pick(r, CLAP), ti = pick(r, TILE), trim = hex(0xf6f2e6);
  s.box(L.clap, c, w, h, d, 0, 0, 0); s.hip(L.tile, ti, w, d, h, 2, 0.5, w * 0.62, 0.2, 0); s.box(L.clap, c, 2.6, 7.2, 2.6, 0, 0, d / 2 + 0.6); s.hip(L.tile, ti, 2.6, 2.6, 7.2, 2, 0.35, 0.04, 0.14, -0.06, 1, d / 2 + 0.6);
  if (!s.far) { const n = 5; for (const sd of [-1, 1]) for (let i = 0; i < n - 2; i++) { const x = sd * (2.2 + i * ((w / 2 - 2.6) / (n - 2)) + 0.5); s.panel(L.plaster, trim, 0, d / 2, x, 0.85, 1.2, 1.95); s.panel(L.glass, WHITE, 0, d / 2 + 0.03, x, 0.95, 0.95, 1.75); } s.panel(L.wood, hex(0x35594a), 0, d / 2 + 1.9, 0, 0, 1.5, 2.3); s.panel(L.glass, WHITE, 0, d / 2 + 1.9, 0, 3.2, 1, 1.5); s.lathe(L.plaster, trim, 0, 5.6, d / 2 + 1.92, 12, [[0.62, 0], [0.62, 0.02]]); s.panel(L.plaster, trim, 0, d / 2 + 1.91, 0, 5.4, 1.2, 1.2); s.beam(L.wood, DARK[0], [0, 6, d / 2 + 1.97], [0.02, 6.45, d / 2 + 1.97], 0.07); s.beam(L.wood, DARK[0], [0, 6, d / 2 + 1.97], [0.3, 5.9, d / 2 + 1.97], 0.07); s.box(L.plaster, trim, w + 0.15, 0.2, d + 0.15, 0, h - 0.25, 0, 0, true); }
  return { w: w + 0.2, d: d + 2.4, h: 9.2 };
};
/** two-storey family house of today */
const house: Design = (s) => {
  const r = s.r, w = 7 + r() * 2.6, d = 6.2 + r() * 1.2, h = 5.2, c = pick(r, SIDING), c2 = pick(r, SIDING), met = r() < 0.5, rc = met ? pick(r, METAL) : pick(r, TILE), rise = 1.5 + r() * 0.8, wing = r() < 0.6, sd = r() < 0.5 ? -1 : 1;
  s.box(L.clap, c, w, 2.7, d, 0, 0, 0); s.box(L.plaster, c2, w, h - 2.7, d - 0.4, 0, 2.7, -0.2); if (r() < 0.5) { s.gable(met ? L.metal : L.tile, rc, w, d, h, rise, 0.5, 0.5, 0.16); s.gableEnds(L.plaster, c2, w, d, h, rise); } else s.hip(met ? L.metal : L.tile, rc, w, d, h, rise, 0.55, w * 0.35, 0.16, 0);
  if (wing) { s.box(L.clap, c, w * 0.45, 2.7, 2.4, sd * w * 0.27, 0, d / 2 + 1.2); s.gable(met ? L.metal : L.tile, rc, w * 0.45, 2.4, 2.7, 0.8, 0.3, 0.3, 0.12, 0, d / 2 + 1.2); s.gableEnds(L.clap, c, w * 0.45, 2.4, 2.7, 0.8, d / 2 + 1.2); }
  if (!s.far) {
    const f = wing ? d / 2 + 2.4 : d / 2; s.panel(L.glass, WHITE, 0, f, wing ? sd * w * 0.27 : sd * w * 0.22, 0.25, 2.2, 2, 2, 1); s.panel(L.wood, pick(r, WOOD), 0, d / 2, -sd * w * 0.12, 0, 0.95, 2.1);
    s.panel(L.glass, WHITE, 0, d / 2 - 0.4, -sd * w * 0.24, 2.95, 2.4, 1.9, 2, 1); s.box(L.metal, SIDING[4], w * 0.5, 0.12, 1.1, -sd * w * 0.24, 2.7, d / 2 + 0.15, 0, true); s.box(L.clap, c2, w * 0.5, 0.95, 0.08, -sd * w * 0.24, 2.8, d / 2 + 0.66); for (const k of [-1, 1]) s.box(L.clap, c2, 0.08, 0.95, 1, -sd * w * 0.24 + k * w * 0.25, 2.8, d / 2 + 0.15);
    for (const e of [1, 3]) { s.panel(L.glass, WHITE, e, w / 2, 0.8, 1.1, 1.4, 1, 1, 1); s.panel(L.glass, WHITE, e, w / 2, -0.9, 3.6, 1.2, 1, 1, 1); } s.box(L.metal, SIDING[0], 0.85, 0.75, 0.32, sd * w * 0.42, 0.1, -d / 2 - 0.25);
    if (r() < 0.45) { const y = h + rise * 0.5, z = d * 0.25; s.box(L.glass, [0.35, 0.42, 0.62], w * 0.6, 0.06, 0.02, 0, y, z); s.face(L.glass, [0.4, 0.5, 0.8], [0, 1, 0.5], [[-w * 0.3, h + rise * 0.12 + 0.12, d * 0.44], [w * 0.3, h + rise * 0.12 + 0.12, d * 0.44], [w * 0.3, h + rise * 0.86 + 0.12, d * 0.07], [-w * 0.3, h + rise * 0.86 + 0.12, d * 0.07]], [5, 2]); }
  }
  return { w: w + 0.2, d: d + (wing ? 5 : 1.4), h: h + rise };
};
/** flat-roofed modern house: shifted boxes, wood and white, wide glass */
const cube: Design = (s) => {
  const r = s.r, w = 7 + r() * 3, d = 6 + r() * 1.5, a = pick(r, SIDING), b = r() < 0.5 ? pick(r, WOOD) : pick(r, SIDING), sd = r() < 0.5 ? -1 : 1;
  s.box(L.plaster, a, w, 3, d, 0, 0, 0); s.box(r() < 0.5 ? L.clap : L.wood, b, w * 0.72, 2.9, d * 0.95, sd * w * 0.18, 3, 0.5, 0, true);
  if (!s.far) { s.panel(L.glass, WHITE, 0, d / 2, -sd * w * 0.15, 0.2, w * 0.5, 2.3, 4, 1); s.panel(L.glass, WHITE, 0, d * 0.475 + 0.5, sd * w * 0.18, 3.6, w * 0.42, 1.6, 3, 1); s.panel(L.wood, pick(r, DARK), 0, d / 2, sd * w * 0.36, 0, 1, 2.2); s.box(L.metal, SIDING[4], w * 0.74, 0.14, d * 0.97, sd * w * 0.18, 5.9, 0.5); s.box(L.metal, SIDING[4], w + 0.05, 0.14, d + 0.05, 0, 3, 0); for (const e of [1, 3]) { s.panel(L.glass, WHITE, e, w / 2, 0.6, 1, 1.6, 1.1, 2, 1); s.panel(L.glass, WHITE, e, w * 0.36 + (e === 1 ? sd : -sd) * w * 0.18, -0.4, 4, 0.8, 1.2, 1, 1); } }
  return { w, d: d + 1.1, h: 6 };
};
/** small block of flats with balconies and outside stairs */
const flats: Design = (s) => {
  const r = s.r, w = 12 + r() * 5, d = 7, n = 3 + (r() < 0.4 ? 1 : 0), H = n * 2.8, c = pick(r, SIDING), c2 = pick(r, SIDING);
  s.box(L.plaster, c, w, H, d, 0, 0, 0); s.box(L.plaster, shade(c, 0.85), w + 0.2, 0.5, d + 0.2, 0, H - 0.1, 0); s.box(L.metal, SIDING[4], 2.4, 1.6, 2, w * 0.25, H + 0.3, -1);
  if (!s.far) { const k = Math.round(w / 3.4); for (let f = 0; f < n; f++) { const y = f * 2.8; s.box(L.plaster, shade(c, 0.9), w, 0.16, 1.2, 0, y, d / 2 + 0.6, 0, true); if (f) s.box(L.clap, c2, w, 1, 0.1, 0, y + 0.12, d / 2 + 1.15); for (let i = 0; i < k; i++) { const x = (i + 0.5 - k / 2) * (w / k); s.panel(L.glass, WHITE, 0, d / 2, x, y + 0.2, 2, 2.05, 2, 1); s.panel(L.glass, WHITE, 2, d / 2, x - 0.5, y + 1.1, 0.8, 0.9); s.panel(L.metal, METAL[3], 2, d / 2, x + 0.6, y + 0.1, 0.9, 2.05); if (i) s.box(L.plaster, shade(c, 0.95), 0.1, 2.6, 1.15, (i - k / 2) * (w / k), y + 0.12, d / 2 + 0.6); } } for (let f = 0; f + 1 < n; f++) { const e = f % 2 ? -1 : 1; s.beam(L.metal, SIDING[4], [w / 2 + 0.6, f * 2.8, e * 2.4], [w / 2 + 0.6, (f + 1) * 2.8, -e * 2.4], 1, 0.16); s.box(L.metal, SIDING[4], 1.1, 0.12, 1.2, w / 2 + 0.6, (f + 1) * 2.8 - 0.06, -e * 2.9, 0, true); } }
  return { w: w + 1.4, d: d + 1.4, h: H + 1.6 };
};
/** vegetable tunnel of film over steel hoops */
const greenhouse: Design = (s) => {
  const r = s.r, w = 12 + r() * 8, R = 2.5, n = s.far ? 3 : 7, P = (i: number, x: number): V3 => { const a = (i / n) * Math.PI; return [x, 0.5 + Math.sin(a) * 2.1, Math.cos(a) * R]; }, c = hex(0xe9f0ee);
  for (let i = 0; i < n; i++) { const a = ((i + 0.5) / n) * Math.PI; this_(s, c, a, P, i, w); } for (const e of [-1, 1]) { const f = Array.from({ length: n + 1 }, (_, i) => P(i, e * w / 2)); for (let i = 1; i < n; i++) s.face(L.plaster, c, [e, 0, 0], [f[0], f[i], f[i + 1]]); s.box(L.plaster, c, 0.02, 0.5, R * 2, e * w / 2, 0, 0); } for (const z of [-1, 1]) s.box(L.plaster, c, w, 0.5, 0.02, 0, 0, z * R); s.panel(L.metal, METAL[3], 1, w / 2, 0, 0, 1.4, 2);
  return { w, d: R * 2 + 0.2, h: 2.6 };
};
const this_ = (s: Shape, c: C, a: number, P: (i: number, x: number) => V3, i: number, w: number): void => { const m = s.far ? 1 : 8; for (let k = 0; k < m; k++) { const x0 = (k / m - 0.5) * w, x1 = ((k + 1) / m - 0.5) * w; s.face(L.plaster, k % 2 ? c : shade(c, 0.93), [0, Math.sin(a), Math.cos(a)], [P(i, x0), P(i, x1), P(i + 1, x1), P(i + 1, x0)]); } };
/** corner shop: awning, wide windows, a lit sign */
const shop: Design = (s) => {
  const r = s.r, w = 8 + r() * 3, d = 7, c = pick(r, SIDING), st = pick(r, [0x2f7d4f, 0xc23b2c, 0x2b5f9e, 0xd98a2b].map(hex));
  s.box(L.plaster, c, w, 3.6, d, 0, 0, 0); s.box(L.plaster, st, w + 0.2, 0.9, 0.3, 0, 3, d / 2 + 0.1, 0, true); s.box(L.plaster, shade(c, 0.8), w + 0.1, 0.3, d + 0.1, 0, 3.6, 0);
  if (!s.far) { s.panel(L.glass, WHITE, 0, d / 2, 0, 0.15, w * 0.86, 2.7, 5, 1); s.panel(L.plaster, WHITE, 0, d / 2 + 0.26, 0, 3.2, w * 0.5, 0.5); s.box(L.metal, SIDING[4], 1.3, 0.8, 1, w * 0.25, 3.9, -1); s.face(L.clap, st, [0, 1, 0.5], [[-w / 2, 2.5, d / 2 + 1.5], [w / 2, 2.5, d / 2 + 1.5], [w / 2, 2.98, d / 2 + 0.2], [-w / 2, 2.98, d / 2 + 0.2]]); s.face(L.clap, shade(st, 0.6), [0, -1, 0], [[-w / 2, 2.46, d / 2 + 1.5], [w / 2, 2.46, d / 2 + 1.5], [w / 2, 2.94, d / 2 + 0.2], [-w / 2, 2.94, d / 2 + 0.2]]); s.box(L.metal, [0.75, 0.08, 0.06], 1, 1.85, 0.75, w / 2 - 0.7, 0, d / 2 + 0.6); s.panel(L.glass, WHITE, 0, d / 2 + 0.98, w / 2 - 0.7, 0.75, 0.8, 0.95); }
  return { w: w + 0.2, d: d + 0.6, h: 4 };
};
/** what 2126 finds: mossy walls without a roof, or a roof lying on its fallen posts */
const ruin: Design = (s) => {
  const r = s.r, w = 6.4 + r() * 4, d = 5.2 + r() * 1.6, moss = [0xb9b49c, 0x9da183, 0xc7bea6, 0x8b9274].map(hex), dk = shade(pick(r, DARK), 1.6), kind = r(), wall = kind < 0.55 ? L.plaster : kind < 0.75 ? L.brick : L.wood, tall = kind < 0.75 ? 2.7 : 1.5, col = pick(r, moss), T = 0.16;
  // walls broken off along a jagged line, a stone foot under them
  for (let e = 0; e < 4; e++) {
    const a = e * Math.PI / 2, cs = Math.cos(a), sn = Math.sin(a), len = e % 2 ? d : w, at = (e % 2 ? w : d) / 2, k = s.far ? 2 : 6, q = (u: number, y: number, o: number): V3 => [u * cs + (at + o) * sn, y, -u * sn + (at + o) * cs], door = e === 0 ? 2 : -1; let h = tall * (0.5 + 0.5 * r());
    for (let i = 0; i < k; i++) {
      const u0 = (i / k - 0.5) * len, u1 = ((i + 1) / k - 0.5) * len, h1 = Math.max(0.35, Math.min(tall, h + (r() - 0.55) * 1.7)); if (i === door) { h = h1; continue; }
      s.face(wall, col, [sn, 0, cs], [q(u0, 0.3, T), q(u1, 0.3, T), q(u1, h1, T), q(u0, h, T)]); s.face(wall, shade(col, 0.8), [-sn, 0, -cs], [q(u0, 0, -T), q(u1, 0, -T), q(u1, h1, -T), q(u0, h, -T)]); s.face(L.leaf, LEAF[i % 4], [0, 1, 0], [q(u0, h, T), q(u1, h1, T), q(u1, h1, -T), q(u0, h, -T)]);
      if (!s.far) { s.face(L.stone, STONE[1], [sn, 0, cs], [q(u0, 0, T + 0.07), q(u1, 0, T + 0.07), q(u1, 0.36, T + 0.07), q(u0, 0.36, T + 0.07)]); s.face(L.stone, STONE[1], [0, 1, 0], [q(u0, 0.36, T + 0.07), q(u1, 0.36, T + 0.07), q(u1, 0.36, T), q(u0, 0.36, T)]); if (r() < 0.5) { const p = q((u0 + u1) / 2, (h + h1) / 2 - 0.3, r() * 0.2); s.blob(L.leaf, pick(r, LEAF), p[0], p[1], p[2], 0.4 + r() * 0.5, 0.35 + r() * 0.35); } }
      h = h1;
    }
  }
  if (!s.far) { for (const x of [-1, 0, 1]) for (const z of [-1, 1]) if (r() < 0.75) s.beam(L.wood, dk, [x * w * 0.4, 0, z * d * 0.36], [x * w * 0.4 + (r() - 0.5) * 0.9, 2 + r() * 1.5, z * d * 0.36 + (r() - 0.5) * 0.9], 0.18); for (let i = 0; i < 5; i++) { const x = (r() - 0.5) * w * 0.8, z = (r() - 0.5) * d * 0.8; s.beam(L.wood, dk, [x, 0.15, z], [x + (r() - 0.5) * 4, 0.5 + r() * 1.6, z + (r() - 0.5) * 3], 0.2); } for (let i = 0; i < 6; i++) { const a = r() * 6.28; s.blob(L.leaf, pick(r, LEAF), Math.cos(a) * w * 0.52, 0, Math.sin(a) * d * 0.54, 0.5 + r() * 0.8, 0.4 + r() * 0.8); } }
  // what is left of the roof leans on one side
  if (r() < 0.65) { const rf = r() < 0.5 ? L.tile : L.thatch, c = shade(pick(r, moss), 0.85), y = 1.8 + r() * 1.1, e = r() < 0.5 ? -1 : 1, x0 = -w * 0.48, x1 = w * (0.1 + r() * 0.3); s.face(rf, c, [0, 1, e * 0.6], [[x0, 0.25, e * d * 0.42], [x1, 0.1, e * d * 0.46], [x1 - 0.6, y, -e * d * 0.2], [x0 - 0.2, y + 0.5, -e * d * 0.24]]); s.face(L.wood, dk, [0, -1, -e * 0.6], [[x0, 0.13, e * d * 0.42], [x1, 0, e * d * 0.46], [x1 - 0.6, y - 0.14, -e * d * 0.2], [x0 - 0.2, y + 0.36, -e * d * 0.24]]); }
  return { w: w + 0.6, d: d + 0.6, h: 2.6 };
};

export const DESIGNS = { minka: minka(L.thatch), tinMinka: minka(L.metal), gassho, kura, machiya, chaya, shopfront, woodhut, takakura, western, brickhall, school, house, cube, flats, greenhouse, shop, ruin };
export type DesignName = keyof typeof DESIGNS;

// ---------- things that stand about ----------
export const PROPS = {
  haystack: (s: Shape) => { const r = s.r, c = pick(r, THATCH), k = 0.9 + r() * 0.5; s.lathe(L.thatch, c, 0, 0, 0, 9, [[0.95 * k, 0], [1.15 * k, 1.1 * k], [0.5 * k, 2 * k], [0, 2.6 * k]]); s.beam(L.wood, DARK[0], [0, 2 * k, 0], [0.05, 3.1 * k, 0], 0.09); },
  well: (s: Shape) => { const c = pick(s.r, STONE), dk = pick(s.r, DARK); s.lathe(L.stone, c, 0, 0, 0, 10, [[0.8, 0], [0.75, 0.8], [0.55, 0.8], [0.55, 0.2]]); for (const x of [-0.95, 0.95]) s.box(L.wood, dk, 0.14, 2.2, 0.14, x, 0, 0); s.gable(L.wood, pick(s.r, WOOD), 2.2, 1.5, 2.2, 0.5, 0.15, 0.2, 0.08); s.beam(L.wood, dk, [-0.95, 1.7, 0], [0.95, 1.7, 0], 0.13); s.lathe(L.wood, WOOD[2], 0.5, 0.82, 0.55, 8, [[0.17, 0], [0.21, 0.32]]); },
  jizo: (s: Shape) => { const n = 3 + Math.floor(s.r() * 4); for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * 0.62, k = 0.85 + s.r() * 0.35, c = shade(pick(s.r, STONE), 0.8); s.box(L.plaster, shade(c, 0.85), 0.5, 0.2, 0.45, x, 0, 0); s.lathe(L.plaster, c, x, 0.2, 0, 8, [[0.2 * k, 0], [0.19 * k, 0.45 * k], [0.1 * k, 0.58 * k]]); s.blob(L.plaster, c, x, (0.2 + 0.62 * k), 0, 0.135 * k, 0.17 * k); s.lathe(L.plaster, [0.62, 0.07, 0.06], x, 0.2 + 0.34 * k, 0.015, 8, [[0.215 * k, 0], [0.13 * k, 0.2 * k]]); } s.gable(L.wood, WOOD[1], n * 0.62, 0.9, 1.5, 0.35, 0.2, 0.2, 0.07); for (const x of [-1, 1]) s.box(L.wood, DARK[0], 0.1, 1.5, 0.1, x * n * 0.31, 0, -0.35); },
  hokora: (s: Shape) => { const red: C = [0.66, 0.1, 0.05], k = 0.9 + s.r() * 0.3; s.box(L.stone, pick(s.r, STONE), 2, 0.5, 1.8, 0, 0, 0); s.box(L.wood, red, 1.1, 1, 0.9, 0, 0.5, 0); s.gable(L.tile, pick(s.r, TILE), 1.1, 0.9, 1.5, 0.6 * k, 0.4, 0.3, 0.1, 0.06); s.gableEnds(L.wood, red, 1.1, 0.9, 1.5, 0.55 * k); s.panel(L.lattice, WHITE, 0, 0.45, 0, 0.6, 0.7, 0.8); for (const z of [1.9, 2.9]) { const h = 2.1; for (const x of [-0.8, 0.8]) s.lathe(L.wood, red, x, 0, z, 7, [[0.1, 0], [0.085, h]]); s.beam(L.wood, red, [-1.15, h + 0.06, z], [1.15, h + 0.06, z], 0.14, 0.17); s.beam(L.wood, [0.08, 0.07, 0.07], [-1.25, h + 0.2, z], [1.25, h + 0.2, z], 0.18, 0.09); s.beam(L.wood, red, [-0.95, h - 0.35, z], [0.95, h - 0.35, z], 0.08, 0.12); } },
  rack: (s: Shape) => { const c = pick(s.r, THATCH), n = 6; for (let i = 0; i <= n; i++) for (const z of [-0.35, 0.35]) s.beam(L.wood, DARK[1], [(i - n / 2) * 1.1, 0, z], [(i - n / 2) * 1.1, 1.75, -z * 0.2], 0.07); for (const y of [0.75, 1.45]) { for (let i = 0; i < n * 3; i++) { const x = (i / 3 - n / 2 + 0.16) * 1.1; s.lathe(L.thatch, shade(c, 0.85 + s.r() * 0.3), x, y - 0.62, 0, 4, [[0.2, 0], [0.12, 0.62]], 0.8, 1.3); } } },
  woodpile: (s: Shape) => { for (let j = 0; j < 5; j++) for (let i = 0; i < 9 - (j >> 1); i++) s.beam(L.wood, shade(pick(s.r, WOOD), 1.1), [(i - 4 + (j % 2) * 0.5) * 0.3, 0.14 + j * 0.25, -0.4], [(i - 4 + (j % 2) * 0.5) * 0.3, 0.14 + j * 0.25, 0.4], 0.23 + s.r() * 0.04); s.box(L.thatch, pick(s.r, THATCH), 3, 0.1, 1.2, 0, 1.4, 0, 0, true); },
  cart: (s: Shape) => { const c = pick(s.r, WOOD), dk = DARK[0]; s.box(L.wood, c, 1.2, 0.1, 2, 0, 0.75, 0, 0, true); for (const x of [-0.6, 0.6]) { s.box(L.wood, c, 0.07, 0.35, 2, x, 0.85, 0); s.beam(L.wood, dk, [x * 0.8, 0.8, 1], [x * 0.7, 0.35, 2.6], 0.08); for (let i = 0; i < 12; i++) { const a = (i / 12) * 6.283, b = ((i + 1) / 12) * 6.283, X = x * 1.25; s.beam(L.wood, dk, [X, 0.6 + Math.sin(a) * 0.6, Math.cos(a) * 0.6], [X, 0.6 + Math.sin(b) * 0.6, Math.cos(b) * 0.6], 0.07, 0.1); if (i % 3 === 0) s.beam(L.wood, dk, [X, 0.6, 0], [X, 0.6 + Math.sin(a) * 0.6, Math.cos(a) * 0.6], 0.05); } } s.blob(L.thatch, pick(s.r, THATCH), 0, 0.9, -0.1, 0.6, 0.7, 0.95); },
  scarecrow: (s: Shape) => { const c = pick(s.r, CLOTH); s.beam(L.wood, DARK[1], [0, 0, 0], [0, 1.9, 0], 0.07); s.beam(L.wood, DARK[1], [-0.8, 1.4, 0], [0.8, 1.4, 0], 0.06); s.lathe(L.plaster, c, 0, 0.7, 0, 7, [[0.36, 0], [0.22, 0.75]]); for (const x of [-0.5, 0.5]) s.box(L.plaster, c, 0.5, 0.32, 0.14, x, 1.14, 0, 0, true); s.blob(L.plaster, PLASTER[1], 0, 1.68, 0, 0.16, 0.19); s.lathe(L.thatch, THATCH[0], 0, 1.8, 0, 9, [[0.42, 0], [0, 0.26]]); },
  tower: (s: Shape) => { const c = pick(s.r, WOOD), H = 7.5; for (const x of [-1, 1]) for (const z of [-1, 1]) s.beam(L.wood, c, [x * 1.15, 0, z * 1.15], [x * 0.7, H, z * 0.7], 0.2); for (let k = 1; k < 5; k++) { const y = k * H / 5, q = 1.15 - 0.45 * (k / 5); for (const e of [-1, 1]) { s.beam(L.wood, c, [-q, y, e * q], [q, y, e * q], 0.1); s.beam(L.wood, c, [e * q, y, -q], [e * q, y, q], 0.1); } } s.box(L.wood, c, 1.9, 0.12, 1.9, 0, H - 0.1, 0, 0, true); for (const e of [-1, 1]) { s.box(L.lattice, WHITE, 1.9, 0.7, 0.06, 0, H, e * 0.92); s.box(L.lattice, WHITE, 0.06, 0.7, 1.9, e * 0.92, H, 0); for (const z of [-1, 1]) s.box(L.wood, c, 0.1, 2, 0.1, e * 0.85, H, z * 0.85); } s.hip(L.tile, pick(s.r, TILE), 1.8, 1.8, H + 2, 1.1, 0.4, 0.04, 0.1, -0.05); s.lathe(L.metal, [0.35, 0.42, 0.36], 0, H + 1.1, 0, 8, [[0.24, 0], [0.22, 0.42], [0, 0.55]]); },
  truck: (s: Shape) => { const c = pick(s.r, [0xf4f4f0, 0xf4f4f0, 0x8fa7b5, 0x3f6f52].map(hex)); s.box(L.plaster, c, 1.45, 1.25, 1.15, 0, 0.45, 1.05, 0, true); s.panel(L.glass, WHITE, 0, 1.63, 0, 1, 1.25, 0.6); for (const e of [1, 3]) s.panel(L.glass, WHITE, e, 0.73, e === 1 ? -1.05 : 1.05, 1, 0.8, 0.55); s.box(L.plaster, shade(c, 0.9), 1.45, 0.1, 2, 0, 0.6, -0.55, 0, true); for (const x of [-0.7, 0.7]) s.box(L.plaster, c, 0.05, 0.32, 2, x, 0.7, -0.55); s.box(L.plaster, c, 1.45, 0.32, 0.05, 0, 0.7, -1.55); for (const x of [-0.65, 0.65]) for (const z of [0.95, -1]) for (let i = 0; i < 8; i++) { const a = (i / 8) * 6.283, b = ((i + 1) / 8) * 6.283; s.face(L.plaster, [0.05, 0.05, 0.05], [0, Math.sin(a), Math.cos(a)], [[x - 0.09, 0.28 + Math.sin(a) * 0.28, z + Math.cos(a) * 0.28], [x + 0.09, 0.28 + Math.sin(a) * 0.28, z + Math.cos(a) * 0.28], [x + 0.09, 0.28 + Math.sin(b) * 0.28, z + Math.cos(b) * 0.28], [x - 0.09, 0.28 + Math.sin(b) * 0.28, z + Math.cos(b) * 0.28]]); s.face(L.plaster, [0.3, 0.3, 0.3], [Math.sign(x), 0, 0], [[x + Math.sign(x) * 0.09, 0.28, z], [x + Math.sign(x) * 0.09, 0.28 + Math.sin(a) * 0.28, z + Math.cos(a) * 0.28], [x + Math.sign(x) * 0.09, 0.28 + Math.sin(b) * 0.28, z + Math.cos(b) * 0.28]]); } },
  laundry: (s: Shape) => { for (const x of [-1.6, 1.6]) s.beam(L.wood, DARK[1], [x, 0, 0], [x, 2, 0], 0.07); s.beam(L.wood, THATCH[0], [-1.9, 1.95, 0], [1.9, 1.95, 0], 0.05); for (let i = 0; i < 4; i++) { const c = i % 2 ? pick(s.r, CLOTH) : pick(s.r, SIDING); s.box(L.plaster, c, 0.6, 0.7 + s.r() * 0.5, 0.03, (i - 1.5) * 0.8, 0.95 - s.r() * 0.15, 0, (s.r() - 0.5) * 0.3); } },
  pole: (s: Shape) => { s.lathe(L.plaster, [0.62, 0.61, 0.58], 0, 0, 0, 7, [[0.17, 0], [0.11, 8.6]]); for (const y of [8, 7.3]) s.beam(L.metal, METAL[3], [-0.9, y, 0], [0.9, y, 0], 0.09); s.lathe(L.metal, METAL[3], 0.36, 6, 0, 8, [[0.26, 0], [0.26, 0.8], [0, 0.9]]); },
  bush: (s: Shape) => { const r = s.r, k = 0.7 + r() * 0.8, c = r() < 0.14 ? pick(r, [0xc0567a, 0xd98aa6, 0xb5483a, 0xe0dccb].map(hex)) : pick(r, LEAF); s.blob(L.leaf, c, 0, 0.1, 0, k, k * (0.75 + r() * 0.3), k * (0.8 + r() * 0.4)); if (r() < 0.5) s.blob(L.leaf, shade(c, 0.9), k * 0.9, 0.05, k * 0.3, k * 0.7, k * 0.55); },
  /** street lantern of Edo and Meiji: a post with a paper box on top (the paper glows at night like the house windows) and a small tile cap */
  lanternPost: (s: Shape) => { const dk = DARK[0]; s.beam(L.wood, dk, [0, 0, 0], [0, 2.3, 0], 0.07); s.box(L.wood, dk, 0.5, 0.05, 0.5, 0, 2.3, 0); s.box(L.shoji, [1, 0.92, 0.75], 0.38, 0.52, 0.38, 0, 2.35, 0); s.box(L.tile, pick(s.r, TILE), 0.58, 0.07, 0.58, 0, 2.87, 0); s.box(L.wood, dk, 0.44, 0.04, 0.44, 0, 2.31, 0); },
  stones: (s: Shape) => { for (let i = 0; i < 3; i++) { const k = 0.35 + s.r() * 0.6; s.blob(L.plaster, shade(pick(s.r, STONE), 0.72), (s.r() - 0.5) * 2, 0, (s.r() - 0.5) * 1.6, k, k * 0.75, k * 0.85); } },
} satisfies Record<string, (s: Shape) => void>;
export type PropName = keyof typeof PROPS;

export const TONES = { THATCH, TILE, WOOD, DARK, PLASTER, STONE, LEAF, CLOTH };
export { hex, pick, shade };
