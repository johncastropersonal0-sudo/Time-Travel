import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GeoBuilder } from '../core/Geo';
import { mulberry32 } from '../core/noise';
import { patchCarp } from '../materials/Flame';
import { ERA_WOOD, type Mats } from '../materials/Materials';
import { patchWeathering } from '../materials/Weathering';
import type { Colliders } from '../core/Colliders';
import { FONT_EN, FONT_JP, textTexture } from './EraProps';
import { buildOtorii } from './Torii';
import { chunked, fernGeometry, grassGeometry, type Item } from './Undergrowth';

type P3 = [number, number, number];
/** half width of the paving, depth of one row of slabs */
const HW = 1.1, ROW = 0.56;
/** the ground is level this far from the middle (the terrain mesh has 2.5 m cells), then eases back into the hillside */
const FLAT = 3.4, BLEND = 4.6, SINK = 0.14;
/** the lookout: a paved terrace above the valley. Local -z looks out over the edge. */
export const DECK = { x: 92.5, z: -184.6, y: 38.8, yaw: Math.PI + 0.1, hx: 4.75, hz: 3.35 };

export interface TrailHost {
  mats: Mats; colliders: Colliders;
  groundAt: (x: number, z: number) => number;
  /** false where nothing may be planted (the main path, inside the garden walls) */
  free: (x: number, z: number) => boolean;
  /** two signposts (at the fork; in the garden, by the way out) and the poles of the carp streamers: `yaw` is where they face / fly */
  signs: { x: number; z: number; yaw: number }[];
  poles: { x: number; z: number; h: number; yaw: number }[];
}

const smooth = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/** one stretch of the path, sampled every half metre */
class Leg {
  readonly pts: THREE.Vector3[]; readonly tan: THREE.Vector3[];
  readonly length: number;
  private x0 = 1e9; private x1 = -1e9; private z0 = 1e9; private z1 = -1e9;
  constructor(through: P3[]) {
    const c = new THREE.CatmullRomCurve3(through.map((p) => new THREE.Vector3(...p)), false, 'centripetal');
    this.length = c.getLength(); const n = Math.ceil(this.length / 0.5);
    this.pts = c.getSpacedPoints(n); this.tan = this.pts.map((_, i) => c.getTangentAt(i / n).setY(0).normalize());
    for (const p of this.pts) { this.x0 = Math.min(this.x0, p.x); this.x1 = Math.max(this.x1, p.x); this.z0 = Math.min(this.z0, p.z); this.z1 = Math.max(this.z1, p.z); }
  }
  /** index of the nearest sample within `r` metres, or -1 */
  near(x: number, z: number, r: number): number {
    if (x < this.x0 - r || x > this.x1 + r || z < this.z0 - r || z > this.z1 + r) return -1;
    let bi = -1, bd = r * r;
    for (let i = 0; i < this.pts.length; i++) { const p = this.pts[i], d = (x - p.x) ** 2 + (z - p.z) ** 2; if (d < bd) { bd = d; bi = i; } }
    return bi;
  }
  /** point `s` metres along, `lat` metres to the right */
  at(s: number, lat = 0): { x: number; y: number; z: number; yaw: number } {
    const i = Math.min(this.pts.length - 1, Math.max(0, Math.round((s / this.length) * (this.pts.length - 1)))), p = this.pts[i], t = this.tan[i];
    return { x: p.x - t.z * lat, y: p.y, z: p.z + t.x * lat, yaw: Math.atan2(t.x, t.z) };
  }
}

/**
 * The side path (FICTIONAL, like the garden): it leaves the main path between the first stairs and the Senbon gates, reaches the koi
 * garden on the level, and goes on from the garden's east gate to a lookout over the valley. Pale paving, lit lanterns, a signpost and
 * carp streamers make it hard to miss. It is the same in every era. The route goes around the trees: none was moved or removed.
 */
export class GardenTrail {
  readonly group = new THREE.Group();
  /** where it leaves the main path, and the lookout */
  readonly fork: { x: number; z: number };
  readonly lookout = { x: DECK.x + Math.sin(DECK.yaw) * 1.2, z: DECK.z + Math.cos(DECK.yaw) * 1.2, yaw: DECK.yaw };
  private legs: Leg[];
  private materials: THREE.Material[] = [];

