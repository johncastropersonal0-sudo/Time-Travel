import * as THREE from 'three';
import type { Colliders } from '../core/Colliders';
import { mulberry32, smooth, vnoise } from '../core/noise';
import { sharedUniforms } from '../materials/Weathering';
import type { EraProp } from './EraProps';
import { bambooClumpGeometry, bambooTexture } from './FutureEdge';
import { L, hutMaterial, type Layer } from './HutMaterial';
import { baked, bakedGeometry, DESIGNS, hex, pick, PROPS, shade, Shape, TONES, type Baked, type DesignName, type PropName, type Rand, type V3 } from './Huts';
import type { Nearest } from './MountainPath';

/**
 * The inhabited land around the mountain: villages along a lane, farms with terraced fields, tea slopes, groves, small shrines and tea houses,
 * spread over the hills on every side. The places stay the same through the eras, the buildings on them change: thatch in Edo, tile, brick
 * and painted boards in Meiji, family houses and wires today, walls without roofs in 2126. No tree of the forest is touched: everything
 * here keeps clear of them, of the path, the shrines, the koi garden and the lookout.
 *
 * One site is at most three meshes at a time (what all eras share, what this era adds, and foliage), with a simpler copy for the distance.
 */
export interface CountryHost {
  terrainAt(x: number, z: number): number;
  nearest(x: number, z: number): Nearest;
  trailDistance(x: number, z: number, max: number): number;
  nearPad(x: number, z: number, margin: number): boolean;
  trees: readonly { x: number; z: number }[];
  colliders: Colliders;
  lookout: { x: number; z: number };
}
type C3 = [number, number, number];
type Crop = 'paddy' | 'rice' | 'ripe' | 'greens' | 'soil' | 'tea';
type TreeKind = 'maple' | 'ginkgo' | 'persimmon' | 'broad' | 'pine' | 'cherry';

/** walkable hills, a little inside their rim */
/** where the tree house stands (WorldHouse.ts): no house, farm or field is built within about 16 m of it */
const HOUSE_AT = { x: 20, z: 60 };
const AREA = { x0: -530, x1: 340, z0: -950, z1: 285 }, CELL = 112, ERAS = [0, 1, 2, 3], ALL = 15, RUINED = 3;
/** which buildings stand on a plot, by size of the plot: [Modern, Edo, Meiji] */
const PLOTS: Record<'big' | 'mid' | 'small' | 'store' | 'public', DesignName[][]> = {
  big: [['house', 'cube', 'tinMinka', 'house', 'flats'], ['minka', 'gassho', 'minka', 'machiya'], ['shopfront', 'minka', 'shopfront', 'western', 'machiya']],
  mid: [['house', 'cube', 'house', 'shop', 'machiya'], ['machiya', 'minka', 'chaya'], ['shopfront', 'machiya', 'shopfront', 'western', 'tinMinka']],
  small: [['woodhut', 'kura', 'takakura'], ['woodhut', 'takakura', 'chaya', 'woodhut'], ['woodhut', 'kura', 'takakura']],
  store: [['kura', 'greenhouse', 'kura'], ['kura', 'takakura'], ['kura']],
  public: [['flats', 'shop', 'school'], ['gassho', 'machiya'], ['school', 'brickhall']],
};
const LEAFAGE: Record<TreeKind, { cell: number; colors: number[] }> = {
  maple: { cell: 0, colors: [0xc8452a, 0xd96a2c, 0xb8322c, 0xe08a3a] }, ginkgo: { cell: 1, colors: [0xe8c23c, 0xd9ae34, 0xf0d25a] }, persimmon: { cell: 1, colors: [0xb98a3a, 0x9a9440, 0xc9853a] },
  broad: { cell: 1, colors: [0x6f9a48, 0x587f3c, 0x88a852, 0xa8a04c] }, cherry: { cell: 1, colors: [0xc98c5a, 0xb9744a, 0xa8944e] }, pine: { cell: 2, colors: [0x4c7446, 0x3f6840, 0x5c7f48] },
};

interface Cards { pos: number[]; nrm: number[]; uv: number[]; col: number[]; idx: number[] }
interface Floor { x: number; z: number; c: number; s: number; hx: number; hz: number; y: number }
interface Site { x: number; z: number; near: THREE.Group; far: THREE.Group }
/** what is being put together for one site */
interface Draft { x: number; z: number; r: Rand; near: Baked[]; far: Baked[]; cards: Cards }      // near, far: one list per era, the fifth is shared by all

export class Countryside {
  readonly group = new THREE.Group();
  readonly props: EraProp[] = [];
  /** smoke rises here in the old eras: [x, y, z] each */
  readonly hearths: number[] = [];
  readonly stats = { sites: 0, buildings: 0, designs: new Set<string>(), plots: 0, trees: 0, triangles: 0 };
  /** for the checks: where each building stands [x, z, w, d, yaw, floor] */
  readonly footprints: number[][] = [];
  private sites: Site[] = [];
  private mats = [...ERAS.map((e) => hutMaterial(1 << e)), hutMaterial(ALL)];
  private leafMat = foliageMaterial();
  private floors = new Map<number, Floor[]>();
  private grid = new Map<number, { x: number; z: number; r: number }[]>();
  private yards: { x: number; z: number; r: number; k: number }[] = [];
  private decks = new Map<string, DesignName[]>();
  private bamboo: { geo: THREE.BufferGeometry; mat: THREE.Material } | null = null;

