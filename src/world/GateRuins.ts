import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import cfg from '../data/gates.json';
import { mulberry32 } from '../core/noise';
import type { Colliders } from '../core/Colliders';
import type { Mats } from '../materials/Materials';
import { GATE_BUILD } from '../packs/registry';
import { gateStart, PART } from '../materials/GateBuild';
import { ATLAS_CELLS, inscriptionMaterial } from './Torii';
import type { GateSpot } from './GateBuildFX';

/**
 * Ruined torii for the Reclaimed Future. A damaged gate is drawn as separate parts (pillars, nuki, shimaki + strut,
 * kasagi, or their broken halves). In every other era the parts stand assembled, so the gate looks whole; travelling to
 * 2126 animates each part about its own pivot into the pose computed here, and travelling back rewinds the same motion.
 * pose(1) IS the static 2126 pose, so skipping the timelapse gives exactly the same result. A gate that did not stand in the era before
 * 2126 is built first (in the shader, GateBuild.ts) and only then falls; on the way back it gets up before it is taken down.
 */
export type Variant = keyof typeof cfg.variants;
export const VARIANTS = Object.keys(cfg.variants) as Variant[];
export interface GateSlot { x: number; y: number; z: number; yaw: number; mask: number; spacing: number }
/** a line along a part in its final pose (world space); overgrowth climbs along these */
export interface Stem { ax: number; ay: number; az: number; bx: number; by: number; bz: number; kind: 'pillar' | 'beam' }

const HALF = 1.45, RB = 0.15, RT = 0.133, H = 3.94, TILT = Math.atan(0.067 / 3.94), LH = HALF + 1.0;
const HEAD = HALF - H * Math.tan(TILT), BREAK = [1.15, 2.3];
const rand2 = (r: () => number, [a, b]: number[]): number => a + (b - a) * r();
const rad = THREE.MathUtils.degToRad;
const UP = new THREE.Vector3(0, 1, 0), XA = new THREE.Vector3(1, 0, 0), YA = UP, ZA = new THREE.Vector3(0, 0, 1);

// ---------- variant sequence ----------
/** Seeded, pattern-free assignment: no immediate repeats, at most 2 equal leans and 3 damaged gates in a row (a domino run counts as one event). */
export function assignVariants(spacings: number[]): { variant: Variant; run: number; runLen: number }[] {
  const rnd = mulberry32(cfg.seed), R = cfg.rules, out: { variant: Variant; run: number; runLen: number }[] = [];
  let prev: Variant | null = null, damaged = 0, lean = '', leanN = 0;
  while (out.length < spacings.length) {
    const i = out.length;
    const ok = (v: Variant): boolean => {
      if (v === prev) return false;
      if (v !== 'intact_overgrown' && damaged >= R.maxDamagedInARow) return false;
      if (v.startsWith('lean_') && v === lean && leanN >= R.maxSameLeanInARow) return false;
      if (v === 'domino_lean') { if (damaged > 0) return false; for (let k = 0; k < R.dominoRun[0]; k++) if (!(spacings[i + k] < R.dominoMaxSpacing)) return false; }
      return true;
    };
    const pool = VARIANTS.filter(ok);
    let t = rnd() * pool.reduce((a, v) => a + cfg.variants[v].weight, 0), v = pool[pool.length - 1];
    for (const c of pool) { t -= cfg.variants[c].weight; if (t < 0) { v = c; break; } }
    if (v.startsWith('lean_')) { leanN = v === lean ? leanN + 1 : 1; lean = v; }
    if (v === 'domino_lean') {
      let n = Math.floor(rand2(rnd, [R.dominoRun[0], R.dominoRun[1] + 1]));
      while (n > R.dominoRun[0] && !(spacings[i + n - 1] < R.dominoMaxSpacing)) n--;
      for (let k = 0; k < n; k++) out.push({ variant: v, run: k, runLen: n });
      damaged = R.maxDamagedInARow; // something has to be left standing for the run to lean on
    } else { out.push({ variant: v, run: 0, runLen: 1 }); damaged = v === 'intact_overgrown' ? 0 : damaged + 1; }
    prev = v;
  }
  return out.slice(0, spacings.length);
}

// ---------- part geometry (one material, colour per vertex) ----------
const C_RED = new THREE.Color(0xd94423), C_BLACK = new THREE.Color(0x0e0c0b), C_RAW = new THREE.Color(0x8a6a48);
const paint = (g0: THREE.BufferGeometry, c: THREE.Color, f?: (x: number, y: number, z: number) => THREE.Color): THREE.BufferGeometry => {
  const g = g0.index ? g0.toNonIndexed() : g0, p = g.attributes.position, a = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const k = f ? f(p.getX(i), p.getY(i), p.getZ(i)) : c; a[i * 3] = k.r; a[i * 3 + 1] = k.g; a[i * 3 + 2] = k.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
};
const rAt = (y: number): number => RB + (RT - RB) * ((y + 0.15) / (H + 0.15));
const spike = (a: number, s: number): number => 0.12 * Math.sin(a * 3 + s) + 0.09 * Math.sin(a * 7 + s * 2.3) + 0.05 * Math.sin(a * 11 + s);

