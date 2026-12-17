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


/** trunk radius (matches the tube above) at height y */
const trunkR = (y: number): number => 0.62 * (1 - Math.min(1, Math.max(0, (y + 0.6) / 26.6)) * 0.82);
const sstep = (a: number, b: number, x: number): number => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/**
 * Smooth flared base: a concave fillet from the trunk (about 2.2 m up) that flattens out tangent to the ground, wider over each root
 * angle, then a short skirt below the soil line. It merges into the trunk above and into the soil below: no edge, no cone.
 */
function baseCollar(angles: number[], radial: number, rings: number): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const H = 2.2;
  for (let i = 0; i < rings; i++) {
    const s = (i / (rings - 1)) * 1.14;                       // 0 at the trunk, 1 at the ground contact, >1 the buried skirt
    const sc = Math.min(1, s), y = s <= 1 ? H * Math.pow(1 - sc, 1.9) : -0.55 * (s - 1) / 0.14;
    for (let j = 0; j < radial; j++) {
      const th = (j / radial) * Math.PI * 2;
      let lobe = 0;
      for (const a of angles) { let d = Math.abs(((th - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI); d = Math.PI - d; lobe = Math.max(lobe, Math.exp(-((d / 0.85) ** 2))); }
      const A = 0.34 + 0.7 * lobe;                            // how far the fillet reaches out at the ground, in trunk radii
      const under = s > 1 ? Math.min(1, (s - 1) / 0.14) : 0;     // below the soil the skirt rolls back in, so ground that dips away shows a rounded bulge, never a wall
      const r = trunkR(Math.max(y, 0)) * (1 + A * sc * sc * (1 - 0.88 * under * under)) - 0.025 * (1 - sstep(0, 0.35, s));
      pos.push(Math.cos(th) * r, y, Math.sin(th) * r); uv.push(j / radial, s * 0.9);
    }
  }
  for (let i = 0; i < rings - 1; i++) for (let j = 0; j < radial; j++) {
    const a = i * radial + j, b = i * radial + (j + 1) % radial, c = (i + 1) * radial + j, d = (i + 1) * radial + (j + 1) % radial;
    idx.push(a, b, c, b, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/**
 * One buttress root: an oval-section, rounded tube running out from inside the trunk, sloping down into the ground. Cross-section is wider
 * than tall, shrinking smoothly (cap-shaped) so the far end closes in a round dome far below the soil line. Smooth (welded) normals.
 */
function buttressRoot(a: number, len: number, tubular: number, radial: number): THREE.BufferGeometry {
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  const dx = Math.cos(a), dz = Math.sin(a), sx = -dz, sz = dx;
  for (let i = 0; i <= tubular; i++) {
    const t = i / tubular;
    const out = 0.12 + len * t;                                            // horizontal distance from the trunk axis
    const cy = 0.62 * (1 - t) ** 1.7 - 0.3 * t * t + 0.07 * Math.sin(t * 7 + a * 3) * (1 - t);                          // centreline height: shoulder on the trunk, then into the soil
    const meander = 0.22 * Math.sin(t * 3.4 + a * 5.0) * t;                     // gentle sideways wander
    const w = 0.29 * (1 - 0.5 * t) * Math.sqrt(Math.max(0, 1 - t ** 4)) + 0.012;       // half-width: wide shoulder, rounded dome at the end
    const hgt = w * 0.78;
    for (let j = 0; j < radial; j++) {
      const th = (j / radial) * Math.PI * 2, c = Math.cos(th), s = Math.sin(th);
      const lat = c * w + meander, up = s * hgt;
      pos.push(dx * out + sx * lat, cy + up, dz * out + sz * lat);
      uv.push(t * len * 0.3, j / radial);
    }
  }
  for (let i = 0; i < tubular; i++) for (let j = 0; j < radial; j++) {
    const a0 = i * radial + j, b0 = i * radial + (j + 1) % radial, c0 = (i + 1) * radial + j, d0 = (i + 1) * radial + (j + 1) % radial;
    idx.push(a0, c0, b0, b0, c0, d0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Unit sugi: trunk (with exposed roots at LOD0) + drooping, noise-displaced foliage tiers. */
function cedarLOD(level: 0 | 1 | 2): { trunk: THREE.BufferGeometry; foliage: THREE.BufferGeometry } {
  const radial = [12, 8, 5][level], tub = [10, 5, 2][level];
  const bend = new THREE.CatmullRomCurve3([new THREE.Vector3(0, -0.6, 0), new THREE.Vector3(0.12, 8, 0.05), new THREE.Vector3(-0.1, 18, 0.1), new THREE.Vector3(0.05, 26, 0)]);
  const parts: THREE.BufferGeometry[] = [taperedTube(bend, tub, radial, (t) => 0.62 * (1 - t * 0.82), false)];
  // Base: a smooth swelling collar with a lobe above every root, so the trunk grows into its roots; roots are rounded, oval-section
  // buttresses that dip under the soil (their tips are buried, never a visible point).
  const nRoots = 6, angles: number[] = [];
  for (let i = 0; i < nRoots; i++) angles.push((i / nRoots) * Math.PI * 2 + hash2(i, 3) * 0.6);
  if (level < 2) parts.push(baseCollar(angles, level === 0 ? 28 : 12, level === 0 ? 14 : 7));
  if (level === 0) {
    angles.forEach((a, i) => parts.push(buttressRoot(a, 1.7 + hash2(i, 9) * 1.3, 12, 10)));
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
  private tmpM = new THREE.Matrix4(); private p = new THREE.Vector3(); private s = new THREE.Vector3();
  private level: Uint8Array; private perLevel = [0, 0, 0];
  private base: Float32Array; private sphere: Float32Array;        // per tree: matrix, bounding sphere
  private frustum = new THREE.Frustum(); private viewDir = new THREE.Vector3(); private viewPos = new THREE.Vector3(); private mirror: number | null = null; private stale = true;

  constructor(private world: World, mats: Mats) {
    this.scatter();
    const cap = this.trees.length;
    ([0, 1, 2] as const).forEach((lv) => {
      const { trunk, foliage } = cedarLOD(lv);
      this.geos.push(trunk, foliage);
      const tm = new THREE.InstancedMesh(trunk, lv === 2 ? mats.trunkFar : mats.trunk, cap), fm = new THREE.InstancedMesh(foliage, lv === 2 ? mats.foliageFar : mats.foliage, cap);
      for (const m of [tm, fm]) {
        m.count = 0; m.frustumCulled = false; m.receiveShadow = true;
        m.castShadow = lv === 0; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        m.name = `cedar-lod${lv}-${m === tm ? 'trunk' : 'foliage'}`;
        m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(THREE.DynamicDrawUsage);
        this.group.add(m);
      }
      this.meshes.push({ trunk: tm, foliage: fm });
    });
    this.level = new Uint8Array(cap); this.base = new Float32Array(cap * 16); this.sphere = new Float32Array(cap * 4);
    const box = new THREE.Box3(); for (const g of this.geos) { g.computeBoundingBox(); box.union(g.boundingBox!); }
    const bs = box.getBoundingSphere(new THREE.Sphere()), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    this.trees.forEach((t, i) => {
      const sc = t.s * (TREE_H / 28);
      this.tmpM.compose(this.p.set(t.x, t.y, t.z), q.setFromAxisAngle(up, t.yaw), this.s.setScalar(sc)).toArray(this.base, i * 16);
      this.p.copy(bs.center).applyMatrix4(this.tmpM).toArray(this.sphere, i * 4); this.sphere[i * 4 + 3] = bs.radius * sc;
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

  /** choose each tree's detail level from its distance, at most 4 times a second */
  update(dt: number, cam: THREE.Vector3): void {
    this.acc += dt;
    if (this.acc < 0.25 || (cam.distanceToSquared(this.last) < 4 && !this.dirty)) return;
    this.dirty = false; this.acc = 0; this.last.copy(cam); this.stale = true;
    const d0 = LOD_DIST[0] ** 2, d1 = LOD_DIST[1] ** 2; this.perLevel.fill(0);
    this.trees.forEach((t, i) => { const d2 = (t.x - cam.x) ** 2 + (t.z - cam.z) ** 2, lv = d2 < d0 ? 0 : d2 < d1 ? 1 : 2; this.level[i] = lv; this.perLevel[lv]++; });
  }

  /**
   * Send only the trees the camera can see to the GPU (all near ones stay: they cast shadows into view). Runs when the view turned about
   * 4 degrees or moved a metre, with a margin that covers both, so a tree is always there before it enters the picture.
   * `mirrorY`: height of the water while the pond mirrors the scene; trees seen in the reflection are then kept too.
   */
  cull(cam: THREE.Camera, mirrorY: number | null): void {
    const e = cam.matrixWorld.elements, fwd = this.s.set(-e[8], -e[9], -e[10]), pos = this.p.set(e[12], e[13], e[14]);
    if (!this.stale && mirrorY === this.mirror && fwd.dot(this.viewDir) > 0.9975 && pos.distanceToSquared(this.viewPos) < 1) return;
    this.stale = false; this.mirror = mirrorY; this.viewDir.copy(fwd); this.viewPos.copy(pos);
    const f = this.frustum.setFromProjectionMatrix(this.tmpM.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse)).planes, cnt = [0, 0, 0], B = this.base, sp = this.sphere;
    const sees = (x: number, y: number, z: number, r: number): boolean => { for (let k = 0; k < 4; k++) { const n = f[k].normal; if (n.x * x + n.y * y + n.z * z + f[k].constant < -r) return false; } return true; };   // the four side planes
    for (let i = 0, n = this.trees.length; i < n; i++) {
      const lv = this.level[i], x = sp[i * 4], y = sp[i * 4 + 1], z = sp[i * 4 + 2], r = sp[i * 4 + 3] + 1.5 + 0.08 * Math.sqrt((x - pos.x) ** 2 + (z - pos.z) ** 2);
      if (lv > 0 && !sees(x, y, z, r) && !(mirrorY !== null && sees(x, 2 * mirrorY - y, z, r))) continue;
      const j = cnt[lv]++, m = this.meshes[lv], tone = this.trees[i].tone;
      const M = m.trunk.instanceMatrix.array, N = m.foliage.instanceMatrix.array, C = m.trunk.instanceColor!.array, D = m.foliage.instanceColor!.array;
      for (let k = 0; k < 16; k++) M[j * 16 + k] = N[j * 16 + k] = B[i * 16 + k];
      for (let k = 0; k < 3; k++) C[j * 3 + k] = D[j * 3 + k] = tone;
    }
    for (let lv = 0; lv < 3; lv++) for (const o of [this.meshes[lv].trunk, this.meshes[lv].foliage]) {
      o.count = cnt[lv];
      for (const a of [o.instanceMatrix, o.instanceColor!]) { a.clearUpdateRanges(); a.addUpdateRange(0, Math.max(1, cnt[lv]) * a.itemSize); a.needsUpdate = true; }
    }
  }

  /** trees per detail level (every tree is counted, whether or not it is on screen) */
  stats(): number[] { return [...this.perLevel]; }
  dispose(): void { this.geos.forEach((g) => g.dispose()); }
}
