import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { taperedTube } from '../core/Geo';
import { hash2, mulberry32 } from '../core/noise';
import type { Mats } from '../materials/Materials';
import type { World } from './World';

interface Tree { x: number; y: number; z: number; s: number; yaw: number; tone: number }

const BASE_LOD = [26, 85];
const LOD_DIST = [26, 85];
/** tier hook: scales the LOD switch distances (every tree is still drawn at every tier) */
export function setLodScale(k: number): void { LOD_DIST[0] = BASE_LOD[0] * k; LOD_DIST[1] = BASE_LOD[1] * k; }
const TREE_H = 28;

/** Unit sugi: trunk (with exposed roots at LOD0) + drooping, noise-displaced foliage tiers. */
function cedarLOD(level: 0 | 1 | 2): { trunk: THREE.BufferGeometry; foliage: THREE.BufferGeometry } {
  const radial = [12, 8, 5][level], tub = [10, 5, 2][level];
  const bend = new THREE.CatmullRomCurve3([new THREE.Vector3(0, -0.6, 0), new THREE.Vector3(0.12, 8, 0.05), new THREE.Vector3(-0.1, 18, 0.1), new THREE.Vector3(0.05, 26, 0)]);
  const parts: THREE.BufferGeometry[] = [taperedTube(bend, tub, radial, (t) => 0.62 * (1 - t * 0.82) + (t < 0.08 ? 0.3 * (1 - t / 0.08) : 0), false)];
  if (level === 0) {
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + hash2(i, 3) * 0.6, len = 1.5 + hash2(i, 9) * 1.2;
      const root = new THREE.CatmullRomCurve3([new THREE.Vector3(Math.cos(a) * 0.3, 0.9, Math.sin(a) * 0.3), new THREE.Vector3(Math.cos(a) * len * 0.5, 0.35, Math.sin(a) * len * 0.5), new THREE.Vector3(Math.cos(a) * len, -0.25, Math.sin(a) * len)]);
      parts.push(taperedTube(root, 8, 6, (t) => 0.2 * (1 - t) + 0.04));
    }
  }
  if (level !== 2) return leafy(level, parts);
  const trunk = mergeGeometries(parts.map((g) => stripToBasic(g)), false)!;
  // distant LOD2: simple soft cone masses (sub-pixel detail at this range)
  const tiers = 4, seg = 12, fparts: THREE.BufferGeometry[] = [], y0 = 6.5, y1 = 27.5;
  for (let t = 0; t < tiers; t++) {
    const f = t / (tiers - 1), yb = y0 + (y1 - y0) * f * 0.82, h = 7.5 * (1 - f * 0.45), R = (3.9 * Math.pow(1 - f, 0.85) + 0.5) * 1.1;
    const g = new THREE.ConeGeometry(R, h, seg, 1, false), p = g.attributes.position, col = new Float32Array(p.count * 3), nrm = new Float32Array(p.count * 3), v3 = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      const low = 1 - (p.getY(i) + h / 2) / h, v = (0.85 - 0.35 * low) * (0.8 + 0.4 * hash2(i, t * 7 + 1));
      col[i * 3] = 0.075 * v; col[i * 3 + 1] = 0.092 * v; col[i * 3 + 2] = 0.03 * v;
      v3.set(p.getX(i), 0.28 * h, p.getZ(i)).normalize(); nrm.set([v3.x, v3.y, v3.z], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
    g.translate(0, yb + h / 2, 0); fparts.push(g);
  }
  return { trunk, foliage: mergeGeometries(fparts, false)! };
}

/**
 * Near/mid LOD: real branches with individual, separate needle/leaf sprays (tapered curved strips).
 * Each card carries aLeaf = (phase, tip) so the vertex shader flutters every spray independently.
 */