/** pillar section between heights y0..y1; broken ends are splintered and show raw timber */
function pillar(y0: number, y1: number, brokenLow = false, brokenHigh = false): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(rAt(y1), rAt(y0), y1 - y0, 14, 4); g.translate(0, (y0 + y1) / 2, 0);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), core = Math.hypot(x, z) < 0.02;
    if (brokenHigh && y > y1 - 1e-3) p.setY(i, y + (core ? -0.08 : spike(a, 1)));
    if (brokenLow && y < y0 + 1e-3) p.setY(i, y + (core ? 0.08 : spike(a, 1)));
  }
  g.computeVertexNormals();
  const parts = [paint(g, C_RED, (_x, y) => ((brokenHigh && y > y1 - 0.2) || (brokenLow && y < y0 + 0.2) ? C_RAW : C_RED))];
  if (y0 < 0) { const n = new THREE.CylinderGeometry(rAt(0.45) * 1.05, rAt(y0) * 1.06, 0.45 - y0, 14, 1); n.translate(0, (0.45 + y0) / 2, 0); parts.push(paint(n, C_BLACK)); }
  return mergeGeometries(parts)!;
}
/** lengthwise half of a pillar, bowed outwards towards +x (side 1) or -x */
function splitHalf(side: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(RT, RB, H + 0.15, 10, 8, false, side > 0 ? 0 : Math.PI, Math.PI); g.translate(0, (H - 0.15) / 2, 0);
  const face = new THREE.PlaneGeometry(2 * RB * 0.94, H + 0.1, 1, 8); face.rotateY(side > 0 ? -Math.PI / 2 : Math.PI / 2); face.translate(0, (H - 0.1) / 2, 0);
  return mergeGeometries([paint(g, C_RED, (_x, y) => (y < 0.45 ? C_BLACK : C_RED)), paint(face, C_RAW)])!;
}
const box = (w: number, h: number, d: number, x: number, y: number, z: number, c = C_RED): THREE.BufferGeometry => { const g = new THREE.BoxGeometry(w, h, d, 1, 1, 1); g.translate(x, y, z); return paint(g, c); };
const NL = HALF + RB + 0.5;
const nuki = (a: number, b: number): THREE.BufferGeometry => {
  const l = [box(b - a, 0.2, 0.24, (a + b) / 2, 3.4, 0)];
  for (const sg of [-1, 1]) { const wx = sg * (HALF + RB + 0.07); if (wx > a && wx < b) l.push(box(0.16, 0.24, 0.2, wx, 3.4, 0, C_BLACK)); }
  return mergeGeometries(l)!;
};
function kasagi(xa: number, xb: number): THREE.BufferGeometry {
  const lift = (x: number) => 0.34 * Math.pow(Math.abs(x) / LH, 2.2), thick = (x: number) => 0.3 + 0.06 * (Math.abs(x) / LH);
  const bar = (a: number, b: number, grow: number, depth: number): THREE.BufferGeometry => {
    const s = new THREE.Shape(), n = 10;
    for (let i = 0; i <= n; i++) { const x = a + ((b - a) * i) / n, y = H + lift(x) - grow; if (i) s.lineTo(x, y); else s.moveTo(x, y); }
    for (let i = n; i >= 0; i--) { const x = a + ((b - a) * i) / n; s.lineTo(x, H + lift(x) + thick(x) + grow); }
    s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1 }); g.translate(0, 0, -depth / 2); return g;
  };
  const l = [paint(bar(xa, xb, 0, 0.44), C_RED)];
  if (xb > LH - 0.01) l.push(paint(bar(LH - 0.24, LH + 0.012, 0.014, 0.462), C_BLACK));
  if (xa < -LH + 0.01) l.push(paint(bar(-LH - 0.012, -LH + 0.24, 0.014, 0.462), C_BLACK));
  return mergeGeometries(l)!;
}
/** kanji patch clipped to the pillar section y0..y1 (the full patch spans 0.7..2.7 m) */
function inscr(y0: number, y1: number): THREE.BufferGeometry | null {
  const a = Math.max(0.7, y0), b = Math.min(2.7, y1); if (b - a < 0.1) return null;
  const g = new THREE.CylinderGeometry(rAt(b) + 0.004, rAt(a) + 0.004, b - a, 8, 1, true, -0.62, 1.24); g.translate(0, (a + b) / 2, 0);
  const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setY(i, (a + uv.getY(i) * (b - a) - 0.7) / 2);
  return g;
}

