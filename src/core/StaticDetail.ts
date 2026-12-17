import * as THREE from 'three';

/**
 * Keeps the GPU from processing geometry nobody can see. Nothing is removed from the world; per frame it only decides what to draw:
 *  - distance detail: dense static parts (statues, pond stonework, rounded gate beams) get coarser copies whose corners are merged
 *    on a grid smaller than the pixels they cover at that distance, so the switch is not visible;
 *  - specks: a set of pebbles is skipped once its largest stone is smaller than a pixel;
 *  - hills: an object more than 60 m away that lies completely behind the mountain is skipped;
 *  - tiles: map-wide meshes (terrain, railings and posts along the path, boulders, lanterns) are cut into cells so that the parts
 *    behind the camera are skipped and the distance detail works per cell.
 * `userData.ownDetail` marks meshes that are already cut into sensible pieces and bring their own distance version (the countryside, the far land).
 */
const CELLS = [0.012, 0.025, 0.05, 0.1, 0.2];   // merge grid per level (m)
const PIXEL = 0.6;                              // a level is used once its grid is smaller than this many pixels
const HILL_MIN = 60;                            // never skip anything closer than this (it may still cast a visible shadow)
const PER_FRAME = 60;
const SPECK = 0.7;                              // sets of small stones are skipped once the largest is smaller than this many pixels

type Arr = THREE.TypedArray;
const triCount = (g: THREE.BufferGeometry): number => (g.index ? g.index.count : g.attributes.position.count) / 3;
const isInst = (a: unknown): boolean => (a as THREE.InstancedBufferAttribute).isInstancedBufferAttribute === true;
const sphereOf = (o: THREE.Mesh): THREE.Sphere => {
  const im = o as THREE.InstancedMesh, h = im.isInstancedMesh ? im : o.geometry;
  if (!h.boundingSphere) h.computeBoundingSphere();
  return h.boundingSphere!;
};

/** attribute holding only the listed vertices */
function pick(a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, from: number[]): THREE.BufferAttribute {
  const s = a.itemSize, src = a.array as Arr, dst = new (src.constructor as new (n: number) => Arr)(from.length * s);
  for (let v = 0; v < from.length; v++) for (let c = 0; c < s; c++) dst[v * s + c] = src[from[v] * s + c];
  return new THREE.BufferAttribute(dst, s, a.normalized);
}