  /** `gate`, `east`: just outside the two garden gates; `y`: ground level of the garden */
  constructor(start: P3, gate: { x: number; z: number }, east: { x: number; z: number }, y: number) {
    this.fork = { x: start[0], z: start[2] };
    this.legs = [
      new Leg([start, [-5, 43.05, -199.6], [0, 43.2, -198.9], [3.6, 43.15, -198.3], [7, 42.75, -195.2], [13, 41.6, -190.3], [21, 40.2, -185], [29, y + 0.12, -180], [gate.x, y + 0.08, gate.z]]),
      new Leg([[east.x, y + 0.08, east.z], [65.5, y + 0.1, -192.6], [71, 39.75, -189.9], [77.5, 39.6, -186.8], [84, 39, -185.2], [DECK.x - DECK.hx + 0.3, DECK.y, DECK.z - 0.5]]),
    ];
    this.group.name = 'garden-trail';
  }

  private deckDist(x: number, z: number): number {
    const c = Math.cos(DECK.yaw), s = Math.sin(DECK.yaw), dx = x - DECK.x, dz = z - DECK.z, qx = Math.max(Math.abs(dx * c - dz * s) - DECK.hx, 0), qz = Math.max(Math.abs(dx * s + dz * c) - DECK.hz, 0);
    return Math.sqrt(qx * qx + qz * qz);
  }
  private on(lx: number, lz: number): { x: number; z: number } { const c = Math.cos(DECK.yaw), s = Math.sin(DECK.yaw); return { x: DECK.x + lx * c + lz * s, z: DECK.z - lx * s + lz * c }; }

  /** the hillside `h` levelled around the path; `free` is 0 next to the main path, which keeps its own ground */
  shape(x: number, z: number, h: number, free: number): number {
    for (const l of this.legs) {
      const i = l.near(x, z, FLAT + BLEND); if (i < 0) continue;
      const p = l.pts[i], d = Math.sqrt((x - p.x) ** 2 + (z - p.z) ** 2);
      h += (p.y - SINK - h) * (1 - smooth(FLAT, FLAT + BLEND, d)) * free;
    }
    if (Math.abs(x - DECK.x) < 16 && Math.abs(z - DECK.z) < 16) h += (DECK.y - SINK - h) * (1 - smooth(2.6, 8.5, this.deckDist(x, z)));
    return h;
  }
  /** height of the paving, or -Infinity beside it */
  top(x: number, z: number): number {
    if (Math.abs(x - DECK.x) < 7 && Math.abs(z - DECK.z) < 7 && this.deckDist(x, z) === 0) return DECK.y;
    for (const l of this.legs) { const i = l.near(x, z, HW + 0.15); if (i >= 0) return l.pts[i].y; }
    return -Infinity;
  }
  /** metres from the edge of the paving (0 on it), up to `max` */
  distance(x: number, z: number, max: number): number {
    let d = Math.min(max, this.deckDist(x, z));
    for (const l of this.legs) { const i = l.near(x, z, HW + max); if (i >= 0) d = Math.min(d, Math.max(0, Math.sqrt((x - l.pts[i].x) ** 2 + (z - l.pts[i].z) ** 2) - HW)); }
    return d;
  }
  /** (x, z) moved off the paving when something `r` wide would stand on it */
  beside(x: number, z: number, r: number): { x: number; z: number } {
    for (const l of this.legs) {
      const i = l.near(x, z, HW + r); if (i < 0) continue;
      const p = l.pts[i], t = l.tan[i], side = (x - p.x) * -t.z + (z - p.z) * t.x < 0 ? -1 : 1;
      return { x: p.x - t.z * side * (HW + r), z: p.z + t.x * side * (HW + r) };
    }
    return { x, z };
  }