type GeoKey = 'pillar' | 'low0' | 'low1' | 'up0' | 'up1' | 'splitA' | 'splitB' | 'nuki' | 'nukiL' | 'nukiR' | 'shimaki' | 'kasagi' | 'kasL' | 'kasR' | 'chip';
const GEO: Record<GeoKey, () => THREE.BufferGeometry> = {
  pillar: () => pillar(-0.15, H), low0: () => pillar(-0.15, BREAK[0], false, true), low1: () => pillar(-0.15, BREAK[1], false, true),
  up0: () => pillar(BREAK[0], H, true), up1: () => pillar(BREAK[1], H, true), splitA: () => splitHalf(1), splitB: () => splitHalf(-1),
  nuki: () => nuki(-NL, NL), nukiL: () => nuki(-NL, 0), nukiR: () => nuki(0, NL),
  shimaki: () => mergeGeometries([box(2 * HEAD + 1.4, 0.14, 0.27, 0, 3.87, 0), box(0.16, 0.3, 0.2, 0, 3.65, 0), box(0.34, 0.3, 0.28, 0, 3.65, 0, C_BLACK)])!,
  kasagi: () => kasagi(-LH, LH), kasL: () => kasagi(-LH, 0), kasR: () => kasagi(0, LH),
  chip: () => { const g = new THREE.BoxGeometry(0.5, 0.05, 0.09, 3, 1, 1), p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) + 0.02 * Math.sin(p.getX(i) * 19)); g.computeVertexNormals(); return paint(g, C_RAW, (_x, y) => (y > 0.02 ? C_RED : C_RAW)); },
};
const stepOf = (k: GeoKey): number => (k === 'chip' ? PART.none : k.startsWith('nuki') ? PART.nuki : k === 'shimaki' ? PART.shimaki : k.startsWith('kas') ? PART.kasagi : PART.pillar);
const INSCR: Partial<Record<GeoKey, [number, number]>> = { pillar: [0, H], low0: [0, BREAK[0] - 0.2], low1: [0, BREAK[1] - 0.2], up0: [BREAK[0] + 0.25, H], up1: [BREAK[1] + 0.25, H] };

// ---------- posed parts ----------
type Motion = 'creak' | 'fall' | 'swing' | 'debris';
interface Part {
  geo: GeoKey; gate: number; motion: Motion; delay: number;
  rest: THREE.Matrix4; a: THREE.Vector3; b: THREE.Vector3; r: number;         // assembled pose + part axis, gate-local
  pivot: THREE.Vector3; axis: THREE.Vector3; angle: number; move: THREE.Vector3; // final pose about the pivot
  slot: number; hit: boolean; mesh?: THREE.InstancedMesh;
}
interface Gate extends GateSlot { variant: Variant; world: THREE.Matrix4; jitter: number; dur: number; seed: number }

export type { Motion };
export function ease(m: Motion, t: number): number {
  if (t <= 0) return 0; if (t >= 1) return 1;
  if (m === 'fall') { const c = 0.66; if (t < c) return Math.pow(t / c, 2.3); const u = (t - c) / (1 - c); return 1 - 0.09 * Math.abs(Math.sin(u * Math.PI * 2)) * (1 - u); } // gravity + 2 bounces
  if (m === 'swing') { const u = t * t * (1.6 - 0.6 * t); return 1 - Math.exp(-5 * u) * Math.cos(u * 11) * (1 - u); }  // breaks loose, then swings to rest
  return t * t * (3 - 2 * t) + 0.035 * Math.sin(t * Math.PI * 6) * t * (1 - t) * 4;                                   // slow creaking lean
}

export class GateRuins {
  readonly group = new THREE.Group();
  readonly gates: Gate[] = [];
  readonly stems: Stem[] = [];
  readonly counts = {} as Record<Variant, number>;
  onImpact?: (x: number, y: number, z: number, size: number) => void;
  private parts: Part[] = [];
  private allMeshes: { mesh: THREE.InstancedMesh; ins?: THREE.InstancedMesh; masks: number[] }[] = [];
  private bits = 15;
  private geos: THREE.BufferGeometry[] = [];
  private fallen = -1;
  private m = new THREE.Matrix4(); private t = new THREE.Matrix4(); private q = new THREE.Quaternion(); private v = new THREE.Vector3(); private one = new THREE.Vector3(1, 1, 1);

  /** `slots` are all gates standing in the Reclaimed Future. Returns through `intact` the slots that stay whole. */
  constructor(slots: GateSlot[], ground: (x: number, z: number) => number, mats: Mats, atlas: THREE.Texture, colliders: Colliders, readonly intact: GateSlot[] = []) {
    for (const v of VARIANTS) this.counts[v] = 0;
    assignVariants(slots.map((s) => s.spacing)).forEach((as, i) => {
      this.counts[as.variant]++;
      const s = slots[i], rnd = mulberry32(cfg.seed * 31 + i * 7919);
      const world = new THREE.Matrix4().compose(new THREE.Vector3(s.x, s.y, s.z), new THREE.Quaternion().setFromAxisAngle(UP, s.yaw), new THREE.Vector3(1, 1, 1));
      const g: Gate = { ...s, variant: as.variant, world, jitter: rnd() * cfg.animation.startJitter, dur: rand2(rnd, cfg.animation.duration), seed: rnd() };
      if (as.runLen > 1) g.jitter = 0.02 + as.run * 0.03; // domino: one after another
      this.gates.push(g);
      if (as.variant === 'intact_overgrown') { intact.push(s); this.addStems([this.part('pillar', i, -1), this.part('pillar', i, 1), this.part('nuki', i)], g); return; }
      const inv = world.clone().invert(), w = new THREE.Vector3();
      const gy = (x: number, z: number): number => { w.set(x, 0, z).applyMatrix4(world); return ground(w.x, w.z) - s.y; };
      void inv;
      const list = this.build(as.variant, i, rnd, gy, as.run, as.runLen, i);
      this.parts.push(...list);
      this.addStems(list, g);
      this.collide(list, g, gy, colliders);
    });
    this.makeMeshes(mats, atlas);
    this.settle(0);
  }