/** copy of `g` with corners merged on a grid of `cell` units; corners facing different ways stay separate but share one position, so no gaps open */
function coarsen(g: THREE.BufferGeometry, cell: number): THREE.BufferGeometry | null {
  const P = g.attributes.position, N = g.attributes.normal, n = P.count, inv = 1 / cell, size = (g.boundingSphere ?? (g.computeBoundingSphere(), g.boundingSphere!)).radius;
  const cells = new Map<number, number>(), cellOf = new Uint32Array(n), sum: number[] = [];
  for (let i = 0; i < n; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i), k = (Math.floor(x * inv) + 65536) * 17179869184 + (Math.floor(y * inv) + 65536) * 131072 + Math.floor(z * inv) + 65536;
    let c = cells.get(k); if (c === undefined) { c = cells.size; cells.set(k, c); sum.push(0, 0, 0, 0, 0, Infinity); }
    cellOf[i] = c; const o = c * 6; sum[o] += x; sum[o + 1] += y; sum[o + 2] += z; sum[o + 3]++;
  }
  for (let i = 0; i < n; i++) {                                                          // the corner nearest the average represents its cell
    const o = cellOf[i] * 6, w = 1 / sum[o + 3], d = (P.getX(i) - sum[o] * w) ** 2 + (P.getY(i) - sum[o + 1] * w) ** 2 + (P.getZ(i) - sum[o + 2] * w) ** 2;
    if (d < sum[o + 5]) { sum[o + 5] = d; sum[o + 4] = i; }
  }
  const verts = new Map<number, number>(), map = new Uint32Array(n), from: number[] = [];
  for (let i = 0; i < n; i++) {
    const x = N.getX(i), y = N.getY(i), z = N.getZ(i), ax = Math.abs(x), ay = Math.abs(y), az = Math.abs(z);
    const face = ax > ay && ax > az ? (x > 0 ? 0 : 1) : ay > az ? (y > 0 ? 2 : 3) : z > 0 ? 4 : 5, k = cellOf[i] * 6 + face;
    let v = verts.get(k); if (v === undefined) { v = from.length; verts.set(k, v); from.push(i); }
    map[i] = v;
  }
  const idx = g.index, m = idx ? idx.count : n, out: number[] = []; let a0 = 0, a1 = 0;
  const p = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()], e = new THREE.Vector3();
  const area = (i: number, j: number, k: number): number => { p[0].fromBufferAttribute(P, i); p[1].fromBufferAttribute(P, j).sub(p[0]); p[2].fromBufferAttribute(P, k).sub(p[0]); return e.crossVectors(p[1], p[2]).length(); };
  for (let t = 0; t < m; t += 3) {
    const a = idx ? idx.getX(t) : t, b = idx ? idx.getX(t + 1) : t + 1, c = idx ? idx.getX(t + 2) : t + 2, ca = cellOf[a], cb = cellOf[b], cc = cellOf[c];
    a0 += area(a, b, c);
    if (ca === cb || cb === cc || ca === cc) continue;
    out.push(map[a], map[b], map[c]); a1 += area(sum[ca * 6 + 4], sum[cb * 6 + 4], sum[cc * 6 + 4]);
  }
  if (a1 < a0 * (cell > size * 0.2 ? 0.6 : 0.93)) return null;                           // thin parts would vanish: keep the finer level (a whole pebble of a few pixels may lose its roundness)
  const r = new THREE.BufferGeometry();
  for (const [k, at] of Object.entries(g.attributes)) {
    if (isInst(at)) { r.setAttribute(k, at); continue; }
    r.setAttribute(k, pick(at, k === 'position' ? from.map((v) => sum[cellOf[v] * 6 + 4]) : from));
  }
  r.setIndex(out); r.boundingSphere = g.boundingSphere; r.boundingBox = g.boundingBox;
  return r;
}

/** cut a map-wide mesh into cells: the mesh keeps the first one, the others become its children (so era switching still works on the original object) */
function tile(o: THREE.Mesh, size: number): void {
  const im = o as THREE.InstancedMesh, g = o.geometry, buckets = new Map<string, number[]>();
  const put = (x: number, z: number, i: number): void => { const k = `${Math.floor(x / size)},${Math.floor(z / size)}`; let b = buckets.get(k); if (!b) buckets.set(k, b = []); b.push(i); };
  const parts: THREE.Mesh[] = [];
  if (im.isInstancedMesh) {
    const M = im.instanceMatrix.array; for (let i = 0; i < im.count; i++) put(M[i * 16 + 12], M[i * 16 + 14], i);
    for (const ids of buckets.values()) {
      const q = new THREE.BufferGeometry(); q.setIndex(g.index); q.boundingSphere = g.boundingSphere;
      for (const [k, a] of Object.entries(g.attributes)) {
        if (!isInst(a)) { q.setAttribute(k, a); continue; }
        const s = a.itemSize, dst = new Float32Array(ids.length * s); ids.forEach((id, j) => { for (let c = 0; c < s; c++) dst[j * s + c] = a.array[id * s + c]; });
        q.setAttribute(k, new THREE.InstancedBufferAttribute(dst, s));
      }
      const t = new THREE.InstancedMesh(q, o.material, ids.length), tm = new THREE.Matrix4(), tc = new THREE.Color();
      ids.forEach((id, j) => { im.getMatrixAt(id, tm); t.setMatrixAt(j, tm); if (im.instanceColor) { im.getColorAt(id, tc); t.setColorAt(j, tc); } });
      t.computeBoundingSphere(); parts.push(t);
    }
  } else {
    const ix = g.index!, P = g.attributes.position; for (let t = 0; t < ix.count; t += 3) put(P.getX(ix.getX(t)), P.getZ(ix.getX(t)), t);
    const slot = new Int32Array(P.count);
    for (const ids of buckets.values()) {
      const q = new THREE.BufferGeometry(), arr: number[] = [], from: number[] = []; slot.fill(-1);
      for (const t of ids) for (let c = 0; c < 3; c++) { const v = ix.getX(t + c); if (slot[v] < 0) { slot[v] = from.length; from.push(v); } arr.push(slot[v]); }
      for (const [k, a] of Object.entries(g.attributes)) q.setAttribute(k, pick(a, from));
      q.setIndex(arr); q.computeBoundingBox(); q.boundingSphere = q.boundingBox!.getBoundingSphere(new THREE.Sphere()); parts.push(new THREE.Mesh(q, o.material));
    }
  }
  for (const t of parts) { t.name = o.name; t.castShadow = o.castShadow; t.receiveShadow = o.receiveShadow; t.renderOrder = o.renderOrder; t.matrixAutoUpdate = false; }
  const [first, ...rest] = parts; o.geometry = first.geometry;
  if (im.isInstancedMesh) { const f = first as THREE.InstancedMesh; im.count = f.count; im.instanceMatrix = f.instanceMatrix; im.instanceColor = f.instanceColor; im.boundingSphere = f.boundingSphere; }
  if (rest.length) o.add(...rest);
}