  /** lanterns along the way: a pair at the start and at each gate, then one every few metres, alternating */
  lanterns(): { x: number; z: number; yaw: number; s: number }[] {
    const out: { x: number; z: number; yaw: number; s: number }[] = [], [a, b] = this.legs, lat = HW + 0.55;
    const put = (l: Leg, s: number, side: number): void => { const q = l.at(s, side * lat); out.push({ x: q.x, z: q.z, yaw: q.yaw + Math.PI, s: 0.9 }); };
    for (const side of [-1, 1]) { put(a, 3.4, side); put(a, a.length - 1.6, side); put(b, 1.6, side); }
    for (let s = 13, k = 0; s < a.length - 6; s += 8, k++) put(a, s, k % 2 ? 1 : -1);
    for (let s = 10, k = 0; s < b.length - 3; s += 8, k++) put(b, s, k % 2 ? 1 : -1);
    for (const side of [-1, 1]) { const q = this.on(side * (DECK.hx - 0.5), DECK.hz - 0.5); out.push({ ...q, yaw: DECK.yaw, s: 0.9 }); }
    return out;
  }

  build(host: TrailHost): void {
    const { mats, colliders } = host;
    this.buildPaving(mats); this.buildWood(host); this.buildStreamers(host); this.buildGreen(host);
    // a single gate frames the valley
    const t = buildOtorii(1, mats), q = this.on(0, -DECK.hz + 0.5); t.position.set(q.x, DECK.y, q.z); t.rotation.y = DECK.yaw; t.name = 'lookout-gate'; this.group.add(t);
    for (const sx of [-1.45, 1.45]) { const w = this.on(sx, -DECK.hz + 0.5); colliders.addCircle(w.x, w.z, 0.22); }
  }

