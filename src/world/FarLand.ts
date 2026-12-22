import * as THREE from 'three';
import { mulberry32, smooth, vnoise } from '../core/noise';
import { ERA_BITS, patchEraOnly } from '../materials/Weathering';
import { eraBits } from '../packs/registry';
import { DESIGNS, hex, pick, plainColour, Shape, type DesignName, type Rand } from './Huts';
/** smooth balls for the far trees (built once; vertex-lit like every other far shape) */
const BALL = new THREE.SphereGeometry(1, 8, 4), BALL_SMALL = new THREE.SphereGeometry(1, 6, 3);

/**
 * Everything beyond the walkable hills: the valley in the south (farmland with a river in Edo, a brick and timber town in Meiji, the city
 * today), villages, fields and woods on the land in the west, north and east, and the mountains all around. It is real geometry in plain
 * colours, lit once when it is built, so it looks different in every direction and shifts correctly as you walk. The ruined city of 2126 is
 * RuinedCity.ts; the trains, smoke and lights are ValleyLife.ts.
 */
type C3 = [number, number, number];
/** floor level of the valley */
export const VALLEY_Y = -13.8;
/** colour of the unlit far land: white by day, deep blue after dark (set by ValleyLife.ts) */
export const SKYLINE_TINT = new THREE.Color(1, 1, 1);
/** places in the valley that come alive (ValleyLife.ts): flat [x, y, z, width, height] per window front, [x, y, z] per chimney mouth or hearth */
export interface ValleySites { fronts: Record<'city' | 'rural' | 'rail', number[]>; hearths: number[]; /** hearths of the villages on the hills: always smoking */ near?: number[]; chimneys: number[]; beacon: THREE.Vector3 }

const VAL_CITY = eraBits((p) => p.props.valley === 'city'), VAL_OLD = eraBits((p) => p.props.valley !== 'ruins'), VAL_RAIL = eraBits((p) => p.props.valley === 'rail');
const SUN = new THREE.Vector3(-0.45, 0.62, -0.5).normalize(), SOUTH_EDGE = 330;
/** metres from the middle of the mountain ring (-80, -300) where its first slope begins to rise: nothing is built further out than this, or it would stand inside the hillside */
const FOOT = 2030;