  // ----- part constructors (assembled pose) -----
  private part(geo: GeoKey, gate: number, sg = 0): Part {
    const rest = new THREE.Matrix4(), V = (x: number, y: number): THREE.Vector3 => new THREE.Vector3(x, y, 0);
    let a = V(0, 0), b = V(0, 0), r = 0.16;
    const px = (y: number): number => sg * (HALF - y * Math.tan(TILT));
    if (sg) {
      rest.makeRotationZ(sg * TILT).setPosition(sg * HALF, 0, 0);
      const lv = geo.endsWith('1') ? 1 : 0;
      const [y0, y1] = geo.startsWith('low') ? [0, BREAK[lv]] : geo.startsWith('up') ? [BREAK[lv], H] : [0, H];
      a = V(px(y0), y0); b = V(px(y1), y1);
    } else if (geo.startsWith('nuki')) { a = V(geo === 'nukiR' ? 0 : -NL, 3.4); b = V(geo === 'nukiL' ? 0 : NL, 3.4); r = 0.12; }
    else if (geo === 'shimaki') { a = V(-HEAD - 0.7, 3.87); b = V(HEAD + 0.7, 3.87); r = 0.15; }
    else if (geo.startsWith('kas')) { a = V(geo === 'kasR' ? 0 : -LH, 4.1); b = V(geo === 'kasL' ? 0 : LH, 4.1); r = 0.22; }
    else { a = V(-0.25, 0); b = V(0.25, 0); r = 0.04; }
    return { geo, gate, motion: 'creak', delay: 0, rest, a, b, r, pivot: a.clone(), axis: ZA.clone(), angle: 0, move: new THREE.Vector3(), slot: 0, hit: false };
  }

  private setRot(p: Part, pivot: THREE.Vector3, q: THREE.Quaternion, move: THREE.Vector3, motion: Motion): Part {
    const w = THREE.MathUtils.clamp(q.w, -1, 1); let ang = 2 * Math.acos(w); const s = Math.sqrt(1 - w * w);
    const ax = s < 1e-5 ? ZA.clone() : new THREE.Vector3(q.x / s, q.y / s, q.z / s);
    if (ang > Math.PI) { ang = 2 * Math.PI - ang; ax.negate(); }
    p.pivot.copy(pivot); p.axis = ax; p.angle = ang; p.move.copy(move); p.motion = motion; return p;
  }
  private turn(ps: Part[], pivot: THREE.Vector3, axis: THREE.Vector3, ang: number, move: THREE.Vector3, motion: Motion): void { const q = new THREE.Quaternion().setFromAxisAngle(axis, ang); for (const p of ps) this.setRot(p, pivot, q, move, motion); }

  /** lay a part on the ground: centre (cx, cz), heading `psi` from +x, following the ground under it */
  private lay(p: Part, cx: number, cz: number, psi: number, gy: (x: number, z: number) => number, spin: number, stack = 0): Part {
    const L = p.a.distanceTo(p.b), dx = (Math.cos(psi) * L) / 2, dz = (Math.sin(psi) * L) / 2;
    const ya = gy(cx - dx, cz - dz), yb = gy(cx + dx, cz + dz); let up = 0;
    for (let i = 0; i <= 8; i++) { const t = i / 8; up = Math.max(up, gy(cx - dx + 2 * dx * t, cz - dz + 2 * dz * t) - (ya + (yb - ya) * t)); }
    up = Math.min(up, 0.5);
    const A = new THREE.Vector3(cx - dx, ya + up + p.r + stack, cz - dz), B = new THREE.Vector3(cx + dx, yb + up + p.r + stack, cz + dz);
    const from = p.b.clone().sub(p.a).normalize(), to = B.clone().sub(A).normalize();
    const q = new THREE.Quaternion().setFromAxisAngle(to, spin).multiply(new THREE.Quaternion().setFromUnitVectors(from, to));
    return this.setRot(p, p.a, q, A.sub(p.a), 'fall');
  }