  /** rows of cut slabs in a running bond, all in one draw */
  private buildPaving(mats: Mats): void {
    const rnd = mulberry32(6061), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), slabs: { x: number; y: number; z: number; yaw: number; w: number; d: number }[] = [];
    for (const l of this.legs) for (let k = 0; (k + 0.5) * ROW < l.length; k++) {
      const s = (k + 0.5) * ROW, cut = (k % 2 ? 0.36 : 0.62) + (rnd() - 0.5) * 0.08, gap = 0.025;
      const w1 = 2 * HW * cut - gap, w2 = 2 * HW * (1 - cut) - gap, a = l.at(s, -HW + w1 / 2), b = l.at(s, HW - w2 / 2);
      slabs.push({ ...a, w: w1, d: ROW - 0.02 }, { ...b, w: w2, d: ROW - 0.02 });
    }
    const rows = Math.round((DECK.hz * 2) / 0.84), d = (DECK.hz * 2) / rows;
    for (let r = 0; r < rows; r++) for (let x = -DECK.hx, k = r % 2; x < DECK.hx - 0.05; k++) {
      const w = Math.min(x === -DECK.hx && r % 2 ? 0.6 : 1.2, DECK.hx - x), c = this.on(x + w / 2, -DECK.hz + (r + 0.5) * d); slabs.push({ ...c, y: DECK.y, yaw: DECK.yaw, w: w - 0.025, d: d - 0.025 }); x += w;
    }
    const H = 0.9, n = slabs.length, g = new THREE.BoxGeometry(1, H, 1), im = new THREE.InstancedMesh(g, mats.stoneI, n), c = new THREE.Color();
    const aW = new Float32Array(n), aM = new Float32Array(n), aS = new Float32Array(n).fill(1), aT = new Float32Array(n);
    slabs.forEach((b, i) => {
      im.setMatrixAt(i, m4.compose(new THREE.Vector3(b.x, b.y - H / 2 + (rnd() - 0.5) * 0.012, b.z), q.setFromAxisAngle(Y, b.yaw), new THREE.Vector3(b.w, 1, b.d)));
      const v = 1.35 + rnd() * 0.3; im.setColorAt(i, c.setRGB(v, v * 0.985, v * 0.94));               // paler than the old stairs: it shows from a distance
      aW[i] = rnd(); aM[i] = 0.05 + rnd() * 0.2;
    });
    for (const [k, a] of [['aWeathering', aW], ['aMossFactor', aM], ['aScale', aS], ['aTilt', aT]] as const) g.setAttribute(k, new THREE.InstancedBufferAttribute(a, 1));
    im.castShadow = im.receiveShadow = true; im.computeBoundingSphere(); im.name = 'trail-paving'; this.group.add(im);
  }

  /** signposts, streamer poles, the railing and the bench of the lookout: one draw per material */
  private buildWood({ mats, colliders, groundAt, signs, poles }: TrailHost): void {
    const b = new GeoBuilder(), boards: { g: THREE.BufferGeometry; modern: boolean }[] = [];
    signs.forEach((s, row) => {
      const y = groundAt(s.x, s.z), c = Math.cos(s.yaw), sn = Math.sin(s.yaw), W = 1.5, H = 0.75;
      for (const dx of [-0.6, 0.6]) b.box('wood', 0.1, 2.3, 0.1, [s.x + c * dx - sn * 0.07, y + 1.05, s.z - sn * dx - c * 0.07], [0, s.yaw, 0], 0.012);
      b.box('wood', W + 0.1, H + 0.1, 0.05, [s.x - sn * 0.01, y + 1.62, s.z - c * 0.01], [0, s.yaw, 0], 0.012);
      b.box('wood', W + 0.5, 0.06, 0.42, [s.x, y + 2.24, s.z], [0, s.yaw, 0], 0.012);
      for (const modern of [false, true]) {
        const g = new THREE.PlaneGeometry(W, H), uv = g.attributes.uv as THREE.BufferAttribute;
        for (let i = 0; i < uv.count; i++) uv.setY(i, (uv.getY(i) + (1 - row)) / 2);
        g.rotateY(s.yaw).translate(s.x + sn * 0.02, y + 1.62, s.z + c * 0.02); boards.push({ g, modern });
      }
      colliders.addObb(s.x, s.z, 0.7, 0.12, s.yaw);
    });
    for (const modern of [false, true]) {
      const m = new THREE.MeshStandardMaterial({ map: signTexture(modern), roughness: modern ? 0.55 : 0.95 });
      patchWeathering(m, { worldUV: 1, ownUV: true, instanced: false, moss: 0.05, weather: 0.1, mask: modern ? 1 : 14, era: ERA_WOOD }); this.materials.push(m);
      const o = new THREE.Mesh(mergeGeometries(boards.filter((x) => x.modern === modern).map((x) => x.g), false)!, m); o.receiveShadow = true; o.name = modern ? 'trail-sign-modern' : 'trail-sign'; this.group.add(o);
    }
    for (const p of poles) {
      const y = groundAt(p.x, p.z);
      b.add('wood', new THREE.CylinderGeometry(0.045, 0.075, p.h + 0.4, 10), [p.x, y + p.h / 2 - 0.2, p.z]); b.add('wood', new THREE.SphereGeometry(0.11, 14, 10), [p.x, y + p.h + 0.06, p.z]);
      colliders.addCircle(p.x, p.z, 0.1);
    }
    // railing towards the valley and at both ends, open where the path comes in
    const rail = (x0: number, z0: number, x1: number, z1: number): void => {
      const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(len / 1.3)), mid = this.on((x0 + x1) / 2, (z0 + z1) / 2), yaw = DECK.yaw + Math.atan2(-(z1 - z0), x1 - x0);
      for (let i = 0; i <= n; i++) { const p = this.on(x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n); b.box('wood', 0.1, 1.15, 0.1, [p.x, DECK.y + 0.42, p.z], [0, yaw, 0], 0.012); }
      for (const h of [0.5, 0.92]) b.box('wood', len + 0.16, 0.07, 0.07, [mid.x, DECK.y + h, mid.z], [0, yaw, 0], 0.012);
      colliders.addObb(mid.x, mid.z, len / 2, 0.06, yaw);
    };
    const X = DECK.hx - 0.1, Z = DECK.hz - 0.1;
    rail(-X, -Z, X, -Z); rail(-X, -Z, -X, Z); rail(X, -Z, X, -0.9);
    // a low bench with a red cloth, facing the view
    const s = this.on(-2.6, 1.3);
    b.box('wood', 1.9, 0.07, 0.62, [s.x, DECK.y + 0.43, s.z], [0, DECK.yaw, 0], 0.012); b.box('cloth', 1.94, 0.025, 0.66, [s.x, DECK.y + 0.478, s.z], [0, DECK.yaw, 0], 0.01);
    for (const [lx, lz] of [[-0.8, -0.22], [0.8, -0.22], [-0.8, 0.22], [0.8, 0.22]]) { const p = this.on(-2.6 + lx, 1.3 + lz); b.box('wood', 0.07, 0.42, 0.07, [p.x, DECK.y + 0.2, p.z], [0, DECK.yaw, 0], 0.01); }
    colliders.addObb(s.x, s.z, 0.95, 0.33, DECK.yaw, 15, DECK.y + 0.48);
    const g = b.toGroup({ wood: mats.wood, cloth: mats.cloth }); g.name = 'trail-woodwork'; this.group.add(g); b.dispose();
  }

  /** carp streamers (koinobori): the sign for "koi this way" that can be read from far off */
  private buildStreamers({ groundAt, poles }: TrailHost): void {
    const parts: THREE.BufferGeometry[] = [];
    poles.forEach((p, i) => {
      const y = groundAt(p.x, p.z) + p.h;
      [[0.35, 2.7, 0.3, 0], [1.25, 2.3, 0.26, 1], [2.05, 1.9, 0.22, 2]].forEach(([down, len, r, row], k) => parts.push(carp(p.x, y - down - 0.1, p.z, p.yaw + (k - 1) * 0.07, len, r, row, i * 2.1 + k * 1.3)));
    });
    const m = new THREE.MeshStandardMaterial({ map: carpTexture(), roughness: 0.8, side: THREE.DoubleSide });
    patchWeathering(m, { worldUV: 1, ownUV: true, instanced: false, moss: 0, weather: 0.05, era: ERA_WOOD }); patchCarp(m); this.materials.push(m);
    const o = new THREE.Mesh(mergeGeometries(parts, false)!, m); o.name = 'carp-streamers'; o.receiveShadow = true; o.geometry.computeBoundingSphere(); o.geometry.boundingSphere!.radius += 1; this.group.add(o);
  }

  /** ferns and grass along both edges, thicker on the open hillside behind the garden */
  private buildGreen({ mats, groundAt, free }: TrailHost): void {
    const rnd = mulberry32(2718), tone = (r: number, g: number, b: number): THREE.Color => { const v = 0.8 + rnd() * 0.4; return new THREE.Color(r * v, g * v, b * v); };
    const along = (n: number, max: number, size: [number, number], c: [number, number, number]): Item[] => {
      const out: Item[] = [];
      this.legs.forEach((l, i) => {
        for (let k = 0; k < n * (i ? 2 : 1); k++) {
          const q = l.at(rnd() * l.length, (rnd() < 0.5 ? -1 : 1) * (HW + 0.3 + Math.pow(rnd(), 1.7) * max)), s = size[0] + rnd() * (size[1] - size[0]), x = q.x + (rnd() - 0.5) * 0.6, z = q.z + (rnd() - 0.5) * 0.6, yaw = rnd() * 6.283, t = tone(...c), h = s * (0.8 + rnd() * 0.5);
          if (this.distance(x, z, 1) < 0.22 || !free(x, z)) continue;
          out.push({ x, y: groundAt(x, z) - 0.015, z, yaw, sx: s, sy: h, sz: s, c: t });
        }
      });
      return out;
    };
    this.group.add(chunked(fernGeometry(), mats.fern, along(110, 6, [0.7, 1.5], [0.95, 1, 0.82]), 'trail-ferns'), chunked(grassGeometry(), mats.grass, along(190, 8, [0.7, 1.6], [0.95, 1, 0.7]), 'trail-grass'));
  }

  dispose(): void { this.group.traverse((o) => { (o as THREE.Mesh).geometry?.dispose?.(); }); for (const m of this.materials) { (m as THREE.MeshStandardMaterial).map?.dispose(); m.dispose(); } }
}