function leafy(level: 0 | 1, trunkParts: THREE.BufferGeometry[]): { trunk: THREE.BufferGeometry; foliage: THREE.BufferGeometry } {
  const tiers = [7, 4][level], branches = [6, 5][level], cards = [9, 6][level], segs = [3, 2][level];
  const cardLen = [1.25, 2.1][level], cardW = [0.3, 0.55][level];
  const pos: number[] = [], nor: number[] = [], col: number[] = [], leaf: number[] = [], uv: number[] = [], idx: number[] = [];
  const rnd = mulberry32(900 + level);
  const up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(), side = new THREE.Vector3(), nrm = new THREE.Vector3(), c = new THREE.Vector3(), tmp = new THREE.Vector3();
  const y0 = 7.5, y1 = 26.5;
  for (let t = 0; t < tiers; t++) {
    const f = t / (tiers - 1), yt = y0 + (y1 - y0) * f, L = 4.1 * Math.pow(1 - f, 0.85) + 0.9;
    for (let b = 0; b < branches; b++) {
      const a = (b / branches) * Math.PI * 2 + t * 0.9 + rnd() * 0.5;
      const ca = Math.cos(a), sa = Math.sin(a);
      const pt = (u: number, out: THREE.Vector3) => out.set(ca * L * u, yt + 0.35 * Math.sin(u * Math.PI) - 0.28 * u * u * L, sa * L * u);
      if (level === 0) {
        const br = new THREE.CatmullRomCurve3([0, 0.33, 0.66, 1].map((u) => pt(u, new THREE.Vector3())));
        trunkParts.push(taperedTube(br, 6, 5, (u) => 0.075 * (1 - u) + 0.012, false));
      }
      for (let k = 0; k < cards; k++) {
        const u = 0.22 + 0.78 * ((k + rnd() * 0.8) / cards);
        pt(u, c);
        pt(Math.min(1, u + 0.05), tmp).sub(c).normalize();
        const yaw = (rnd() - 0.5) * 1.5, pitch = -0.35 - rnd() * 0.55;
        dir.copy(tmp).applyAxisAngle(up, yaw);
        dir.y += pitch; dir.normalize();
        side.crossVectors(dir, up).normalize();
        side.applyAxisAngle(dir, (rnd() - 0.5) * 1.6);
        nrm.crossVectors(side, dir).normalize();
        if (nrm.y < 0) nrm.negate();
        const len = cardLen * (0.75 + rnd() * 0.6), w = cardW * (0.8 + rnd() * 0.5), phase = rnd();
        const autumn = rnd() < 0.1, v = 0.8 + rnd() * 0.4;
        const base = pos.length / 3;
        for (let i = 0; i <= segs; i++) {
          const s = i / segs;
          const cx = c.x + dir.x * len * s, cy = c.y + dir.y * len * s - 0.16 * len * s * s, cz = c.z + dir.z * len * s;
          const wi = w * Math.sin(Math.PI * Math.min(1, s * 0.86 + 0.14)) * (0.5 + 0.5 * (1 - s * 0.4));
          for (const sg of [-1, 1]) {
            pos.push(cx + side.x * wi * sg, cy + side.y * wi * sg, cz + side.z * wi * sg);
            nor.push(nrm.x * 0.6 + ca * 0.4, nrm.y * 0.6 + 0.3, nrm.z * 0.6 + sa * 0.4);
            const k = (0.62 + 0.38 * s) * Math.min(1.15, v);
            if (autumn) col.push(1.55 * k, 0.8 * k, 0.4 * k);
            else col.push(k, k, 0.9 * k);
            leaf.push(phase, s); uv.push(sg > 0 ? 1 : 0, s);
          }
        }
        for (let i = 0; i < segs; i++) { const q = base + i * 2; idx.push(q, q + 1, q + 2, q + 1, q + 3, q + 2); }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aLeaf', new THREE.Float32BufferAttribute(leaf, 2));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  const trunk = mergeGeometries(trunkParts.map((p) => stripToBasic(p)), false)!;
  return { trunk, foliage: g };
}

function stripToBasic(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const n = g.index ? g.toNonIndexed() : g;
  for (const k of Object.keys(n.attributes)) if (!['position', 'normal', 'uv'].includes(k)) n.deleteAttribute(k);
  return n;
}

/** Wind-animated sugi forest with 3 distance LODs, re-bucketed at ~4 Hz from camera distance. */
export class Forest {
  readonly group = new THREE.Group();
  readonly trees: Tree[] = [];
  private meshes: { trunk: THREE.InstancedMesh; foliage: THREE.InstancedMesh }[] = [];
  private geos: THREE.BufferGeometry[] = [];
  private acc = 1;
  private last = new THREE.Vector3(1e9, 0, 0);
  private dirty = false;
  /** re-bucket the trees into LOD levels on the next update (after a tier change) */
  markDirty(): void { this.dirty = true; }
  private tmpM = new THREE.Matrix4(); private q = new THREE.Quaternion(); private e = new THREE.Euler();
  private p = new THREE.Vector3(); private s = new THREE.Vector3(); private c = new THREE.Color();

  constructor(private world: World, mats: Mats) {
    this.scatter();
    const cap = this.trees.length;
    ([0, 1, 2] as const).forEach((lv) => {
      const { trunk, foliage } = cedarLOD(lv);
      this.geos.push(trunk, foliage);
      const tm = new THREE.InstancedMesh(trunk, mats.trunk, cap), fm = new THREE.InstancedMesh(foliage, lv === 2 ? mats.foliageFar : mats.foliage, cap);
      for (const m of [tm, fm]) {
        m.count = 0; m.frustumCulled = false; m.receiveShadow = true;
        m.castShadow = lv === 0; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        m.name = `cedar-lod${lv}-${m === tm ? 'trunk' : 'foliage'}`;
        this.group.add(m);
      }
      this.meshes.push({ trunk: tm, foliage: fm });
    });
  }

  private scatter(): void {
    const w = this.world, P = w.path, rand = mulberry32(777), cell = 3.6;
    const taken = new Map<string, boolean>();
    const kf = (x: number, z: number) => `${Math.floor(x / cell)},${Math.floor(z / cell)}`;
    let tries = 0;
    while (this.trees.length < 1900 && tries++ < 14000) {
      const s = rand() * P.total, seg = P.segAt(s);
      const pt = P.pointAt(s), tg = P.tangentAt(s);
      const side = rand() < 0.5 ? -1 : 1, lat = side * (seg.width / 2 + 3.5 + Math.pow(rand(), 1.6) * 85);
      const x = pt.x - tg.z * lat, z = pt.z + tg.x * lat;
      const n = P.nearest(x, z);
      if (n.d < n.hw + 3.2) continue;
      if (w.nearPad(x, z, 3)) continue;
      if (w.valleySide(x, z, n) > 0.2 && n.d > n.hw + 12) continue; // keep the valley vista open
      const k = kf(x, z);
      if (taken.has(k)) continue;
      taken.set(k, true);
      const y = w.terrainAt(x, z);
      this.trees.push({ x, y, z, s: 0.7 + rand() * 0.55, yaw: rand() * 6.283, tone: 0.8 + rand() * 0.4 });
      if (n.d < 40) w.colliders.addCircle(x, z, 0.55 * (0.7 + 0.3 * this.trees[this.trees.length - 1].s));
    }
  }

  update(dt: number, cam: THREE.Vector3): void {
    this.acc += dt;
    if (this.acc < 0.25 || (cam.distanceToSquared(this.last) < 4 && !this.dirty)) return;
    this.dirty = false;
    this.acc = 0; this.last.copy(cam);
    const cnt = [0, 0, 0], d0 = LOD_DIST[0] ** 2, d1 = LOD_DIST[1] ** 2;
    for (const t of this.trees) {
      const dx = t.x - cam.x, dz = t.z - cam.z, d2 = dx * dx + dz * dz;
      const lv = d2 < d0 ? 0 : d2 < d1 ? 1 : 2, m = this.meshes[lv], i = cnt[lv]++;
      this.e.set(0, t.yaw, 0); this.q.setFromEuler(this.e);
      const sc = t.s * (TREE_H / 28);
      this.tmpM.compose(this.p.set(t.x, t.y, t.z), this.q, this.s.set(sc, sc, sc));
      m.trunk.setMatrixAt(i, this.tmpM); m.foliage.setMatrixAt(i, this.tmpM);
      this.c.setScalar(t.tone);
      m.trunk.setColorAt(i, this.c); m.foliage.setColorAt(i, this.c);
    }
    this.meshes.forEach((m, lv) => {
      for (const o of [m.trunk, m.foliage]) {
        o.count = cnt[lv];
        o.instanceMatrix.needsUpdate = true;
        if (o.instanceColor) o.instanceColor.needsUpdate = true;
      }
    });
  }

  stats(): number[] { return this.meshes.map((m) => m.trunk.count); }
  dispose(): void { this.geos.forEach((g) => g.dispose()); }
}