/** collects coloured faces; the fourth colour channel marks walls that carry rows of windows */
export class Far {
  readonly pos: number[] = []; readonly col: number[] = []; readonly idx: number[] = [];
  private shape(s: Shape, x: number, y: number, z: number, yaw: number, k: number): void {
    const c = Math.cos(yaw), sn = Math.sin(yaw), n0 = this.pos.length / 3, N = s.nrm;
    for (let i = 0; i < s.pos.length; i += 3) {
      const a = s.pos[i] * k, b = s.pos[i + 2] * k, nx = N[i] * c + N[i + 2] * sn, nz = -N[i] * sn + N[i + 2] * c, l = this.light(nx, N[i + 1], nz), m = plainColour(s, i);
      this.pos.push(x + a * c + b * sn, y + s.pos[i + 1] * k, z - a * sn + b * c); this.col.push(m[0] * l, m[1] * l, m[2] * l, 0);
    }
    for (const v of s.idx) this.idx.push(n0 + v);
  }
  private light(nx: number, ny: number, nz: number): number { return 0.6 + 0.46 * Math.max(0, nx * SUN.x + ny * SUN.y + nz * SUN.z) + 0.06 * ny; }
  building(name: DesignName, r: Rand, x: number, y: number, z: number, yaw: number, k = 1): { w: number; d: number; h: number } { const s = new Shape(r, true), f = DESIGNS[name](s); this.shape(s, x, y - 0.6, z, yaw, k); return f; }
  box(c: C3, w: number, h: number, d: number, x: number, y: number, z: number, yaw = 0, windows = 0): void {
    const cs = Math.cos(yaw), sn = Math.sin(yaw), P: number[][] = []; for (const j of [0, h]) for (const [a, b] of [[-w / 2, d / 2], [w / 2, d / 2], [w / 2, -d / 2], [-w / 2, -d / 2]]) P.push([x + a * cs + b * sn, y + j, z - a * sn + b * cs]);
    const face = (q: number[], nx: number, ny: number, nz: number, win: number): void => { const n0 = this.pos.length / 3, l = this.light(nx * cs + nz * sn, ny, -nx * sn + nz * cs); for (const i of q) { this.pos.push(...P[i]); this.col.push(c[0] * l, c[1] * l, c[2] * l, win); } this.idx.push(n0, n0 + 1, n0 + 2, n0, n0 + 2, n0 + 3); };
    face([0, 1, 5, 4], 0, 0, 1, windows); face([1, 2, 6, 5], 1, 0, 0, windows); face([2, 3, 7, 6], 0, 0, -1, windows); face([3, 0, 4, 7], -1, 0, 0, windows); face([4, 5, 6, 7], 0, 1, 0, 0);
  }
  /** cone, pyramid, shaft: radius r0 at the foot, r1 at the top */
  shaft(c: C3, r0: number, r1: number, h: number, n: number, x: number, y: number, z: number, turn = 0): void {
    const n0 = this.pos.length / 3; for (let i = 0; i < n; i++) { const a0 = turn + (i / n) * 6.2832, a1 = turn + ((i + 1) / n) * 6.2832, m = (a0 + a1) / 2, s = (r0 - r1) / Math.hypot(h, r0 - r1), l = this.light(Math.cos(m) * (1 - s), s, Math.sin(m) * (1 - s)); for (const [a, r, yy] of [[a0, r0, 0], [a1, r0, 0], [a1, r1, h], [a0, r1, h]]) { this.pos.push(x + Math.cos(a) * r, y + yy, z + Math.sin(a) * r); this.col.push(c[0] * l, c[1] * l, c[2] * l, 0); } const q = n0 + i * 4; this.idx.push(q, q + 2, q + 1, q, q + 3, q + 2); }
  }
  form(g: THREE.BufferGeometry, c: C3, x: number, y: number, z: number, sx: number, sy: number, sz: number): void {
    const p = g.attributes.position, n = g.attributes.normal, n0 = this.pos.length / 3; for (let i = 0; i < p.count; i++) { const l = this.light(n.getX(i), n.getY(i), n.getZ(i)); this.pos.push(x + p.getX(i) * sx, y + p.getY(i) * sy, z + p.getZ(i) * sz); this.col.push(c[0] * l, c[1] * l, c[2] * l, 0); }
    for (const v of g.index!.array) this.idx.push(n0 + v);
  }
  /** one ground-hugging patch between four corners */
  patch(c: C3, p: number[][]): void { const n0 = this.pos.length / 3; for (const q of p) { this.pos.push(q[0], q[1], q[2]); this.col.push(c[0], c[1], c[2], 0); } for (let i = 1; i + 1 < p.length; i++) this.idx.push(n0, n0 + i, n0 + i + 1); }
  conifer(r: Rand, x: number, y: number, z: number): void { const h = 11 + r() * 12, q = h * (0.2 + r() * 0.08), v = 0.75 + r() * 0.5, c: C3 = [0.075 * v, 0.13 * v, 0.075 * v]; this.shaft(c, q, q * 0.35, h * 0.55, 5, x, y + h * 0.06, z, r() * 6); this.shaft([c[0] * 1.15, c[1] * 1.15, c[2] * 1.1], q * 0.72, 0, h * 0.62, 5, x, y + h * 0.4, z, r() * 6); }
  /** a round crown (two overlapping smooth balls, lighter on top) on a short trunk; the balls are shared, so only their positions are new */
  broadleaf(r: Rand, x: number, y: number, z: number, autumn: number): void {
    const k = 4 + r() * 4, c = hex(r() < autumn ? pick(r, [0xb9562e, 0xd19a35, 0xa8662e, 0xc77a34]) : pick(r, [0x5d7f3e, 0x4c6f3a, 0x7a8f46, 0x3f6238])), a = r() * 6.283, v = 0.9 + r() * 0.2;
    this.shaft([0.2, 0.14, 0.1], k * 0.1, k * 0.07, k * 0.9, 4, x, y, z, r() * 6);
    this.form(BALL, [c[0] * v, c[1] * v, c[2] * v], x, y + k * 0.95, z, k * 0.95, k * 0.78, k * 0.95);
    this.form(BALL_SMALL, [c[0] * 1.14, c[1] * 1.14, c[2] * 1.08], x + Math.cos(a) * k * 0.32, y + k * 1.5, z + Math.sin(a) * k * 0.32, k * 0.62, k * 0.5, k * 0.62);
  }
  mesh(mask: number, name: string): THREE.Mesh {
    const g = new THREE.BufferGeometry(), n = this.pos.length / 3; g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3)); g.setAttribute('color', new THREE.BufferAttribute(Uint8Array.from(this.col, (v) => Math.min(255, v * 255)), 4, true));
    g.setIndex(n > 65535 ? new THREE.BufferAttribute(new Uint32Array(this.idx), 1) : new THREE.BufferAttribute(new Uint16Array(this.idx), 1)); g.computeBoundingSphere();
    const o = new THREE.Mesh(g, farMaterial(mask)); o.name = name; o.matrixAutoUpdate = false; o.userData.ownDetail = true; return o;
  }
}