/** one streamer: an open tube from the mouth at the pole to a forked tail, `aCarp` = (direction x, direction z, metres from the pole, phase) */
function carp(x: number, y: number, z: number, yaw: number, len: number, r: number, row: number, phase: number): THREE.BufferGeometry {
  const N = 18, M = 12, pos: number[] = [], uv: number[] = [], a: number[] = [], idx: number[] = [], dx = Math.cos(yaw), dz = -Math.sin(yaw);
  for (let i = 0; i <= N; i++) {
    const t = i / N, body = t < 0.12 ? 0.82 + 1.5 * t : 1 - 0.62 * smooth(0.12, 0.8, t), fin = smooth(0.8, 1, t), ry = r * (body + fin * 0.95), rz = r * body * (1 - 0.85 * fin);
    for (let j = 0; j <= M; j++) {
      const th = (j / M) * Math.PI * 2, up = Math.sin(th), sd = Math.cos(th), along = 0.14 + len * t - (1 - Math.abs(up)) * fin * len * 0.1;         // the notch between the two halves of the tail
      pos.push(x + dx * along - dz * sd * rz, y + up * ry, z + dz * along + dx * sd * rz); uv.push(t, (2 - row + 0.02 + 0.96 * (0.5 + 0.5 * up)) / 3); a.push(dx, dz, along, phase);
    }
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) { const k = i * (M + 1) + j, l = k + M + 1; idx.push(k, l, k + 1, k + 1, l, l + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setAttribute('aCarp', new THREE.Float32BufferAttribute(a, 4)); g.setIndex(idx); g.computeVertexNormals();
  return g;
}

/** black, red and blue carp, one above the other: eye, gill, scales, belly, tail rays */
function carpTexture(): THREE.CanvasTexture {
  const t = textTexture(512, 384, (g) => {
    [['#23262e', '#4b5160', '#e9e4d6'], ['#c5281c', '#e8674a', '#f6e9d8'], ['#1f5c94', '#5b9bcb', '#eef0ea']].forEach(([dark, light, belly], k) => {
      const y = k * 128; g.save(); g.beginPath(); g.rect(0, y, 512, 128); g.clip();
      g.fillStyle = dark; g.fillRect(0, y, 512, 128); g.fillStyle = belly; g.fillRect(0, y + 98, 512, 30);
      g.strokeStyle = light; g.lineWidth = 3.5;
      for (let i = 0; i < 12; i++) for (let j = 0; j < 4; j++) { g.beginPath(); g.arc(122 + i * 26 + (j % 2) * 13, y + 14 + j * 25, 15, -1.2, 1.2); g.stroke(); }
      for (let j = 0; j < 9; j++) { g.beginPath(); g.moveTo(425, y + 64 + (j - 4) * 5); g.lineTo(512, y + 64 + (j - 4) * 16); g.stroke(); }
      g.fillStyle = belly; g.fillRect(0, y, 14, 128); g.fillRect(96, y, 9, 128);
      g.fillStyle = '#f7f3e8'; g.beginPath(); g.arc(54, y + 46, 21, 0, 7); g.fill(); g.fillStyle = '#14151a'; g.beginPath(); g.arc(57, y + 46, 11, 0, 7); g.fill();
      g.restore();
    });
  });
  return t;
}

/** the two boards: upper half "Koi Garden", lower half "Valley Lookout"; bilingual today, Japanese only before */
function signTexture(modern: boolean): THREE.CanvasTexture {
  return textTexture(1024, 1024, (g) => {
    [['錦鯉の庭', 'Koi Garden', '→'], ['見晴らし台', 'Valley Lookout', '↑']].forEach(([ja, en, arrow], k) => {
      const y = k * 512; g.fillStyle = modern ? '#1e5a3a' : '#c9b287'; g.fillRect(0, y, 1024, 512);
      if (!modern) for (let i = 0; i < 70; i++) { g.fillStyle = `rgba(88,62,32,${0.04 + ((i * 37) % 10) * 0.008})`; g.fillRect(0, y + ((i * 97) % 512), 1024, 2 + (i % 3)); }
      const ink = modern ? '#f5f5ec' : '#17110c'; g.strokeStyle = ink; g.lineWidth = 10; g.strokeRect(22, y + 22, 980, 468);
      g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.font = `800 ${modern ? 148 : 170}px ${FONT_JP}`; g.fillText(ja, 410, y + (modern ? 190 : 262), 700);
      if (modern) { g.font = `600 84px ${FONT_EN}`; g.fillText(en, 410, y + 360, 700); }
      g.font = `700 250px ${FONT_EN}`; g.fillText(arrow, 872, y + 250);
    });
  });
}