interface Item { o: THREE.Mesh; full: THREE.BufferGeometry; /** size (m) of the largest stone, 0 for anything else */ speck: number; lods: { g: THREE.BufferGeometry; cell: number }[] }

export class StaticDetail {
  private items: Item[] = [];
  private next = 0;
  private eye = new THREE.Vector3(1e9, 0, 0); private c = new THREE.Vector3();
  private grid: Float32Array; private gx: number; private gz: number;
  readonly stats = { objects: 0, withDetailLevels: 0, behindHill: 0 };

  /** `height(x, z)` is the mountain surface inside `bounds`; `skip` excludes meshes that move, fade or rewrite their own buffers */
  constructor(roots: THREE.Object3D[], height: (x: number, z: number) => number, private bounds: { x0: number; x1: number; z0: number; z1: number }, skip: (o: THREE.Mesh) => boolean) {
    const STEP = 4;
    this.gx = Math.ceil((bounds.x1 - bounds.x0) / STEP) + 1; this.gz = Math.ceil((bounds.z1 - bounds.z0) / STEP) + 1; this.grid = new Float32Array(this.gx * this.gz);
    for (let j = 0; j < this.gz; j++) for (let i = 0; i < this.gx; i++) this.grid[j * this.gx + i] = height(bounds.x0 + i * STEP, bounds.z0 + j * STEP);
    const found = new Set<THREE.Mesh>();
    for (const r of roots) { r.updateMatrixWorld(true); r.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && m.frustumCulled && !Array.isArray(m.material) && m.geometry.attributes.position && !skip(m)) found.add(m); }); }
    const all = [...found];
    for (const o of all.slice()) {
      const r = sphereOf(o).radius; if (r < 150 || o.userData.ownDetail) continue;
      if ((o as THREE.InstancedMesh).isInstancedMesh ? !/^(boulders|lanterns)$/.test(o.name) : !o.geometry.index || triCount(o.geometry) < 4000) continue;
      tile(o, /terrain/.test(o.name) ? (r > 700 ? r / 1.6 : Math.max(170, r / 3)) : 70); for (const k of o.children) if (k.name === o.name && (k as THREE.Mesh).isMesh && !all.includes(k as THREE.Mesh)) all.push(k as THREE.Mesh);
    }
    // the largest scale any user draws a geometry at decides how coarse it may get
    const scale = new Map<THREE.BufferGeometry, number>(), m4 = new THREE.Matrix4();
    for (const o of all) {
      let s = 1; const im = o as THREE.InstancedMesh;
      if (im.isInstancedMesh) { s = 0; for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, m4); s = Math.max(s, m4.getMaxScaleOnAxis()); } }
      scale.set(o.geometry, Math.max(scale.get(o.geometry) ?? 0, s * o.matrixWorld.getMaxScaleOnAxis()));
    }
    const levels = new Map<unknown, { pos: unknown; lods: Item['lods'] }[]>();                // by triangle list, then corner positions (tiles share the positions, instance sets share both)
    for (const o of all) {
      const g = o.geometry, mat = o.material as THREE.Material, lods: Item['lods'] = [];
      if (triCount(g) >= 250 && sphereOf(o).radius < 120 && !mat.alphaTest && !mat.transparent && !o.userData.ownDetail && g.attributes.normal && !Object.keys(g.morphAttributes).length) {
        const pos = g.attributes.position, key = g.index ?? pos, same = levels.get(key) ?? [], known = same.find((l) => l.pos === pos)?.lods;
        if (known) for (const l of known) { const q = new THREE.BufferGeometry(); for (const [k, a] of Object.entries(l.g.attributes)) q.setAttribute(k, isInst(a) && g.attributes[k] ? g.attributes[k] : a); q.setIndex(l.g.index); q.boundingSphere = g.boundingSphere; lods.push({ g: q, cell: l.cell }); }   // same part, other instances
        else {
          let src = g; const s = Math.max(scale.get(g) ?? 1, 1e-4);
          for (const cell of CELLS) { const q = coarsen(src, cell / s); if (!q) continue; if (triCount(q) < triCount(src) * 0.7) { lods.push({ g: q, cell }); src = q; } }
          levels.set(key, [...same, { pos, lods }]);
        }
      }
      if (lods.length) this.stats.withDetailLevels++;
      const grain = (o as THREE.InstancedMesh).isInstancedMesh ? 2 * (g.boundingSphere ?? (g.computeBoundingSphere(), g.boundingSphere!)).radius * (scale.get(g) ?? 1) : 0;
      this.items.push({ o, full: g, speck: grain < 0.4 ? grain : 0, lods });
    }
    this.stats.objects = this.items.length;
  }

  private behindHill(c: THREE.Vector3, r: number): boolean {
    const e = this.eye, dx = c.x - e.x, dz = c.z - e.z, d = Math.sqrt(dx * dx + dz * dz); if (r > 60 || d - r < HILL_MIN) return false;
    const { x0, z0 } = this.bounds, { gx, gz, grid } = this, ey = e.y + 1.2, top = c.y + r - ey, n = Math.floor((d - r) / 4);   // the eye is taken higher than it is: jumping never reveals a gap
    for (let k = -1; k <= 1; k += 0.5) {
      const tx = dx - (dz / d) * k * r, tz = dz + (dx / d) * k * r; let blocked = false;
      for (let i = 1; i < n && !blocked; i++) {
        const t = i * 4 / d, u = (e.x + tx * t - x0) / 4, v = (e.z + tz * t - z0) / 4, iu = Math.floor(u), iv = Math.floor(v);
        if (iu < 0 || iv < 0 || iu >= gx - 1 || iv >= gz - 1) continue;
        const o = iv * gx + iu;
        blocked = Math.min(grid[o], grid[o + 1], grid[o + gx], grid[o + gx + 1]) > ey + top * t + 0.5;
      }
      if (!blocked) return false;
    }
    return true;
  }

  /** `coarse` > 1 uses the coarser copies earlier (quality tier); `pixelsPerRadian`: drawing-buffer height / (2 tan(fov / 2)). A share of the list is looked at per frame, all of it after a teleport. */
  update(eye: THREE.Vector3, pixelsPerRadian: number, coarse: number): void {
    const n = this.items.length, count = eye.distanceToSquared(this.eye) > 64 ? n : Math.min(PER_FRAME, n); this.eye.copy(eye);
    for (let q = 0; q < count; q++) {
      const it = this.items[this.next]; this.next = (this.next + 1) % n;
      const s = sphereOf(it.o), r = s.radius; this.c.copy(s.center).applyMatrix4(it.o.matrixWorld);
      const gap = Math.max(0, this.c.distanceTo(eye) - r), hide = (it.speck > 0 && it.speck * pixelsPerRadian < SPECK * gap) || this.behindHill(this.c, r);
      if (hide === it.o.layers.isEnabled(0)) { if (hide) it.o.layers.disable(0); else it.o.layers.enable(0); this.stats.behindHill += hide ? 1 : -1; }
      if (!it.lods.length) continue;
      const px = (gap / pixelsPerRadian) * PIXEL * coarse; let g = it.full;
      for (const l of it.lods) if (l.cell < px) g = l.g;
      if (it.o.geometry !== g) it.o.geometry = g;
    }
  }
}