  constructor(private w: CountryHost) {
    this.group.name = 'countryside';
    for (const t of w.trees) this.take(t.x, t.z, 2.6);
    const nx = Math.round((AREA.x1 - AREA.x0) / CELL), nz = Math.round((AREA.z1 - AREA.z0) / CELL), kinds = ['hamlet', 'farm', 'tea', 'hamlet', 'shrine', 'farm', 'grove', 'hamlet', 'chaya', 'bamboo', 'farm', 'tower'] as const;
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const r = mulberry32(7000 + i * 131 + j * 977), x0 = AREA.x0 + i * CELL, z0 = AREA.z0 + j * CELL, spot = this.level(r, x0, z0);
      const d: Draft = { x: x0 + CELL / 2, z: z0 + CELL / 2, ...spot, r, near: [0, 1, 2, 3, 4].map(baked), far: [0, 1, 2, 3, 4].map(baked), cards: { pos: [], nrm: [], uv: [], col: [], idx: [] } }, k = kinds[(i * 5 + j * 7 + (r() < 0.3 ? 1 : 0)) % kinds.length];
      if (!spot) { /* the forest or the shrine is here: only what grows by itself */ } else if (k === 'hamlet') this.hamlet(d, 5 + Math.floor(r() * 3)); else if (k === 'farm') this.farm(d); else if (k === 'tea') this.tea(d); else if (k === 'shrine') this.shrine(d); else if (k === 'grove') this.grove(d); else if (k === 'chaya') this.teahouse(d); else if (k === 'bamboo') this.bambooGrove(d); else { this.prop(d, 'tower', d.x, d.z, r() * 6, 0b0110, 1.4); this.hamlet(d, 3); }
      this.wilds(d, x0, z0); this.finish(d);
    }
  }

  // ---------- ground ----------
  private cells(x: number, z: number, r: number, f: (k: number) => void): void { for (let a = Math.floor((x - r) / 16); a <= Math.floor((x + r) / 16); a++) for (let b = Math.floor((z - r) / 16); b <= Math.floor((z + r) / 16); b++) f(a * 4096 + b); }
  private take(x: number, z: number, r: number): void { this.cells(x, z, r, (k) => { const a = this.grid.get(k); if (a) a.push({ x, z, r }); else this.grid.set(k, [{ x, z, r }]); }); }
  private free(x: number, z: number, r: number): boolean {
    if (x - r < AREA.x0 || x + r > AREA.x1 || z - r < AREA.z0 || z + r > AREA.z1 || this.w.nearPad(x, z, r + 3) || Math.hypot(x - this.w.lookout.x, z - this.w.lookout.z) < r + 22 || Math.hypot(x - HOUSE_AT.x, z - HOUSE_AT.z) < r + 16) return false;
    let ok = true; this.cells(x, z, r, (k) => { if (ok) for (const t of this.grid.get(k) ?? []) if ((t.x - x) ** 2 + (t.z - z) ** 2 < (t.r + r) ** 2) { ok = false; return; } }); if (!ok) return false;
    const n = this.w.nearest(x, z); return n.d > n.hw + r + 9 && this.w.trailDistance(x, z, r + 4) > r + 3.5;
  }
  /** the most level free place in a cell, or null when the forest or the shrine is there */
  private level(r: Rand, x0: number, z0: number): { x: number; z: number } | null {
    let best: { x: number; z: number } | null = null, low = 0.34;
    for (let k = 0; k < 16; k++) { const x = x0 + (0.12 + r() * 0.76) * CELL, z = z0 + (0.12 + r() * 0.76) * CELL; if (!this.free(x, z, 9)) continue; const s = Math.hypot(...this.grad(x, z, 14)); if (s < low) { low = s; best = { x, z }; } }
    return best;
  }
  private grad(x: number, z: number, e = 6): [number, number] { const h = this.w.terrainAt; return [(h(x + e, z) - h(x - e, z)) / (2 * e), (h(x, z + e) - h(x, z - e)) / (2 * e)]; }
  /** highest and lowest ground under a rectangle */
  private span(x: number, z: number, w: number, d: number, yaw: number): [number, number] {
    const c = Math.cos(yaw), s = Math.sin(yaw); let hi = -1e9, lo = 1e9;
    for (let i = -2; i <= 2; i++) for (let j = -1; j <= 1; j++) { const a = (i / 4) * w, b = (j / 2) * d, y = this.w.terrainAt(x + a * c + b * s, z - a * s + b * c); hi = Math.max(hi, y); lo = Math.min(lo, y); }
    return [hi, lo];
  }
  private floor(x: number, z: number, hx: number, hz: number, yaw: number, y: number): void { const f: Floor = { x, z, c: Math.cos(yaw), s: Math.sin(yaw), hx, hz, y }; this.cells(x, z, Math.hypot(hx, hz), (k) => { const a = this.floors.get(k); if (a) a.push(f); else this.floors.set(k, [f]); }); }
  /** height of a platform, step or terrace at (x, z), or -Infinity */
  walkAt = (x: number, z: number): number => {
    let y = -Infinity; const a = this.floors.get(Math.floor(x / 16) * 4096 + Math.floor(z / 16)); if (!a) return y;
    for (const f of a) { const dx = x - f.x, dz = z - f.z; if (f.y > y && Math.abs(dx * f.c - dz * f.s) < f.hx && Math.abs(dx * f.s + dz * f.c) < f.hz) y = f.y; }
    return y;
  };

  // ---------- pieces ----------
  /** next name of a shuffled deck, so that the same building does not come up twice in a row */
  private draw(key: string, names: DesignName[], r: Rand): DesignName { let d = this.decks.get(key); if (!d?.length) { d = names.slice(); for (let i = d.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [d[i], d[j]] = [d[j], d[i]]; } this.decks.set(key, d); } return d.pop()!; }

  /** a plot with its building in every era, on one stone-fronted platform. `at(w, d)` says where the middle goes once the size is known. */
  private building(d: Draft, size: keyof typeof PLOTS, at: (w: number, dp: number) => { x: number; z: number; yaw: number }, only?: DesignName): boolean {
    const { r } = d, seed = Math.floor(r() * 1e9), names = PLOTS[size].map((p, e) => only && e === 1 ? only : this.draw(size + e, p, r)), k = 0.88 + r() * 0.26;
    if (r() < 0.45) names[2] = names[1]; if (r() < 0.2 && names[1] !== 'chaya') names[0] = names[1];                // some houses simply stay
    const old = names[2], fate = r(), kinds: (DesignName | null)[] = [...names, fate < 0.6 ? 'ruin' : fate < 0.86 ? old : null];
    const built = kinds.map((n) => { if (!n) return null; const id = Object.keys(DESIGNS).indexOf(n), make = (far: boolean): { s: Shape; f: ReturnType<(typeof DESIGNS)['kura']> } => { const s = new Shape(mulberry32(seed + id * 31), far); return { s, f: DESIGNS[n](s) }; }; return { n, near: make(false), far: make(true), k }; });
    let W = 0, D = 0; for (const b of built) if (b && b.n !== 'ruin') { W = Math.max(W, b.near.f.w * k); D = Math.max(D, b.near.f.d * k); }
    for (const b of built) if (b?.n === 'ruin') b.k = Math.min(1.1, W / b.near.f.w, D / b.near.f.d);                      // the ruin is what is left of these houses, so it fits their ground
    const w = W + 1.5, dp = D + 2.2, p = at(w, dp), c = Math.cos(p.yaw), s = Math.sin(p.yaw), q = (a: number, b: number): [number, number] => [p.x + a * c + b * s, p.z - a * s + b * c];
    if (!this.free(p.x, p.z, Math.min(w, dp) / 2 + 0.5) || !this.free(...q(-w / 2 + 1.5, 0), 2) || !this.free(...q(w / 2 - 1.5, 0), 2)) return false;
    const [hi, lo] = this.span(p.x, p.z, w, dp, p.yaw); if (hi - lo > 1.8) return false;
    const y = hi + 0.07, base = new Shape(r), st = pick(r, TONES.STONE);
    base.box(L.stone, st, w, y - lo + 0.5, dp, 0, lo - 0.5 - y, 0); base.face(L.earth, [0.66, 0.55, 0.42], [0, 1, 0], [[-w / 2 + 0.35, 0.012, dp / 2 - 0.35], [w / 2 - 0.35, 0.012, dp / 2 - 0.35], [w / 2 - 0.35, 0.012, -dp / 2 + 0.35], [-w / 2 + 0.35, 0.012, -dp / 2 + 0.35]]);
    this.floor(p.x, p.z, w / 2, dp / 2, p.yaw, y);
    // steps down to the lane
    const door = q(0, dp / 2 + 0.8), drop = y - this.w.terrainAt(...door), steps = drop > 0.3 ? Math.min(9, Math.ceil(drop / 0.22) - 1) : 0;
    for (let i = 1; i <= steps; i++) { const h = drop * (1 - i / (steps + 1)), z = dp / 2 + (i - 0.5) * 0.34, f = q(0, z); base.box(L.stone, shade(st, 1.08), 2, h + 0.5, 0.36, 0, h - drop - 0.5, z); this.floor(...f, 1, 0.19, p.yaw, y - drop + h); }
    base.into(d.near[4], p.x, y, p.z, p.yaw); const rough = new Shape(r, true); rough.box(L.stone, st, w, y - lo + 0.5, dp, 0, lo - 0.5 - y, 0); rough.into(d.far[4], p.x, y, p.z, p.yaw);
    built.forEach((b, e) => {
      if (!b) { for (let i = 0; i < 5; i++) this.bush(d, ...q((r() - 0.5) * w * 0.8, (r() - 0.5) * dp * 0.8), 0.9, y, 8); return; }
      const worn: C3 = e === RUINED && b.n !== 'ruin' ? [0.74, 0.8, 0.64] : [1, 1, 1], mid = q(0, -0.35), f = b.near.f;
      b.near.s.into(d.near[e], mid[0], y, mid[1], p.yaw, b.k, worn); b.far.s.into(d.far[e], mid[0], y, mid[1], p.yaw, b.k, worn);
      this.w.colliders.addObb(mid[0], mid[1], f.w * b.k / 2, f.d * b.k / 2, p.yaw, 1 << e, y + f.h * b.k); this.stats.buildings++; this.stats.designs.add(b.n);
      if (e === 1 && f.smoke && r() < 0.5) { const a = q(f.smoke[0] * k, f.smoke[2] * k - 0.35); this.hearths.push(a[0], y + f.smoke[1] * k, a[1]); }
    });
    this.footprints.push([p.x, p.z, w, dp, p.yaw, y, names[2] === "shopfront" ? 1 : 0]);   // 7th value: 1 where Meiji has a shopfront (screenshots, checks)
    this.take(p.x, p.z, Math.min(w, dp) / 2 + 0.6); for (const e of [-1, 1]) this.take(...q(e * (w / 2 - 1.6), 0), 2.4); this.yards.push({ x: p.x, z: p.z, r: Math.max(w, dp) * 0.5 + 4, k: 0.8 });
    return true;
  }

  /** something small; `radius` > 0 also blocks the way */
  private prop(d: Draft, name: PropName, x: number, z: number, yaw: number, mask = ALL, radius = 0, y = this.w.terrainAt(x, z)): void {
    const seed = Math.floor(d.r() * 1e9), make = (far: boolean): Shape => { const s = new Shape(mulberry32(seed), far); PROPS[name](s); return s; }, s = make(false), big = name === 'tower' || name === 'haystack' || name === 'hokora', f = big ? make(true) : null;
    for (const e of mask === ALL ? [4] : ERAS) if (e === 4 || mask & (1 << e)) { s.into(d.near[e], x, y, z, yaw); f?.into(d.far[e], x, y, z, yaw); }
    if (radius) { this.w.colliders.addCircle(x, z, radius, mask); this.take(x, z, radius + 0.4); }
  }
  private tryProp(d: Draft, name: PropName, x: number, z: number, yaw: number, mask: number, radius: number): boolean { if (!this.free(x, z, radius + 0.2)) return false; this.prop(d, name, x, z, yaw, mask, radius); return true; }
  private bush(d: Draft, x: number, z: number, k: number, y = this.w.terrainAt(x, z), mask = ALL): void { const s = new Shape(d.r); PROPS.bush(s); for (const e of mask === ALL ? [4] : ERAS) if (e === 4 || mask & (1 << e)) s.into(d.near[e], x, y - 0.12, z, d.r() * 6.28, k); }
  private bushes(d: Draft, n: number, rad: number): void { for (let i = 0; i < n; i++) { const a = d.r() * 6.283, q = rad * (0.35 + 0.65 * d.r()), x = d.x + Math.cos(a) * q, z = d.z + Math.sin(a) * q; if (this.free(x, z, 1.2)) { this.bush(d, x, z, 0.8 + d.r() * 0.7); this.take(x, z, 0.8); } } }

  private tree(d: Draft, kind: TreeKind, x: number, z: number, s: number): boolean {
    if (!this.free(x, z, 1.6 * s)) return false;
    const { r } = d, y = this.w.terrainAt(x, z) - 0.15, near = new Shape(r), far = new Shape(r, true), look = LEAFAGE[kind], tint = hex(pick(r, look.colors)), bark = kind === 'pine' ? hex(0x6b4632) : kind === 'cherry' ? hex(0x4d3c36) : pick(r, TONES.DARK), H = (kind === 'ginkgo' ? 5.2 : kind === 'pine' ? 5.6 : 3.4) * s, th = (kind === 'ginkgo' ? 0.19 : 0.16) * s;
    const crowns: [number, number, number, number, number][] = [], lean = (r() - 0.5) * 0.9 * s, lz = (r() - 0.5) * 0.9 * s, top: V3 = [lean, H, lz], mid: V3 = [lean * (kind === 'pine' ? -0.5 : 0.25), H * 0.5, lz * 0.3];
    for (const t of [near, far]) { t.limb(L.wood, bark, [0, -0.25, 0], [mid[0] * 0.15, 0.35 * s, mid[2] * 0.15], th * 1.5, th); t.limb(L.wood, bark, [mid[0] * 0.15, 0.35 * s, mid[2] * 0.15], mid, th, th * 0.8); t.limb(L.wood, bark, mid, top, th * 0.8, th * 0.5); }
    const n = kind === 'pine' ? 5 : 5, spin = r() * 6;
    for (let i = 0; i < n; i++) {
      const a = spin + (i / n) * 6.283 * (kind === 'pine' ? 1.6 : 1), t = kind === 'pine' ? 0.45 + 0.55 * (i / (n - 1)) : 0.62 + 0.3 * r(), reach = (kind === 'ginkgo' ? 0.9 : kind === 'pine' ? 2.1 * (1.15 - 0.75 * (i / (n - 1))) : 1.75) * s * (0.8 + r() * 0.4), from: V3 = [top[0] * t, H * t, top[2] * t], to: V3 = [from[0] + Math.cos(a) * reach, from[1] + (kind === 'ginkgo' ? 1.2 : kind === 'pine' ? 0.1 : 0.85) * s, from[2] + Math.sin(a) * reach], q = (kind === 'pine' ? 1.25 : 1.35) * s * (0.8 + r() * 0.35);
      near.limb(L.wood, bark, from, to, th * 0.42, th * 0.2, 4); crowns.push([...to, q, kind === 'pine' ? q * 0.36 : q * 0.8]);
    }
    crowns.push([top[0], H + (kind === 'ginkgo' ? 2.2 : kind === 'pine' ? 0.2 : 1) * s, top[2], 1.5 * s * (kind === 'pine' ? 0.7 : 1), (kind === 'ginkgo' ? 2.2 : kind === 'pine' ? 0.5 : 1.25) * s]);
    for (const [cx, cy, cz, q, h] of crowns) {
      const shadeK = 0.86 + r() * 0.28, c: C3 = [tint[0] * shadeK, tint[1] * shadeK, tint[2] * shadeK];
      near.blob(L.leaf, shade(c, 0.62), cx, cy, cz, q * 0.74, h * 0.74, q * 0.74, 7, 3); far.blob(L.leaf, shade(c, 0.95), cx, cy, cz, q, h, q, 6, 3);
      this.leaves(d.cards, r, look.cell, c, x + cx, y + cy, z + cz, q, h, kind === 'pine' ? 16 : 24);
    }
    if (kind === 'persimmon') for (let i = 0; i < 16; i++) { const [cx, cy, cz, q, h] = crowns[Math.floor(r() * crowns.length)], a = r() * 6.283; near.blob(L.plaster, [1.5, 0.42, 0.06], cx + Math.cos(a) * q * 0.95, cy - h * 0.2 + r() * h * 0.5, cz + Math.sin(a) * q * 0.95, 0.1, 0.1, 0.1, 5, 2); }
    near.into(d.near[4], x, y, z); far.into(d.far[4], x, y, z); this.w.colliders.addCircle(x, z, 0.3 * s); this.take(x, z, 1.7 * s); this.stats.trees++;
    return true;
  }
  private trees(d: Draft, kinds: readonly TreeKind[], n: number, rad: number): void { for (let i = 0, t = 0; i < n && t < n * 5; t++) { const a = d.r() * 6.283, q = rad * Math.sqrt(0.12 + 0.88 * d.r()); if (this.tree(d, pick(d.r, kinds), d.x + Math.cos(a) * q, d.z + Math.sin(a) * q, 0.8 + d.r() * 0.7)) i++; } }
  /** sprays of leaves around a ball (flat cards, lit like the ball they sit on) */
  private leaves(o: Cards, r: Rand, cell: number, c: C3, x: number, y: number, z: number, q: number, h: number, n: number): void {
    for (let i = 0; i < n; i++) {
      const a = r() * 6.283, e = Math.asin(r() * 1.45 - 0.5), nx = Math.cos(a) * Math.cos(e), ny = Math.sin(e), nz = Math.sin(a) * Math.cos(e), px = x + nx * q * 0.82, py = y + ny * h * 0.82, pz = z + nz * q * 0.82, k = q * (0.5 + r() * 0.25), t = r() * 6.283, tilt = 0.5 + r() * 0.5;
      // a card roughly facing outwards, turned and tilted at random
      const ux = -nz * Math.cos(t) + nx * ny * Math.sin(t), uy = -Math.sin(t) * tilt, uz = nx * Math.cos(t) + nz * ny * Math.sin(t), vx = ny * uz - nz * uy + nx * (1 - tilt), vy = nz * ux - nx * uz + ny * (1 - tilt), vz = nx * uy - ny * ux + nz * (1 - tilt), b = o.pos.length / 3, u0 = (cell % 2) * 0.5, v0 = Math.floor(cell / 2) * 0.5, l = (0.78 + r() * 0.5) * (0.8 + 0.3 * ny);
      for (const [s, w] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) { o.pos.push(px + (ux * s + vx * w) * k, py + (uy * s + vy * w) * k, pz + (uz * s + vz * w) * k); o.nrm.push(nx, ny * 0.8 + 0.35, nz); o.uv.push(u0 + (s + 1) * 0.25, v0 + (w + 1) * 0.25); o.col.push(c[0] * l, c[1] * l, c[2] * l); }
      o.idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
  }

  /** a way trodden into the ground (asphalt today), lying just above it */
  private lane(d: Draft, pts: [number, number][], width: number): void {
    const s: Shape[] = [new Shape(d.r), new Shape(d.r), new Shape(d.r), new Shape(d.r)], n = pts.length;
    for (let i = 0; i < n; i++) if (i % 2 === 0) this.yards.push({ x: pts[i][0], z: pts[i][1], r: width * 1.5 + 1.2, k: 0.9 * Math.sin(Math.PI * (i + 0.5) / n) ** 0.5 });
    const edge = (i: number, e: number, wide: number): V3 => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], tx = b[0] - a[0], tz = b[1] - a[1], l = Math.hypot(tx, tz) || 1, q = e * wide * (0.25 + 0.75 * Math.min(1, 4 * Math.min(i, n - 1 - i) / n)) * (0.85 + 0.3 * vnoise(i * 0.6, e * 3)) / 2, x = pts[i][0] - tz / l * q, z = pts[i][1] + tx / l * q; return [x, this.w.terrainAt(x, z) + 0.075, z]; };
    const look: [Layer, C3, number][] = [[L.earth, [0.17, 0.17, 0.18], 1.25], [L.earth, [0.52, 0.41, 0.28], 1], [L.earth, [0.42, 0.42, 0.26], 0.9], [L.earth, [0.36, 0.34, 0.32], 1.15]];  // 3: Meiji cobbles
    for (let i = 0; i + 1 < n; i++) look.forEach(([l, c, k], j) => { const K = k * width; for (const [p, q] of [[-1, 0], [0, 1]]) s[j].face(l, c, [0, 1, 0], [edge(i, p, K), edge(i, q, K), edge(i + 1, q, K), edge(i + 1, p, K)]); });
    for (const [e, j] of [[0, 0], [1, 1], [2, 3], [3, 2]]) { s[j].into(d.near[e], 0, 0, 0); s[j].into(d.far[e], 0, 0, 0); }
  }
  private line(d: Draft, half: number): [number, number][] {
    const [gx, gz] = this.grad(d.x, d.z, 12), g = Math.hypot(gx, gz), a0 = g > 0.02 ? Math.atan2(gx, -gz) : d.r() * 6.283, bend = (d.r() - 0.5) * 0.028, out: [number, number][] = [];       // along the slope, gently curved
    for (let t = -half; t <= half; t += 2.5) { const a = a0 + bend * t * 0.5; out.push([d.x + Math.cos(a) * t, d.z + Math.sin(a) * t]); }
    return out;
  }

  /** level terraces with stone fronts, one or more crops, worked differently in each era */
  private terraces(d: Draft, x: number, z: number, cols: number, rows: number, crops: readonly Crop[]): number {
    const { r } = d, [gx, gz] = this.grad(x, z, 14), yaw = Math.atan2(-gx, -gz) + (Math.hypot(gx, gz) < 0.02 ? r() * 6 : 0), c = Math.cos(yaw), s = Math.sin(yaw), W = 8 + r() * 4, D = 4.6 + r() * 1.8; let made = 0;
    const first = Math.floor(r() * crops.length);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      if (r() < 0.1) continue;                                                             // a gap in the field
      const a = (i - (cols - 1) / 2) * W + (j % 2) * W * 0.22, b = (j - (rows - 1) / 2) * D, px = x + a * c + b * s, pz = z - a * s + b * c, w = W * (0.9 + r() * 0.09), dp = D * 0.97, [hi, lo] = this.span(px, pz, w, dp, yaw);
      if (hi - lo > 1.05 || !this.free(px - c * w * 0.25, pz + s * w * 0.25, dp * 0.52) || !this.free(px + c * w * 0.25, pz - s * w * 0.25, dp * 0.52)) continue;
      const y = hi + 0.06, st = pick(r, TONES.STONE), all = new Shape(r), grass: C3 = [0.62 + r() * 0.2, 0.72, 0.34];
      all.box(L.stone, st, w, y - lo + 0.45, dp, 0, lo - 0.45 - y, 0); for (const e of [-1, 1]) { all.box(L.leaf, grass, w, 0.17, 0.42, 0, 0, e * (dp / 2 - 0.2)); all.box(L.leaf, grass, 0.42, 0.17, dp - 0.8, e * (w / 2 - 0.2), 0, 0); }
      all.into(d.near[4], px, y, pz, yaw); const rough = new Shape(r, true); rough.box(L.stone, st, w, y - lo + 0.45, dp, 0, lo - 0.45 - y, 0); rough.into(d.far[4], px, y, pz, yaw); this.floor(px, pz, w / 2, dp / 2, yaw, y);
      for (const e of ERAS) { const crop = e === RUINED ? 'wild' : crops[(first + made + e) % crops.length], n = new Shape(mulberry32(made * 7 + e)), f = new Shape(mulberry32(made * 7 + e), true); sow(n, crop, w - 0.7, dp - 0.7); sow(f, crop, w - 0.7, dp - 0.7); n.into(d.near[e], px, y, pz, yaw); f.into(d.far[e], px, y, pz, yaw); }
      made++; this.stats.plots++;
    }
    if (made) for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) { const a = i * cols * W * 0.33, b = j * rows * D * 0.33; this.take(x + a * c + b * s, z - a * s + b * c, Math.min(cols * W, rows * D) * 0.2); }
    return made;
  }

  // ---------- places ----------
  private hamlet(d: Draft, n: number): void {
    const { r } = d, pts = this.line(d, 20 + n * 5), sizes = ['big', 'mid', 'small', 'big', 'mid', 'public', 'store', 'big'] as const; let k = Math.floor(r() * 3), made = 0;
    this.lane(d, pts, 2.4 + r() * 0.8);
    for (const side of [-1, 1]) for (let t = 4 + Math.floor(r() * 4), tries = 0; t < pts.length - 3 && made < n + 1 && tries < 14; tries++) {
      const size = sizes[k % sizes.length], set = 1.6 + r() * 3.4, turn = (r() - 0.5) * 0.3; let w = 8;
      const ok = this.building(d, size, (wd, dp) => { w = wd; const i = Math.min(pts.length - 2, t + Math.round(wd / 5)), [ax, az] = pts[i], [bx, bz] = pts[i + 1], l = Math.hypot(bx - ax, bz - az), nx = -(bz - az) / l * side, nz = (bx - ax) / l * side, off = 1.7 + set + dp / 2; return { x: ax + nx * off, z: az + nz * off, yaw: Math.atan2(-nx, -nz) + turn }; });
      if (ok) { made++; k++; t += Math.ceil((w + 2 + r() * 5) / 2.5); } else { t += 2; if (tries % 3 === 2) k++; }
    }
    const along = (t: number, off: number): [number, number] => { const i = Math.max(1, Math.min(pts.length - 2, Math.round(t * pts.length))), [ax, az] = pts[i], [bx, bz] = pts[i + 1], l = Math.hypot(bx - ax, bz - az); return [ax - (bz - az) / l * off, az + (bx - ax) / l * off]; };
    const things: [PropName, number, number][] = [['well', ALL, 1], ['jizo', ALL, 1], ['woodpile', 0b0110, 1.3], ['cart', 0b0110, 1.2], ['laundry', 0b0111, 0.4], ['hokora', ALL, 1.2], ['truck', 0b0001, 1.2], ['haystack', 0b0110, 1.2], ['stones', ALL, 0.9], ['rack', 0b0110, 1], ['lanternPost', 0b0110, 0.3], ['lanternPost', 0b0110, 0.3], ['lanternPost', 0b0110, 0.3]];
    for (let i = 0, j = Math.floor(r() * things.length); i < 9; i++, j += 3) { const [name, mask, rad] = things[j % things.length]; for (let q = 0; q < 5; q++) { const side = r() < 0.5 ? -1 : 1, p = along(0.1 + r() * 0.8, side * (2.6 + rad + r() * 5)), [lx, lz] = along(0.5, 0); if (this.tryProp(d, name, ...p, Math.atan2(lx - p[0], lz - p[1]) * (name === 'truck' ? 0 : 1) + (name === 'truck' ? Math.atan2(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]) : 0), mask, rad)) break; } }
    // wires along the lane today, leaning poles later
    const wire = new Shape(r), tops: V3[] = []; for (let i = 0; i < 4; i++) { const p = along(0.06 + i * 0.29, 2.5), y = this.w.terrainAt(...p); if (!this.free(...p, 0.4)) continue; this.prop(d, 'pole', ...p, Math.atan2(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]), 0b1001, 0.2); tops.push([p[0], y + 8, p[1]]); }
    for (let i = 0; i + 1 < tops.length; i++) for (const o of [-0.8, 0.8]) for (let q = 0; q < 5; q++) { const at = (f: number): V3 => [0, 1, 2].map((a) => tops[i][a] + (tops[i + 1][a] - tops[i][a]) * f + (a === 1 ? -0.9 * 4 * f * (1 - f) : 0) + (a === 0 ? -o * (pts[1][1] - pts[0][1]) / 2.5 : a === 2 ? o * (pts[1][0] - pts[0][0]) / 2.5 : 0)) as V3; wire.beam(L.metal, [0.1, 0.1, 0.1], at(q / 5), at((q + 1) / 5), 0.03); }
    wire.into(d.near[0], 0, 0, 0);
    this.trees(d, pick(r, [['persimmon', 'broad', 'maple'], ['cherry', 'pine', 'broad'], ['ginkgo', 'maple', 'pine'], ['broad', 'persimmon', 'cherry']] as const), 5 + Math.floor(r() * 4), 34);
    this.field(d, 42, 2, 3); this.bushes(d, 14, 32);
  }
  /** terraces on the most open side, `rad` metres from the middle */
  private field(d: Draft, rad: number, cols: number, rows: number, crops: readonly Crop[] = pick(d.r, [['paddy', 'ripe', 'rice'], ['ripe', 'greens', 'soil'], ['rice', 'paddy', 'greens', 'ripe'], ['soil', 'tea', 'greens']] as const)): void {
    const a0 = d.r() * 6.283; for (let i = 0; i < 8; i++) { const a = a0 + i * 0.785, x = d.x + Math.cos(a) * rad, z = d.z + Math.sin(a) * rad; if (!this.free(x, z, 7)) continue; if (this.terraces(d, x, z, cols, rows, crops) > 1) { if (d.r() < 0.6) this.prop(d, 'scarecrow', x, z, d.r() * 6, 0b0110, 0, this.ground(x, z)); return; } }
  }
  private ground(x: number, z: number): number { return Math.max(this.w.terrainAt(x, z), this.walkAt(x, z)); }
  private farm(d: Draft): void {
    const { r } = d, [gx, gz] = this.grad(d.x, d.z, 12), yaw = Math.hypot(gx, gz) > 0.02 ? Math.atan2(-gx, -gz) : r() * 6.28, c = Math.cos(yaw), s = Math.sin(yaw), at = (a: number, b: number): [number, number] => [d.x + a * c + b * s, d.z - a * s + b * c];
    this.building(d, 'big', () => ({ x: d.x, z: d.z, yaw: yaw + (r() - 0.5) * 0.3 })); const e = r() < 0.5 ? -1 : 1;
    this.building(d, 'store', (w) => { const p = at(e * (w / 2 + 9.5), 2 + r() * 3); return { x: p[0], z: p[1], yaw: yaw - e * (0.5 + r()) }; }); this.building(d, 'small', (w) => { const p = at(-e * (w / 2 + 10), 1 + r() * 5); return { x: p[0], z: p[1], yaw: yaw + e * (0.4 + r()) }; });
    const path: [number, number][] = []; for (let t = 0; t <= 26; t += 2.5) path.push(at(Math.sin(t * 0.12) * 2.4 * e, 8.5 + t)); this.lane(d, path, 1.8);
    for (const [n, a, b, m, q] of [['well', -e * 4, 10, ALL, 1], ['haystack', e * 9, 12, 0b0110, 1.2], ['haystack', e * 12, 14.5, 0b0110, 1.2], ['rack', -e * 11, 15, 0b0110, 1], ['cart', e * 4, 11, 0b0110, 1.2], ['truck', e * 5, 12, 1, 1.4], ['laundry', -e * 8, 9, 0b0111, 0.5]] as const) this.tryProp(d, n, ...at(a + r() * 1.5, b + r() * 1.5), yaw + (r() - 0.5) * 0.9, m, q);
    this.field(d, 33, 3, 3 + Math.floor(r() * 2)); this.field(d, 37, 2, 4); this.trees(d, pick(r, [['persimmon', 'pine'], ['broad', 'ginkgo'], ['persimmon', 'maple', 'cherry']] as const), 4 + Math.floor(r() * 3), 30); this.bushes(d, 10, 28);
  }
  private tea(d: Draft): void { this.terraces(d, d.x, d.z, 3, 5, ['tea']); const [gx, gz] = this.grad(d.x, d.z), g = Math.hypot(gx, gz) || 1; this.building(d, 'small', () => ({ x: d.x + gx / g * 27, z: d.z + gz / g * 27, yaw: Math.atan2(-gx, -gz) })); this.building(d, 'mid', () => ({ x: d.x - gx / g * 30, z: d.z - gz / g * 30, yaw: Math.atan2(gx, gz) })); this.trees(d, ['pine', 'broad'], 4, 34); this.bushes(d, 9, 34); }
  private shrine(d: Draft): void { const { r } = d; this.prop(d, 'hokora', d.x, d.z, r() * 6.28, ALL, 1.3); for (let i = 0; i < 3; i++) { const a = r() * 6.28; this.tryProp(d, 'stones', d.x + Math.cos(a) * 6, d.z + Math.sin(a) * 6, r() * 6, ALL, 1.2); } this.tryProp(d, 'jizo', d.x + 5, d.z + 5, r() * 6.28, ALL, 1.2); this.trees(d, r() < 0.5 ? ['ginkgo'] : ['maple'], 2, 8); this.trees(d, ['maple', 'ginkgo', 'pine'], 9, 26); this.building(d, 'mid', () => ({ x: d.x + (r() - 0.5) * 50, z: d.z + 24, yaw: r() * 6.28 })); this.bushes(d, 14, 22); }
  /** between the places: drifts of pampas grass, a boulder, a few bushes, a tree on its own */
  private wilds(d: Draft, x0: number, z0: number): void {
    const { r } = d, spot = (): [number, number] => [x0 + r() * CELL, z0 + r() * CELL], inCell = (): boolean => this.footprints.some(([x, z]) => x > x0 && x < x0 + CELL && z > z0 && z < z0 + CELL);
    // on the steeper land, where no village fits, at least a hut with its front to the view
    if (!inCell()) for (let i = 0, n = 0; i < 40 && n < 2; i++) { const [x, z] = spot(); if (!this.free(x, z, 5)) continue; const [gx, gz] = this.grad(x, z); if (Math.hypot(gx, gz) < 0.3 && this.building(d, 'small', () => ({ x, z, yaw: Math.atan2(-gx, -gz) + (r() - 0.5) * 0.4 }))) { n++; this.bush(d, x + 6, z + 2, 0.8); } }
    for (let i = 0; i < 3; i++) { const p = spot(), n = 1 + Math.floor(r() * 4); if (i === 0 && r() < 0.6) this.tree(d, pick(r, ['broad', 'pine', 'persimmon', 'cherry', 'maple'] as const), ...p, 0.9 + r() * 0.8); else if (r() < 0.35) this.tryProp(d, 'stones', ...p, r() * 6, ALL, 1.2); for (let k = 0; k < n; k++) { const x = p[0] + (r() - 0.5) * 9, z = p[1] + (r() - 0.5) * 9; if (this.free(x, z, 1.2)) { this.bush(d, x, z, 0.5 + r() * 0.8); this.take(x, z, 0.7); } } }
    for (let i = 0; i < 7; i++) { const p = spot(), c = hex(pick(r, [0xcdbb84, 0xb7a866, 0x93a05a, 0xd8c79a])), n = 7 + Math.floor(r() * 9), long = 2 + r() * 4; for (let k = 0; k < n; k++) { const a = r() * 6.283, q = Math.sqrt(r()), x = p[0] + Math.cos(a) * q * long * 1.7, z = p[1] + Math.sin(a) * q * long; if (this.free(x, z, 0.3)) this.tuft(d.cards, r, c, x, this.w.terrainAt(x, z) - 0.06, z, 0.65 + r() * 0.5); } }
  }
  /** one clump of tall grass with its silvery plumes: three crossed cards */
  private tuft(o: Cards, r: Rand, c: C3, x: number, y: number, z: number, k: number): void {
    const t = r() * 3.14, l = 0.8 + r() * 0.45; for (let i = 0; i < 3; i++) { const a = t + i * 1.047, dx = Math.cos(a) * k * 0.8, dz = Math.sin(a) * k * 0.8, b = o.pos.length / 3; for (const [s, h] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { o.pos.push(x + dx * s, y + h * k * 1.6, z + dz * s); o.nrm.push(0, 1, 0); o.uv.push(0.5 + (s + 1) * 0.25, 0.5 + h * 0.5); const v = l * (0.6 + 0.5 * h); o.col.push(c[0] * v, c[1] * v, c[2] * v); } o.idx.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  }
  private grove(d: Draft): void { const { r } = d; this.trees(d, pick(r, [['maple'], ['ginkgo', 'maple'], ['cherry', 'broad'], ['pine', 'maple']] as const), 13, 30); for (let i = 0; i < 4; i++) { const a = r() * 6.28, q = 5 + r() * 18; this.tryProp(d, 'stones', d.x + Math.cos(a) * q, d.z + Math.sin(a) * q, r() * 6, ALL, 1.2); } this.building(d, 'small', () => ({ x: d.x, z: d.z, yaw: r() * 6.28 })); this.bushes(d, 16, 28); }
  private teahouse(d: Draft): void { const { r } = d, yaw = r() * 6.28; this.building(d, 'mid', () => ({ x: d.x, z: d.z, yaw }), 'chaya'); const pts = this.line({ ...d, x: d.x + Math.sin(yaw) * 8.5, z: d.z + Math.cos(yaw) * 8.5 }, 24); this.lane(d, pts, 2.2); this.building(d, 'mid', () => ({ x: d.x + Math.cos(yaw) * 17, z: d.z - Math.sin(yaw) * 17, yaw: yaw + 0.4 })); this.tryProp(d, 'cart', d.x + Math.sin(yaw) * 13, d.z + Math.cos(yaw) * 13, yaw, 0b0110, 1.2); this.tryProp(d, 'jizo', pts[2][0], pts[2][1] + 3, yaw, ALL, 1.2); this.trees(d, ['maple', 'maple', 'pine', 'cherry'], 9, 26); this.field(d, 34, 2, 3); this.bushes(d, 12, 24); }
  private bambooGrove(d: Draft): void {
    const { r } = d; this.bamboo ??= { geo: bambooClumpGeometry(mulberry32(61), 6), mat: new THREE.MeshStandardMaterial({ color: 0x95a37c, map: bambooTexture(), roughness: 0.7, vertexColors: true, side: THREE.DoubleSide, alphaTest: 0.42, alphaToCoverage: true }) };
    this.building(d, 'small', () => ({ x: d.x, z: d.z, yaw: r() * 6.28 })); const spots: [number, number][] = []; for (let i = 0; i < 90 && spots.length < 34; i++) { const a = r() * 6.283, q = 8 + 24 * Math.sqrt(r()), x = d.x + Math.cos(a) * q, z = d.z + Math.sin(a) * q * 0.7; if (this.free(x, z, 1.1)) { spots.push([x, z]); this.take(x, z, 0.8); this.w.colliders.addCircle(x, z, 0.8); } }
    if (spots.length) { const m = new THREE.InstancedMesh(this.bamboo.geo, this.bamboo.mat, spots.length), o = new THREE.Object3D(); spots.forEach(([x, z], i) => { const k = 0.8 + r() * 0.45; o.position.set(x, this.w.terrainAt(x, z) - 0.15, z); o.rotation.y = r() * 6.28; o.scale.set(k, k * (0.85 + r() * 0.4), k); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.computeBoundingSphere(); m.name = 'country-bamboo'; m.castShadow = m.receiveShadow = true; this.group.add(m); }
    this.trees(d, ['maple', 'broad'], 4, 36); this.bushes(d, 10, 32);
  }

  // ---------- output ----------
  private finish(d: Draft): void {
    const near = new THREE.Group(), far = new THREE.Group(), put = (g: THREE.Group, b: Baked, e: number, shadow: boolean): void => {
      if (!b.idx.length) return; const m = new THREE.Mesh(bakedGeometry(b), this.mats[e]); m.name = 'countryside'; m.userData.ownDetail = true; m.castShadow = shadow; m.receiveShadow = true; g.add(m); if (shadow) this.stats.triangles += b.idx.length / 3; if (e < 4) this.props.push({ obj: m, mask: 1 << e });
    };
    d.near.forEach((b, e) => put(near, b, e, true)); d.far.forEach((b, e) => put(far, b, e, false));
    const c = d.cards; if (c.idx.length) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(c.pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(c.nrm.map((v) => Math.max(-127, Math.min(127, v * 127)))), 3, true)); g.setAttribute('uv', new THREE.Float32BufferAttribute(c.uv, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(c.col, 3)); g.setIndex(c.idx); g.computeBoundingSphere(); const m = new THREE.Mesh(g, this.leafMat); m.name = 'country-leaves'; m.castShadow = m.receiveShadow = true; near.add(m); }
    if (!near.children.length) return;
    far.visible = false; this.group.add(near, far); this.sites.push({ x: d.x, z: d.z, near, far }); this.stats.sites++;
  }
  /** trodden earth around the houses and along the lanes: colours the corners of a terrain mesh */
  tread(mesh: THREE.Mesh): void {
    const P = mesh.geometry.attributes.position, col = mesh.geometry.attributes.color, m = new Map<number, typeof this.yards>(); for (const y of this.yards) this.cells(y.x, y.z, y.r, (k) => { const a = m.get(k); if (a) a.push(y); else m.set(k, [y]); });
    for (let i = 0; i < P.count; i++) {
      const x = P.getX(i), z = P.getZ(i), a = m.get(Math.floor(x / 16) * 4096 + Math.floor(z / 16)); if (!a) continue;
      let k = 0; for (const y of a) k = Math.max(k, y.k * (1 - smooth(y.r * 0.55, y.r, Math.hypot(x - y.x, z - y.z)))); if (k > 0) col.setXYZ(i, col.getX(i) * (1 + 0.36 * k), col.getY(i) * (1 - 0.04 * k), col.getZ(i) * (1 - 0.1 * k));
    }
  }
  /** near or simple copy of each site; `reach`: metres, from the quality tier */
  update(cam: THREE.Vector3, reach: number): void {
    for (const s of this.sites) { const d2 = (s.x - cam.x) ** 2 + (s.z - cam.z) ** 2, near = d2 < (s.near.visible ? reach + 12 : reach) ** 2; if (near !== s.near.visible) { s.near.visible = near; s.far.visible = !near; } }
  }
  dispose(): void { this.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose()); for (const m of [...this.mats, this.leafMat, this.bamboo?.mat]) m?.dispose(); }
}

/** what grows on a terrace: w x d metres, its surface at y 0 */
function sow(s: Shape, crop: Crop | 'wild', w: number, d: number): void {
  const bed = (l: Layer, c: C3, y: number): void => s.face(l, c, [0, 1, 0], [[-w / 2, y, d / 2], [w / 2, y, d / 2], [w / 2, y, -d / 2], [-w / 2, y, -d / 2]]), stand = (l: Layer, c: C3, h: number): void => s.box(l, c, w - 0.3, h, d - 0.3, 0, 0.02, 0);
  if (crop === 'paddy') bed(L.paddy, [1, 1.05, 1.1], 0.06);
  else if (crop === 'rice') stand(L.crop, [1.15, 1.35, 0.8], 0.5);
  else if (crop === 'ripe') stand(L.crop, [2.4, 1.75, 0.8], 0.62);
  else if (crop === 'wild') { stand(L.crop, [1.5, 1.4, 0.75], 0.4 + s.r() * 0.5); if (!s.far) for (let i = 0; i < 3; i++) s.blob(L.leaf, pick(s.r, TONES.LEAF), (s.r() - 0.5) * w * 0.8, 0.1, (s.r() - 0.5) * d * 0.7, 0.8 + s.r(), 0.7 + s.r() * 0.7); }
  else {
    bed(L.rows, [0.72, 0.6, 0.48], 0.04); if (crop === 'soil') return;
    const n = Math.max(2, Math.floor(d / (crop === 'tea' ? 1.5 : 1.1))), c: C3 = crop === 'tea' ? [0.42, 0.62, 0.2] : pick(s.r, [[0.6, 0.86, 0.36], [0.46, 0.66, 0.42], [0.8, 0.9, 0.42]] as C3[]), h = crop === 'tea' ? 0.85 : 0.34, t = crop === 'tea' ? 0.52 : 0.3;
    for (let i = 0; i < n; i++) { const z = ((i + 0.5) / n - 0.5) * d, x = w / 2 - 0.3, P = [[-t, 0.02], [-t * 0.8, h * 0.8], [0, h], [t * 0.8, h * 0.8], [t, 0.02]]; for (let k = 0; k < 4; k++) { const [a, y0] = P[k], [b, y1] = P[k + 1]; s.face(L.leaf, c, [0, 0.6, k < 2 ? -1 : 1], [[-x, y0, z + a], [x, y0, z + a], [x, y1, z + b], [-x, y1, z + b]]); } if (!s.far) for (const e of [-1, 1]) s.face(L.leaf, c, [e, 0, 0], P.map(([a, y]): V3 => [e * x, y, z + a])); }
  }
}

/** sprays of leaves: maple stars, round leaves, pine needles, pampas grass (one quarter of the picture each) */
function foliageMaterial(): THREE.MeshStandardMaterial {
  const S = 512, H = S / 2, cv = document.createElement('canvas'); cv.width = cv.height = S; const c = cv.getContext('2d')!, r = mulberry32(99);
  for (let i = 0; i < 120; i++) { const x = S * 0.75 + (r() - 0.5) * 70, a = (r() - 0.5) * 1.5, l = 110 + r() * 130, v = 130 + r() * 110, x1 = x + Math.sin(a) * l, y1 = H - Math.cos(a) * l; if (x1 < H + 12 || x1 > S - 12) continue; c.strokeStyle = c.fillStyle = `rgb(${v | 0},${v | 0},${v | 0})`; c.lineWidth = 2.2; c.beginPath(); c.moveTo(x, H); c.quadraticCurveTo(x + (x1 - x) * 0.25, H - l * 0.7, x1, y1); c.stroke(); if (i % 6 === 0) { c.save(); c.translate(x1, Math.max(34, y1)); c.rotate(a); c.beginPath(); c.ellipse(0, 0, 6, 26, 0, 0, 6.283); c.fill(); c.restore(); } }      // the last quarter: pampas grass
  for (let cell = 0; cell < 3; cell++) {
    const ox = (cell % 2) * H, oy = S - H - Math.floor(cell / 2) * H, n = cell === 2 ? 150 : cell ? 95 : 64; c.save(); c.beginPath(); c.rect(ox + 2, oy + 2, H - 4, H - 4); c.clip();
    for (let i = 0; i < n; i++) {
      const a = r() * 6.283, q = Math.sqrt(r()) * H * 0.4, x = ox + H / 2 + Math.cos(a) * q, y = oy + H / 2 + Math.sin(a) * q, v = 140 + (i / n) * 90 + r() * 25, t = r() * 6.283; c.fillStyle = c.strokeStyle = `rgb(${v | 0},${v | 0},${v | 0})`; c.beginPath();
      if (cell === 0) { for (let k = 0; k < 14; k++) { const b = t + (k / 14) * 6.283, l = k % 2 ? 6 : 19 + r() * 4; c.lineTo(x + Math.cos(b) * l, y + Math.sin(b) * l); } c.fill(); }
      else if (cell === 1) { c.ellipse(x, y, 12 + r() * 5, 8 + r() * 3, t, 0, 6.283); c.fill(); }
      else { c.lineWidth = 2.6; for (let k = 0; k < 7; k++) { const b = t + (k - 3) * 0.16; c.moveTo(x, y); c.lineTo(x + Math.cos(b) * 34, y + Math.sin(b) * 34); } c.stroke(); }
    }
    c.restore();
  }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const m = new THREE.MeshStandardMaterial({ map: t, vertexColors: true, alphaTest: 0.4, alphaToCoverage: true, side: THREE.DoubleSide, roughness: 0.75 }); m.customProgramCacheKey = () => 'country-leaves';
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = sharedUniforms.uTime; sh.uniforms.uWind = sharedUniforms.uWind;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float uTime; uniform float uWind;').replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed += vec3(sin(uTime * 1.4 + position.x * 1.9 + position.z), 0.35 * sin(uTime * 1.9 + position.z * 2.3), cos(uTime * 1.2 + position.z * 1.7)) * 0.045 * (0.4 + uWind);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <normal_fragment_begin>', THREE.ShaderChunk.normal_fragment_begin.replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = 1.0;'));      // both sides of a spray are lit like the crown it belongs to
  };
  return m;
}