const mats = new Map<number, THREE.MeshBasicMaterial>();
/** unlit and hazed like the rest of the world; windows are rows of darker panes that melt into an even tone where they are smaller than a pixel */
function farMaterial(mask: number): THREE.MeshBasicMaterial {
  const known = mats.get(mask); if (known) return known;
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 }); m.color = SKYLINE_TINT; m.customProgramCacheKey = () => 'far-land';
  m.onBeforeCompile = (sh) => {
    // the city keeps some of its own colour in the haze: pale towers stay readable instead of melting into one tone
    sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', `vec3 farLit = gl_FragColor.rgb;
#include <fog_fragment>
gl_FragColor.rgb = mix(gl_FragColor.rgb, farLit, 0.3);`).replace('#include <color_fragment>', `
float winK = vColor.a; diffuseColor.rgb *= vColor.rgb;
if (winK > 0.01) {
  vec3 wn = cross(dFdx(vEWP), dFdy(vEWP)); vec2 t = normalize(vec2(-wn.z, wn.x) + 1e-6); vec2 q = vec2(dot(vEWP.xz, t) / 3.1, (vEWP.y + 14.0) / 3.4), f = fract(q), w = vec2(length(vec2(dFdx(vEWP.x), dFdx(vEWP.z))) + length(vec2(dFdy(vEWP.x), dFdy(vEWP.z))), fwidth(vEWP.y)) / vec2(3.1, 3.4);
  float pane = step(0.2, f.x) * step(f.x, 0.8) * step(0.28, f.y) * step(f.y, 0.78), clear = clamp(1.6 - 2.6 * max(w.x, w.y), 0.0, 1.0);
  diffuseColor.rgb *= 1.0 - winK * mix(0.22, 0.62 * pane, clear);
}`);
  };
  patchEraOnly(m, mask); mats.set(mask, m); return m;
}

/** a ready-made form with its colour, baked in place (ValleyLife.ts) */
export function valleyPart(to: Far, g: THREE.BufferGeometry, x: number, y: number, z: number, col: number, sx = 1, sy = 1, sz = 1): void { to.form(g, hex(col), x, y, z, sx, sy, sz); g.dispose(); }

/** `land(x, z)`: height of the hills (used north of the valley) */
export function buildFarLand(land: (x: number, z: number) => number, add: (o: THREE.Object3D, mask: number) => void): ValleySites {
  const sites: ValleySites = { fronts: { city: [], rural: [], rail: [] }, hearths: [], chimneys: [], beacon: new THREE.Vector3(240, VALLEY_Y + 9 + 136, 720) }, Y = VALLEY_Y;
  const ground = (x: number, z: number): number => (z > SOUTH_EDGE ? Y : land(x, z));
  add(valleyFloor(), VAL_OLD);
  for (const o of mountains()) add(o, VAL_OLD);

  // ---------- villages, fields and woods around the hills (west, north, east), then the same in the open parts of the valley ----------
  const SECT = 10, shared = Array.from({ length: SECT + 1 }, () => new Far()), old: Far[][] = [0, 1, 2].map(() => Array.from({ length: SECT + 1 }, () => new Far())), sector = (x: number, z: number): number => Math.floor(((Math.atan2(z + 300, x + 100) / 6.2832) + 1) * SECT) % SECT;
  const names: DesignName[][] = [['house', 'cube', 'house', 'tinMinka', 'kura', 'flats', 'shop'], ['minka', 'gassho', 'machiya', 'kura', 'minka', 'woodhut', 'takakura'], ['minka', 'western', 'machiya', 'tinMinka', 'kura', 'brickhall', 'school']], CROPS: C3[] = [[0.2, 0.3, 0.09], [0.45, 0.36, 0.12], [0.27, 0.3, 0.1], [0.33, 0.25, 0.14], [0.22, 0.28, 0.24], [0.5, 0.42, 0.17]];
  const r = mulberry32(4242), river = (x: number): number => 742 + 95 * Math.sin(x * 0.0031 + 0.6) + 46 * Math.sin(x * 0.0083);
  const tooClose = (x: number, z: number, m: number): boolean => x > -572 - m && x < 382 + m && z > -992 - m && z < SOUTH_EDGE + 24 + m;
  const fields = (f: Far, x: number, z: number, yaw: number, cols: number, rows: number, keep: (x: number, z: number) => boolean): void => {
    const c = Math.cos(yaw), s = Math.sin(yaw), W = 26 + r() * 26, D = 16 + r() * 18, at = (a: number, b: number): number[] => { const px = x + a * c + b * s, pz = z - a * s + b * c; return [px, ground(px, pz) + 0.7, pz]; };
    for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) { const a = (i - cols / 2) * W, b = (j - rows / 2) * D, m = at(a + W / 2, b + D / 2); if (r() < 0.14 || !keep(m[0], m[2])) continue; const v = 0.85 + r() * 0.3, q = pick(r, CROPS); f.patch([q[0] * v, q[1] * v, q[2] * v], [at(a + 1.2, b + 1.2), at(a + W - 1.2, b + 1.2), at(a + W - 1.2, b + D - 1.2), at(a + 1.2, b + D - 1.2)]); }
  };
  for (let gx = -1640; gx < 1560; gx += 128) for (let gz = -2080; gz < 1960; gz += 128) {
    const x = gx + r() * 100, z = gz + r() * 100, kind = r(), k = Math.hypot(x + 80, z + 300) > FOOT ? SECT : sector(x, z), south = z > SOUTH_EDGE, dry = (a: number, b: number): boolean => !tooClose(a, b, 6) && (!south || Math.abs(b - river(a)) > 34);
    if (!dry(x, z) || Math.hypot(x + 100, z + 100) > 2150) continue;
    const wild = smooth(0.42, 0.62, vnoise(x * 0.0021 + 7, z * 0.0021)) * (south ? 0.4 : 1);                                // where the woods are
    if (kind < 0.34 + 0.4 * wild) { const n = 9 + Math.floor(r() * 12 + wild * 10), ever = r() < 0.55, aut = 0.25 + r() * 0.6, rad = 26 + r() * 40; for (let i = 0; i < n; i++) { const a = r() * 6.283, q = rad * Math.sqrt(r()), px = x + Math.cos(a) * q * 1.4, pz = z + Math.sin(a) * q; if (!dry(px, pz)) continue; const y = ground(px, pz) - 0.8; if (ever ? r() < 0.85 : r() < 0.12) shared[k].conifer(r, px, y, pz); else shared[k].broadleaf(r, px, y, pz, aut); } continue; }
    const yaw = r() * 3.14; fields(shared[k], x, z, yaw, 2 + Math.floor(r() * 3), 2 + Math.floor(r() * 3), dry); if (kind > 0.8 - 0.1 * wild) continue;
    const n = 4 + Math.floor(r() * 7), a0 = yaw + 1.57, ox = Math.cos(a0) * 46, oz = Math.sin(a0) * 46;
    for (let i = 0; i < n; i++) { const px = x + ox + (i - n / 2) * Math.cos(yaw) * 17 + (r() - 0.5) * 16, pz = z + oz - (i - n / 2) * Math.sin(yaw) * 17 + (r() - 0.5) * 26, turn = yaw + (Math.floor(r() * 4) * Math.PI) / 2 + (r() - 0.5) * 0.4, seed = Math.floor(r() * 1e9); if (!dry(px, pz)) continue; const y = ground(px, pz); for (let e = 0; e < 3; e++) { const f = old[e][k].building(names[e][(seed >> (e * 3)) % names[e].length], mulberry32(seed), px, y, pz, turn, 0.95 + (seed % 100) / 330); if (south && e === 1 && k !== SECT) { sites.fronts.rural.push(px, y, pz - f.d / 2, f.w * 0.6, 3); sites.hearths.push(px, y + f.h + 0.5, pz); } } if (r() < 0.6) shared[k].broadleaf(r, px + 11, y - 0.5, pz + 9, 0.5); }
  }
  // the last sector of each list takes what would stand on the foot of the first mountains: it is built (so that the rest of the land stays as it was) but never shown
  shared.slice(0, SECT).forEach((f) => add(f.mesh(VAL_OLD, 'far-land'), VAL_OLD)); old.forEach((l, e) => l.slice(0, SECT).forEach((f) => add(f.mesh(ERA_BITS[e], 'far-villages'), ERA_BITS[e])));

  // ---------- the river, and Tō-ji's five-storey pagoda (all old eras) ----------
  const common = new Far(), bank = (x: number, o: number): number[] => [x, Y + 0.3, river(x) + o]; for (let x = -2600; x < 2600; x += 40) { common.patch([0.36, 0.45, 0.5], [bank(x, -13), bank(x + 40, -13), bank(x + 40, 13), bank(x, 13)]); for (const s of [-1, 1]) common.patch([0.42, 0.39, 0.3], [bank(x, s * 13), bank(x + 40, s * 13), bank(x + 40, s * 18), bank(x, s * 18)]); }
  for (let t = 0; t < 5; t++) { const w = 11 - t * 1.2; common.box(hex(0x8c3a2a), w, 7.2, w, -260, Y + t * 9.2, 980); common.shaft(hex(0x47433f), w * 1.16, w * 0.4, 2.6, 4, -260, Y + t * 9.2 + 6.8, 980, Math.PI / 4); } common.shaft(hex(0xb89a4a), 0.5, 0.2, 13, 6, -260, Y + 47, 980);
  for (const [x, z, w] of [[420, 860, 30], [-760, 620, 24], [60, 1240, 38], [-60, 505, 20]]) { common.box(hex(0x6b4a36), w, 7, w * 0.62, x, Y, z, w); common.shaft(hex(0x50525a), w * 0.78, w * 0.3, 6, 4, x, Y + 6.6, z, Math.PI / 4 - w); common.shaft(hex(0x50525a), w * 0.36, w * 0.1, 3.4, 4, x, Y + 12.4, z, Math.PI / 4 - w); }      // temple halls
  add(common.mesh(VAL_OLD, 'far-common'), VAL_OLD);

  town(sites, river, add); city(sites, river, add);
  return sites;
}

/** Meiji: timber streets, brick works with stacks of different heights, the station on the railway embankment */
function town(sites: ValleySites, river: (x: number) => number, add: (o: THREE.Object3D, m: number) => void): void {
  const r = mulberry32(1880), Y = VALLEY_Y, f = [new Far(), new Far()], names: DesignName[] = ['machiya', 'machiya', 'kura', 'western', 'machiya', 'minka', 'brickhall'];
  for (let i = 0; i < 640; i++) {
    const q = i % 5, cx = [-420, 120, 380, -60, 640][q], cz = [640, 600, 980, 1080, 660][q], a = r() * 6.283, d = Math.pow(r(), 0.7) * [210, 260, 230, 250, 150][q], yaw = [0.2, -0.12, 0.5, 0.05, -0.4][q], gx = Math.round(Math.cos(a) * d / 15) * 15, gz = Math.round(Math.sin(a) * d / 19) * 19 + (r() - 0.5) * 3, x = cx + gx * Math.cos(yaw) + gz * Math.sin(yaw), z = cz - gx * Math.sin(yaw) + gz * Math.cos(yaw);
    if (z < 400 || Math.abs(z - river(x)) < 24 || Math.abs(z - 520) < 14) continue; const b = f[x < 0 ? 0 : 1].building(pick(r, names), r, x, Y, z, yaw + (r() < 0.8 ? Math.PI : Math.PI / 2), 1 + r() * 0.35); sites.fronts.rail.push(x, Y, z - b.d / 2, b.w, 5);
  }
  for (let i = 0; i < 12; i++) { const x = -760 + i * 130 + (r() - 0.5) * 90, z = 560 + r() * 640; if (Math.abs(z - river(x)) < 45) continue; const h = 22 + r() * 30, v = 0.8 + r() * 0.4, c: C3 = [0.3 * v, 0.115 * v, 0.075 * v], w = 26 + r() * 26, o = f[x < 0 ? 0 : 1]; o.shaft(c, 2.1, 1.3, h, 8, x, Y, z); sites.chimneys.push(x, Y + h, z); o.box(c, w, 8 + r() * 8, 18, x + 22, Y, z + 8, (r() - 0.5) * 0.5, 1); if (r() < 0.6) o.box([c[0] * 1.2, c[1] * 1.2, c[2] * 1.2], w * 0.6, 6, 14, x - 14, Y, z + 14, 0.2, 1); }
  const all = f[0]; all.box([0.1, 0.1, 0.09], 2600, 3.4, 9, 0, Y, 520); all.box([0.36, 0.14, 0.09], 60, 12, 24, 140, Y, 556, 0, 1); all.shaft([0.16, 0.16, 0.18], 44, 22, 6, 4, 140, Y + 12, 556, Math.PI / 4); all.box([0.4, 0.17, 0.11], 9, 24, 9, 140, Y, 543, 0, 1); all.shaft([0.16, 0.16, 0.18], 7, 0, 7, 4, 140, Y + 24, 543, Math.PI / 4);
  for (const o of f) add(o.mesh(VAL_RAIL, 'sky-meiji'), VAL_RAIL);
}

/** Kyoto today: a dense middle with towers of many shapes, lower towards the edges, parks, the station block and the tower */
function city(sites: ValleySites, river: (x: number) => number, add: (o: THREE.Object3D, m: number) => void): void {
  const r = mulberry32(2020), Y = VALLEY_Y, f = [new Far(), new Far(), new Far()], PAL = [0xd9d5cc, 0xb7bcc0, 0xc9b79e, 0x9aa7b2, 0xa08c7a, 0xe6e4df, 0x7f8c97, 0xbfae9c, 0x8f5f4c, 0x6f7a80].map(hex);
  for (let i = 0; i < 1050; i++) {
    const x = -1050 + r() * 2150, z = 392 + Math.pow(r(), 0.85) * 1500; if (Math.abs(z - river(x)) < 26 || (Math.abs(x - 120) < 110 && Math.abs(z - 640) < 44) || Math.hypot(x - 240, z - 720) < 40) continue;
    const core = Math.exp(-(((x - 180) / 420) ** 2) - ((z - 840) / 360) ** 2) + 0.55 * Math.exp(-(((x + 520) / 210) ** 2) - ((z - 720) / 190) ** 2), park = vnoise(x * 0.006 + 3, z * 0.006) < 0.24, o = f[x < -300 ? 0 : x < 260 ? 1 : 2], yaw = (Math.floor(vnoise(x * 0.004, z * 0.004) * 5) - 2) * 0.16 + (r() < 0.12 ? 0.5 : 0);
    if (park) { if (r() < 0.8) o.broadleaf(r, x, Y, z, 0.4); continue; }
    if (r() > core + 0.22) { const b = o.building(pick(r, ['house', 'house', 'cube', 'flats', 'shop', 'tinMinka'] as DesignName[]), r, x, Y, z, yaw + (r() < 0.5 ? 0 : 1.571), 1.1 + r() * 0.5); sites.fronts.city.push(x, Y, z - b.d / 2, b.w, 6); continue; }
    const w = 13 + r() * 26, d = 13 + r() * 24, h = 9 + (12 + Math.pow(r(), 2.2) * 78) * (0.25 + core), v = 0.82 + r() * 0.3, q = pick(r, PAL), c: C3 = [q[0] * v, q[1] * v, q[2] * v], type = r();
    if (type < 0.3) { o.box(c, w, h * 0.55, d, x, Y, z, yaw, 1); o.box(c, w * 0.62, h * 0.45, d * 0.7, x + (r() - 0.5) * w * 0.3, Y + h * 0.55, z, yaw, 1); } else if (type < 0.45) { o.box(c, w * 0.6, h, d, x, Y, z, yaw, 1); o.box([c[0] * 0.85, c[1] * 0.85, c[2] * 0.85], w * 1.2, h * 0.4, d * 0.6, x, Y, z, yaw, 0.8); } else if (type < 0.52) o.shaft(c, w * 0.42, w * 0.42, h, 10, x, Y, z); else o.box(c, w, h, d, x, Y, z, yaw, 1);
    if (h > 20) { o.box([0.3, 0.31, 0.32], w * 0.28, 3.2, d * 0.3, x + (r() - 0.5) * w * 0.25, Y + h, z, yaw); if (r() < 0.2) o.shaft([0.55, 0.12, 0.1], 0.5, 0.3, 14, 4, x, Y + h, z); if (r() < 0.12) o.box(pick(r, [[0.6, 0.1, 0.08], [0.1, 0.3, 0.5], [0.75, 0.6, 0.15]] as C3[]), w * 0.6, 4, 0.6, x, Y + h, z - d * 0.4, yaw); }
    sites.fronts.city.push(x, Y, z - d / 2, w, h);
  }
  const m = f[1], t = hex(0xf2f3f4); m.box(hex(0xb9c2c8), 190, 42, 60, 120, Y, 640, 0, 1); m.box(hex(0x8fa0ac), 60, 48, 40, 60, Y, 640, 0, 1); m.box(hex(0xc8ccd0), 48, 9, 48, 240, Y, 720, 0, 1);
  for (let b = 0; b < 5; b++) m.shaft(b % 2 ? hex(0xd8463a) : t, 5.2 - b * 0.38, 5.2 - (b + 1) * 0.38, 20, 10, 240, Y + 9 + b * 20, 720);
  m.box(hex(0x9fb4c0), 17, 6, 17, 240, Y + 96, 720, 0.4, 1); m.shaft(hex(0xd8463a), 3.4, 8.5, 7, 12, 240, Y + 106, 720); m.shaft(t, 8.5, 7.6, 5, 12, 240, Y + 113, 720); m.shaft(t, 7.6, 1, 3, 12, 240, Y + 118, 720); m.shaft(hex(0xd8463a), 1, 0.4, 24, 6, 240, Y + 121, 720);
  for (const o of f) add(o.mesh(VAL_CITY, 'sky-modern'), VAL_CITY);
}

/** the valley floor: meadows, dry grass and wet land in soft patches; it dives under the hills, which have their own ground (World.buildTerrain, north of SOUTH_EDGE) */
function valleyFloor(): THREE.Mesh {
  const g = new THREE.PlaneGeometry(9000, 9000, 100, 100).rotateX(-Math.PI / 2).translate(0, -14, SOUTH_EDGE), p = g.attributes.position, c = new Float32Array(p.count * 3), a = new THREE.Color(), tones = [0x66744c, 0x8a8452, 0x55693f, 0x9a8a5c].map((v) => new THREE.Color(v));
  for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); if (x > -1740 && x < 1550 && z > -2150 && z < SOUTH_EDGE - 1) p.setY(i, -70);
    const u = vnoise(x * 0.0035 + 5, z * 0.0035), v = vnoise(x * 0.009, z * 0.009 + 9); a.copy(tones[0]).lerp(tones[1], smooth(0.4, 0.75, u)).lerp(tones[2], smooth(0.5, 0.8, v)).lerp(tones[3], smooth(0.65, 0.9, 1 - u) * 0.6); c.set([a.r, a.g, a.b], i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 }); patchEraOnly(m, VAL_OLD);
  const o = new THREE.Mesh(g, m); o.name = 'valley-floor'; o.userData.ownDetail = true; return o;
}

/** three rows of mountains all around, every one drawn from its own heights: high and broken in the north and east, long and low in the south-west */
function mountains(): THREE.Mesh[] {
  const N = 420, ROWS = 7, out: THREE.Mesh[] = [];
  for (const [layer, dist, tall, haze, tone] of [[0, 2450, 330, 0.42, [0.13, 0.2, 0.12]], [1, 2850, 640, 0.58, [0.14, 0.2, 0.19]], [2, 3300, 1000, 0.72, [0.17, 0.23, 0.31]]] as const) {
    const pos: number[] = [], col: number[] = [], idx: number[] = [], ring = (a: number, f: number, s: number): number => vnoise(40 + Math.cos(a) * f + s, 40 + Math.sin(a) * f), H: number[] = [];
    for (let i = 0; i < N; i++) { const a = (i / N) * 6.2832, broad = ring(a, 1.7, layer * 9), side = 0.55 + 0.3 * -Math.sin(a) + 0.15 * Math.cos(a), crag = ring(a, 8 + layer * 2, 3 + layer * 5), fine = 1 - Math.abs(ring(a, 26, 8 + layer) * 2 - 1); H.push(tall * (0.1 + 1.25 * broad * broad + 0.25 * broad) * side * (0.62 + 0.3 * crag + 0.13 * fine + 0.05 * ring(a, 80, layer))); }
    for (let j = 0; j < ROWS; j++) for (let i = 0; i < N; i++) {
      const a = (i / N) * 6.2832, t = j / (ROWS - 1), spur = ring(a, 22, 5 + j * 0.35 + layer), d = dist - (1 - t) * (150 + 130 * spur), slope = H[(i + 1) % N] - H[(i + N - 1) % N], h = H[i] * Math.pow(t, 0.8 + 0.5 * spur) * (j === ROWS - 1 ? 1 : 0.9 + 0.1 * spur), l = 0.86 + 0.5 * (spur - 0.5) - Math.max(-0.2, Math.min(0.2, slope / tall * 1.6)), v = l * (0.8 + 0.28 * t);
      pos.push(Math.cos(a) * d - 80, VALLEY_Y - (j ? 0 : 30) + h, Math.sin(a) * d - 300); col.push(tone[0] * v * (1.15 - 0.25 * t), tone[1] * v, tone[2] * v * (0.85 + 0.25 * t));
    }
    for (let j = 0; j + 1 < ROWS; j++) for (let i = 0; i < N; i++) { const a = j * N + i, b = j * N + ((i + 1) % N); idx.push(a, b, a + N, b, b + N, a + N); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
    const m = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }); m.color = SKYLINE_TINT; m.customProgramCacheKey = () => 'mountains' + layer;
    m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <fog_fragment>', `gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, ${haze.toFixed(2)} * step(1e-6, fogDensity));`); };      // an even share of the air's colour, whatever the weather
    patchEraOnly(m, VAL_OLD); const o = new THREE.Mesh(g, m); o.name = 'mountains'; o.frustumCulled = false; o.renderOrder = -1; o.matrixAutoUpdate = false; out.push(o);
  }
  return out;
}