  // ----- the 13 variants -----
  private build(v: Variant, gi: number, rnd: () => number, gy: (x: number, z: number) => number, run: number, runLen: number, _seed: number): Part[] {
    const V3 = (x = 0, y = 0, z = 0): THREE.Vector3 => new THREE.Vector3(x, y, z), S = rnd() < 0.5 ? -1 : 1, O = -S, sgn = (): number => (rnd() < 0.5 ? -1 : 1);
    const P = (k: GeoKey, sg = 0): Part => this.part(k, gi, sg), head = (sg: number): THREE.Vector3 => V3(sg * HEAD, H, 0);
    const c = cfg.variants as Record<string, Record<string, number[] | number>>, rg = (k: string): number => rad(rand2(rnd, c[v][k] as number[]));
    const out: Part[] = [], pL = P('pillar', -1), pR = P('pillar', 1), nk = P('nuki'), sh = P('shimaki'), ks = P('kasagi');
    const wobble = (p: Part, deg: number): void => { this.turn([p], p.a.clone(), rnd() < 0.5 ? ZA : XA, rad((rnd() - 0.5) * 2 * deg), V3(), 'creak'); };
    /** racked frame: each pillar leans about its own base, the beams ride on the heads */
    const rack = (beams: Part[], ang: number): void => {
      for (const p of [pL, pR]) this.turn([p], p.a.clone(), ZA, ang, V3(), 'creak');
      const d = V3(0, H, 0).applyAxisAngle(ZA, ang).sub(V3(0, H, 0));
      this.turn(beams, V3(0, H, 0), ZA, 0, d, 'creak');
    };
    /** beams sag about the surviving pillar head, S side down */
    const sag = (beams: Part[], ang: number, motion: Motion, drop = 0): void => this.turn(beams, head(O), ZA, S * -ang, V3(0, -drop, 0), motion);
    const inward = (p: Part, len: number): void => { const a = S * rand2(rnd, [0.16, 0.24]) * sgn(); this.lay(p, S * (HALF - 0.1) - (S * len) / 2, Math.sin(a) * 1.2 + (rnd() - 0.5) * 0.1, S > 0 ? Math.PI - a : a, gy, rnd() * 6.28); };
    let debris = Math.floor(rand2(rnd, [cfg.debris[0], cfg.debris[1] + 1]));
    switch (v) {
      case 'lean_backslash': case 'lean_slash': {
        rack([nk, sh, ks], (v === 'lean_backslash' ? -1 : 1) * rg('lean')); out.push(pL, pR, nk, sh, ks); debris = Math.min(debris, 2); break;
      }
      case 'almost_collapsed': {
        const down = S > 0 ? pR : pL, up = S > 0 ? pL : pR; wobble(up, 3);
        const ang = rand2(rnd, [0.1, 0.5]) * sgn();
        this.lay(down, S * (HALF + H / 2 - 0.1), Math.sin(ang) * 0.6, S > 0 ? ang : Math.PI - ang, gy, rnd() * 6.28);
        const phi = rg('lintel'), end = H - Math.sin(phi) * (HEAD + LH) + 0.1, ex = O * HEAD + S * Math.cos(phi) * (HEAD + LH);
        sag([nk, sh, ks], phi, 'fall', Math.max(0, end - gy(ex, 0) - 0.35)); out.push(pL, pR, nk, sh, ks); break;
      }
      case 'one_pillar_down': {
        const down = S > 0 ? pR : pL, up = S > 0 ? pL : pR; wobble(up, 3); inward(down, H);
        sag([nk, sh, ks], rg('sag'), 'swing'); out.push(pL, pR, nk, sh, ks); break;
      }
      case 'snapped_crossbeam': {
        wobble(pL, 2.5); wobble(pR, 2.5);
        const hang = P(S > 0 ? 'nukiR' : 'nukiL'), other = P(S > 0 ? 'nukiL' : 'nukiR');
        this.turn([hang], V3(S * HEAD, 3.4, 0), ZA, S * rg('hang'), V3(), 'swing');
        if (rnd() < (c[v].dropChance as number)) this.lay(other, O * rand2(rnd, [0.3, 1.0]), sgn() * rand2(rnd, [0.3, 0.5]), (rnd() - 0.5) * 0.7, gy, rnd() * 6.28);
        else this.turn([other], V3(O * HEAD, 3.4, 0), ZA, O * rad(rand2(rnd, [4, 18])), V3(), 'creak');
        this.turn([sh, ks], V3(0, H, 0), ZA, rad((rnd() - 0.5) * 5), V3(0, -0.03, 0), 'creak'); out.push(pL, pR, hang, other, sh, ks); break;
      }
      case 'lost_lintel': {
        wobble(pL, (c[v].lean as number[])[1]); wobble(pR, (c[v].lean as number[])[1]);
        const a = P('kasL'), b = P('kasR'), side = sgn();
        this.lay(a, -rand2(rnd, [0.9, 1.6]), side * rand2(rnd, [0.36, 0.52]), (rnd() - 0.5) * 0.45, gy, rnd() < 0.5 ? Math.PI / 2 : 0.2);
        this.lay(b, rand2(rnd, [0.9, 1.7]), -side * rand2(rnd, [0.34, 0.5]), (rnd() - 0.5) * 0.45, gy, rnd() < 0.5 ? -Math.PI / 2 : -0.2); b.delay = 0.06;
        if (rnd() < 0.5) this.lay(sh, rand2(rnd, [-0.6, 0.6]) + S * 2.6, 0.1, 1.2 * sgn(), gy, 0.4); else this.turn([sh], head(O), ZA, S * -rad(rand2(rnd, [6, 16])), V3(), 'swing');
        this.turn([nk], V3(0, 3.4, 0), ZA, rad((rnd() - 0.5) * 4), V3(), 'creak'); out.push(pL, pR, nk, sh, a, b); break;
      }
      case 'snapped_pillar_stump': {
        const lv = rnd() < 0.5 ? 0 : 1, lo = P(lv ? 'low1' : 'low0', S), hi = P(lv ? 'up1' : 'up0', S), up = S > 0 ? pL : pR;
        wobble(up, 2.5); wobble(lo, 4); const len = H - BREAK[lv];
        if (rnd() < 0.55) inward(hi, len); else this.lay(hi, S * (HALF + 0.5 + len / 2), sgn() * 0.4, (rnd() - 0.5) * 0.8 + (S > 0 ? 0 : Math.PI), gy, rnd() * 6.28);
        sag([nk, sh, ks], rg('sag'), 'swing'); out.push(up, lo, hi, nk, sh, ks); break;
      }
      case 'full_collapse': {
        const ps: Part[] = [pL, pR, P('nukiL'), P('nukiR'), sh, P('kasL'), P('kasR')];
        ps.forEach((p, i) => { const tip = i < 2 ? (i ? Math.PI : 0) : 0; this.lay(p, (rnd() - 0.5) * 2.2, (rnd() - 0.5) * 0.9, tip + (rnd() - 0.5) * 0.9, gy, rnd() * 6.28, Math.floor(i / 3) * 0.13); p.delay = rnd() * 0.16; });
        out.push(...ps); debris = cfg.debris[1] + 2; break;
      }
      case 'twisted': {
        for (const p of [pL, pR]) this.setRot(p, p.a.clone(), new THREE.Quaternion().setFromEuler(new THREE.Euler(rg('lean') * sgn(), rad(rand2(rnd, [12, 40])) * sgn(), rg('lean') * 0.6 * sgn())), V3(), 'creak');
        const y = rg('yaw') * sgn();
        this.turn([nk], V3(0, 3.4, 0), YA, y * 0.7, V3(0, -0.12, 0.05), 'creak'); this.turn([sh], V3(0, H, 0), YA, -y * 0.5, V3(0.06, -0.05, 0), 'creak');
        this.setRot(ks, V3(0, H, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(rad(5) * sgn(), y, rad(rand2(rnd, [3, 8])) * sgn())), V3(rand2(rnd, [-0.35, 0.35]), 0.02, 0), 'creak'); out.push(pL, pR, nk, sh, ks); break;
      }
      case 'sunken': {
        this.turn([pL, pR, nk, sh, ks], V3(), ZA, rg('roll') * sgn(), V3(0, -rand2(rnd, c[v].sink as number[]), 0), 'creak'); out.push(pL, pR, nk, sh, ks); debris = 1; break;
      }
      case 'split_cracked': {
        const a = P('splitA', S), b = P('splitB', S), up = S > 0 ? pL : pR, bow = rg('bow'); wobble(up, 2);
        this.turn([a], a.a.clone(), ZA, -bow, V3(0.02, 0, 0), 'creak'); this.turn([b], b.a.clone(), ZA, bow * 0.7, V3(-0.02, 0, 0), 'creak');
        sag([nk, sh, ks], rg('sag'), 'creak'); out.push(up, a, b, nk, sh, ks); break;
      }
      case 'domino_lean': {
        const r2 = mulberry32(cfg.seed + (gi - run) * 613), dir = r2() < 0.5 ? -1 : 1, base = rad(rand2(r2, c[v].pitch as number[])), k = dir > 0 ? run : runLen - 1 - run;
        for (const p of [pL, pR, nk, sh, ks]) this.turn([p], V3(), XA, dir * (base - rad(0.7) * k + rad((rnd() - 0.5) * 0.6)), V3(), 'fall');
        for (const p of [nk, sh, ks]) { p.angle = pL.angle; p.axis.copy(pL.axis); } pR.angle = pL.angle; pR.axis.copy(pL.axis);
        out.push(pL, pR, nk, sh, ks); debris = 1; break;
      }
      default: break;
    }
    for (let i = 0; i < debris; i++) { const p = P('chip'); this.lay(p, (rnd() - 0.5) * 5, (rnd() - 0.5) * 1.3, rnd() * 6.28, gy, rnd() * 6.28); p.motion = 'debris'; p.delay = 0.1; out.push(p); }
    out.forEach((p, i) => { if (p.motion === 'fall' && v !== 'domino_lean' && v !== 'full_collapse') p.delay += (i % 3) * cfg.animation.pieceStagger; });
    return out;
  }

  /** gate-local matrix of a part at fall amount t */
  private local(p: Part, t: number, near: boolean, out: THREE.Matrix4): THREE.Matrix4 {
    const k = t >= 1 ? 1 : near ? ease(p.motion, t) : t * t * (3 - 2 * t);
    this.q.setFromAxisAngle(p.axis, p.angle * k);
    this.v.copy(p.pivot).addScaledVector(p.move, k);
    if (p.motion === 'debris') out.compose(this.v, this.q, this.one.setScalar(Math.max(k, 1e-4)));
    else out.compose(this.v, this.q, this.one.setScalar(1));
    out.multiply(this.t.makeTranslation(-p.pivot.x, -p.pivot.y, -p.pivot.z));
    return out;
  }

  private ends(p: Part, g: Gate): [THREE.Vector3, THREE.Vector3] { const m = g.world.clone().multiply(this.local(p, 1, true, new THREE.Matrix4())); return [p.a.clone().applyMatrix4(m), p.b.clone().applyMatrix4(m)]; }
  private addStems(list: Part[], g: Gate): void {
    for (const p of list) { if (p.geo === 'chip' || p.geo === 'splitB' || p.geo.startsWith('kas') || p.geo === 'shimaki') continue; const [a, b] = this.ends(p, g); this.stems.push({ ax: a.x, ay: a.y, az: a.z, bx: b.x, by: b.y, bz: b.z, kind: p.geo.startsWith('nuki') ? 'beam' : 'pillar' }); }
  }

  /** 2126 collision from the final pose: low parts must be jumped, overhead parts are ignored, and nothing at chest height ever closes the centre lane. */
  private collide(list: Part[], g: Gate, gy: (x: number, z: number) => number, col: Colliders): void {
    const p3 = new THREE.Vector3(), m = new THREE.Matrix4();
    for (const p of list) {
      if (p.geo === 'chip' || p.geo === 'splitB') continue;
      this.local(p, 1, true, m); const n = Math.ceil(p.a.distanceTo(p.b) / 0.3);
      for (let i = 0; i <= n; i++) {
        p3.lerpVectors(p.a, p.b, i / n).applyMatrix4(m);
        const gnd = gy(p3.x, p3.z), under = p3.y - p.r - gnd, top = p3.y + p.r - gnd, lane = Math.abs(p3.x) < 0.85;
        if (under > 1.75 || top < 0.12) continue;
        if (lane && under > 0.45) continue;
        p3.applyMatrix4(g.world);
        col.addCircle(p3.x, p3.z, p.r + 0.04, 8, top < 0.85 || lane ? g.y + gnd + Math.min(top, 0.72) : Infinity);
      }
    }
  }

  /** One InstancedMesh per part type and per CHUNK of consecutive gates (gates are numbered along the path), each with a fixed bounding sphere so it is frustum-culled on its own. */
  private makeMeshes(mats: Mats, atlas: THREE.Texture): void {
    const insMat = inscriptionMaterial(atlas), CHUNK = 48;
    for (const key of Object.keys(GEO) as GeoKey[]) {
      const all = this.parts.filter((p) => p.geo === key); if (!all.length) continue;
      const byChunk = new Map<number, Part[]>();
      for (const p of all) { const c = Math.floor(p.gate / CHUNK), a = byChunk.get(c); if (a) a.push(p); else byChunk.set(c, [p]); }
      for (const [ci, list] of byChunk) {
        const eras = (p: Part): number => { const m = this.gates[p.gate].mask | 8; return (m & 1) + ((m >> 1) & 1) + ((m >> 2) & 1) + (m >> 3); };
        list.sort((p, q) => eras(q) - eras(p));                                                        // gates of the most eras first, so a sparse era draws a short prefix (applyEras)
        const n = list.length, attr = (f: (g: Gate) => number): THREE.InstancedBufferAttribute => { const a = new Float32Array(n); list.forEach((p, i) => { a[i] = f(this.gates[p.gate]); }); return new THREE.InstancedBufferAttribute(a, 1); };
        const geo = GEO[key](), mesh = new THREE.InstancedMesh(geo, mats.vermRuin, n); this.geos.push(geo);
        const set = (g: THREE.BufferGeometry): void => {
          g.setAttribute('aWeathering', attr((x) => x.seed)); g.setAttribute('aMossFactor', attr((x) => 0.2 + 0.5 * ((x.seed * 7.3) % 1)));
          g.setAttribute('aEraMask', attr((x) => x.mask | 8)); g.setAttribute('aInscr', attr((x) => Math.floor(((x.seed * 91.7) % 1) * ATLAS_CELLS)));
        };
        set(geo); geo.setAttribute('aPart', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count).fill(stepOf(key)), 1));
        // fixed sphere around the chunk's gates, padded for pieces that swing / fall during the timelapse
        const c = new THREE.Vector3(); for (const p of list) { const g = this.gates[p.gate]; c.x += g.x; c.y += g.y; c.z += g.z; } c.multiplyScalar(1 / n);
        let r = 0; for (const p of list) { const g = this.gates[p.gate]; r = Math.max(r, Math.hypot(g.x - c.x, g.y - c.y, g.z - c.z)); }
        mesh.boundingSphere = new THREE.Sphere(c, r + 14);
        mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = true; mesh.name = `gate-${key}`; this.group.add(mesh);
        const e: (typeof this.allMeshes)[number] = { mesh, masks: list.map((p) => this.gates[p.gate].mask | 8) };
        this.allMeshes.push(e);
        const ir = INSCR[key], ig = ir && inscr(ir[0], ir[1]);
        if (ig) { set(ig); this.geos.push(ig); e.ins = new THREE.InstancedMesh(ig, insMat, n); e.ins.boundingSphere = mesh.boundingSphere; e.ins.frustumCulled = true; e.ins.receiveShadow = true; e.ins.instanceMatrix = mesh.instanceMatrix; this.group.add(e.ins); }
        list.forEach((p, i) => { p.slot = i; p.mesh = mesh; });
        void ci;
      }
    }
  }

  /** shadow pass that knows about half-built gates */
  useShadow(m: THREE.Material): void { for (const e of this.allMeshes) e.mesh.customDepthMaterial = m; }
  spots(): GateSpot[] { return this.gates.filter((g) => g.variant !== 'intact_overgrown').map((g) => ({ x: g.x, y: g.y, z: g.z, yaw: g.yaw, seed: g.seed, mask: g.mask | 8 })); }
  /** gates in parts that stand in the eras being drawn */
  get drawn(): number { let n = 0; for (const g of this.gates) if (g.variant !== 'intact_overgrown' && (g.mask | 8) & this.bits) n++; return n; }
  /** draw only as far as the last part that stands in any era of `bits` */
  applyEras(bits: number): void {
    this.bits = bits;
    for (const e of this.allMeshes) { let n = e.masks.length; while (n > 0 && !(e.masks[n - 1] & bits)) n--; e.mesh.count = n; if (e.ins) e.ins.count = n; }
  }

  private write(p: Part, t: number, near: boolean): void { p.mesh!.setMatrixAt(p.slot, this.local(p, t, near, this.m).premultiply(this.gates[p.gate].world).multiply(p.rest)); }
  private flush(): void { for (const e of this.allMeshes) e.mesh.instanceMatrix.needsUpdate = true; }

  /** static pose of an era: assembled (0-2) or ruined (3) */
  settle(era: number): void {
    const t = era === 3 ? 1 : 0; if (t === this.fallen) return;
    for (const p of this.parts) { this.write(p, t, true); p.hit = t === 1; }
    this.fallen = t; this.flush();
  }

  /** timelapse step: `mix` 0..1 from era a to era b; gates fall as the change reaches them, or rewind when leaving 2126 */
  animate(a: number, b: number, mix: number, origin: THREE.Vector3, reach: number, cam: THREE.Vector3): void {
    if (a !== 3 && b !== 3) { this.settle(a); return; }
    const k = b === 3 ? mix : 1 - mix, other = 1 << (b === 3 ? a : b), near2 = cfg.animation.nearMetres ** 2;
    let gi = -1, start = 0, dur = 1, near = false;
    for (const p of this.parts) {
      const g = this.gates[p.gate];
      if (p.gate !== gi) {
        gi = p.gate; const d = Math.hypot(g.x - origin.x, g.y - origin.y, g.z - origin.z);
        start = Math.min(0.1 + (d / reach) * 0.5 + g.jitter, 0.7);
        if (!(g.mask & other)) start = Math.max(start, gateStart(Math.hypot(g.x - origin.x, g.z - origin.z), g.seed) + GATE_BUILD.duration + 0.03);   // has to be built before it can fall
        dur = Math.min(g.dur, 0.98 - start); near = (g.x - cam.x) ** 2 + (g.z - cam.z) ** 2 < near2;
      }
      const dl = Math.min(p.delay, dur * 0.5), t = THREE.MathUtils.clamp((k - start - dl) / (dur - dl), 0, 1);
      this.write(p, t, near);
      if (p.motion === 'fall') {
        const down = t > 0.66;
        if (down && !p.hit && b === 3 && near && cfg.animation.dust && this.onImpact) { const mid = p.a.clone().lerp(p.b, 0.5).applyMatrix4(this.local(p, 1, true, new THREE.Matrix4()).premultiply(g.world)); this.onImpact(mid.x, mid.y, mid.z, p.a.distanceTo(p.b)); }
        p.hit = down;
      }
    }
    this.fallen = 0.5; this.flush();
  }

  get count(): number { return this.gates.length; }
  dispose(): void { this.geos.forEach((g) => g.dispose()); }
}
