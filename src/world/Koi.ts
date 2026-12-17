import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../core/noise';
import { sharedUniforms } from '../materials/Weathering';
import type { KoiObstacle } from './Garden';

/**
 * A school of koi (<= 24) as ONE InstancedMesh. Body (a lathe-sculpted spindle), forked tail and pectoral fins are one
 * geometry; the swim undulation of the body, the tail sweep and the pectoral-fin flapping run entirely in the vertex
 * shader (per-instance phase / swim rate). CPU work is just boid-style steering per fish: wander + separation from the
 * others + avoidance of the stone ridge and islets + a soft pond-edge wall. Fish within 30 m of the player
 * step at the full frame rate; farther fish step at ~15 Hz, staggered so they never all update on the same frame.
 *
 * `loadModel()` swaps the built-in procedural fish for three sculpted koi from the supplied "Koi Fish" FBX (baked by
 * scripts/bake-koi.mjs: koiA plain orange, koiB orange / white / red mottle, koiC red and white). They share one material, so
 * the school is three instanced draws; the same vertex-shader swim runs on them.
 */
export const MAX_KOI = 24;

export class KoiSchool {
  readonly group = new THREE.Group();
  /** the first (or only) instanced mesh */
  mesh: THREE.InstancedMesh;
  private meshes: THREE.InstancedMesh[] = [];
  private rates: THREE.InstancedBufferAttribute[] = [];
  private nV = 1;
  private n: number;
  private px: Float32Array; private pz: Float32Array; private vx: Float32Array; private vz: Float32Array; private yaw: Float32Array;
  private ph: Float32Array; private spd: Float32Array; private acc: Float32Array; private depth: Float32Array;
  private frame = 0;
  private m4 = new THREE.Matrix4(); private q = new THREE.Quaternion(); private p = new THREE.Vector3(); private sc = new THREE.Vector3(); private up = new THREE.Vector3(0, 1, 0);

  constructor(private center: { x: number; z: number }, private radius: number, private waterY: number, private obstacles: KoiObstacle[], count = 18) {
    this.n = Math.min(MAX_KOI, count);
    const n = this.n, rnd = mulberry32(2718);
    this.px = new Float32Array(n); this.pz = new Float32Array(n); this.vx = new Float32Array(n); this.vz = new Float32Array(n); this.yaw = new Float32Array(n);
    this.ph = new Float32Array(n); this.spd = new Float32Array(n); this.acc = new Float32Array(n); this.depth = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const a = rnd() * 6.28, r = Math.sqrt(rnd()) * (radius - 1.0);
      this.px[i] = Math.cos(a) * r; this.pz[i] = Math.sin(a) * r;
      const h = rnd() * 6.28; this.spd[i] = 0.35 + rnd() * 0.4; this.vx[i] = Math.sin(h) * this.spd[i]; this.vz[i] = Math.cos(h) * this.spd[i];
      this.ph[i] = rnd() * 6.28; this.depth[i] = 0.12 + rnd() * 0.10;   // between the surface and the basin floor
    }
    const geo = koiGeometry();
    const rate = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) { rate[i * 2] = this.ph[i]; rate[i * 2 + 1] = 1; }
    const rateAttr = new THREE.InstancedBufferAttribute(rate, 2); rateAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('aKoi', rateAttr);
    const mat = new THREE.MeshStandardMaterial({ map: koiTexture(), roughness: 0.38, metalness: 0.12, side: THREE.DoubleSide });
    koiSwim(mat, 'koi-swim', 0.032);
    this.mesh = new THREE.InstancedMesh(geo, mat, n);
    this.mesh.name = 'koi'; this.mesh.frustumCulled = false; this.mesh.castShadow = false;
    const c = new THREE.Color(), hues: number[] = [0xffffff, 0xffb070, 0xe8e0d0, 0xff8a4a, 0xd8d0c0, 0xffc890];
    for (let i = 0; i < n; i++) this.mesh.setColorAt(i, c.setHex(hues[i % hues.length]));
    this.meshes = [this.mesh]; this.rates = [rateAttr];
    this.group.add(this.mesh);
    this.stepAll(0.016, true);
  }

  /** debug: world position and yaw of fish `i` */
  probe(i: number): number[] {
    const v = i % this.nV, s = (i / this.nV) | 0, m = this.meshes[v], p = new THREE.Vector3();
    m.getMatrixAt(s, this.m4); this.m4.premultiply(m.matrixWorld); p.setFromMatrixPosition(this.m4);
    const f = new THREE.Vector3(0, 0, 1).transformDirection(this.m4);
    return [p.x, p.y, p.z, Math.atan2(f.x, f.z), v];
  }

  /** total koi in the school */
  get count(): number { return this.n; }

  /** swap the procedural fish for the three baked koi (see scripts/bake-koi.mjs); on any failure the built-in fish stay */
  async loadModel(base: string): Promise<void> {
    const names = ['koiA', 'koiB', 'koiC'];
    const get = async (u: string): Promise<Response> => { const r = await fetch(base + u); if (!r.ok) throw new Error(u + ' ' + r.status); return r; };
    const metas = await Promise.all(names.map(async (k) => (await get(k + '.json')).json() as Promise<KoiMeta>));
    const bins = await Promise.all(names.map(async (k) => (await get(k + '.bin')).arrayBuffer()));
    const tl = new THREE.TextureLoader(), [map, alpha] = await Promise.all([tl.loadAsync(base + metas[0].maps.color), tl.loadAsync(base + metas[0].maps.opacity)]);
    map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
    const geos = metas.map((m, k) => {
      const N = m.verts, buf = bins[k]; let o = 0;
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(buf, o, N * 3), 3)); o += N * 12;
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(buf, o, N * 3), 3)); o += N * 12;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(buf, o, N * 2), 2)); o += N * 8;
      g.setAttribute('aFin', new THREE.BufferAttribute(new Float32Array(buf, o, N), 1)); o += N * 4;
      g.setIndex(new THREE.BufferAttribute(new Uint16Array(buf, o, m.indices), 1));
      g.computeBoundingSphere();
      return g;
    });
    const mat = new THREE.MeshStandardMaterial({ map, alphaMap: alpha, alphaTest: 0.35, alphaToCoverage: true, roughness: 0.34, metalness: 0.08, side: THREE.DoubleSide });
    koiSwim(mat, 'koi-swim-model', 0.05);
    const V = geos.length, n = this.n, meshes: THREE.InstancedMesh[] = [], rates: THREE.InstancedBufferAttribute[] = [];
    const tints = [0xffffff, 0xfff1e6, 0xffe8d8, 0xf6f6ff, 0xfff7ef, 0xffeee0], c = new THREE.Color();
    for (let v = 0; v < V; v++) {
      const cnt = Math.max(0, Math.floor((n - 1 - v) / V) + 1);
      const attr = new THREE.InstancedBufferAttribute(new Float32Array(cnt * 2), 2); attr.setUsage(THREE.DynamicDrawUsage);
      geos[v].setAttribute('aKoi', attr);
      const im = new THREE.InstancedMesh(geos[v], mat, cnt);
      im.name = 'koi-' + names[v]; im.frustumCulled = false; im.castShadow = false;
      for (let s = 0; s < cnt; s++) im.setColorAt(s, c.setHex(tints[(s + v * 2) % tints.length]));
      meshes.push(im); rates.push(attr);
    }
    const old = this.mesh;
    this.group.remove(old); old.geometry.dispose(); (old.material as THREE.Material).dispose(); old.dispose();
    this.meshes = meshes; this.rates = rates; this.nV = V; this.mesh = meshes[0];
    for (const m of meshes) this.group.add(m);
    this.stepAll(0.016, true);
    for (const a of rates) a.needsUpdate = true;
  }

  /** advance the school; `dist` = distance from the player to the pond */
  update(dt: number, dist: number): void {
    this.group.visible = dist < 75;                    // a fish is under two pixels long in the water beyond that
    if (!this.group.visible) return;
    this.frame++;
    const full = dist < 30;
    let any = false;
    for (let i = 0; i < this.n; i++) {
      this.acc[i] += dt;
      if (!full && ((this.frame + i) & 3) !== 0) continue;   // staggered ~15 Hz beyond 30 m
      this.step(i, Math.min(this.acc[i], 0.2)); this.acc[i] = 0; any = true;
    }
    if (any) { for (const m of this.meshes) m.instanceMatrix.needsUpdate = true; for (const a of this.rates) a.needsUpdate = true; }
  }

  private stepAll(dt: number, write: boolean): void { for (let i = 0; i < this.n; i++) this.step(i, dt); if (write) for (const m of this.meshes) m.instanceMatrix.needsUpdate = true; }

  private step(i: number, dt: number): void {
    const x = this.px[i], z = this.pz[i];
    let ax = 0, az = 0;
    // wander: slowly drifting heading preference
    const t = performance.now() * 0.001 + this.ph[i] * 7;
    const wa = Math.atan2(this.vx[i], this.vz[i]) + Math.sin(t * 0.35) * 0.9 + Math.sin(t * 0.13) * 0.6;
    ax += Math.sin(wa) * 0.5; az += Math.cos(wa) * 0.5;
    // separation from other koi
    for (let j = 0; j < this.n; j++) {
      if (j === i) continue;
      const dx = x - this.px[j], dz = z - this.pz[j], d2 = dx * dx + dz * dz;
      if (d2 < 1.0 && d2 > 1e-4) { const d = Math.sqrt(d2), k = (1 - d) * 1.6 / d; ax += dx * k; az += dz * k; }
    }
    // obstacle avoidance: ridge samples, islets
    for (const o of this.obstacles) {
      const dx = x - o.x, dz = z - o.z, rr = o.r + 0.55, d2 = dx * dx + dz * dz;
      if (d2 < rr * rr && d2 > 1e-4) { const d = Math.sqrt(d2), k = ((rr - d) / rr) * 2.4 / d; ax += dx * k; az += dz * k; }
    }
    // soft pond wall
    const rd = Math.sqrt(x * x + z * z), lim = this.radius - 0.75;
    if (rd > lim) { const k = (rd - lim) * 3.0 / rd; ax -= x * k; az -= z * k; }
    // turn toward the combined steering, limited rate; cruise at the fish's own speed
    const sp = this.spd[i], al = Math.sqrt(ax * ax + az * az) || 1;
    const tx = (ax / al) * sp, tz = (az / al) * sp, k = Math.min(1, 2.6 * dt);
    this.vx[i] += (tx - this.vx[i]) * k; this.vz[i] += (tz - this.vz[i]) * k;
    const v = Math.sqrt(this.vx[i] * this.vx[i] + this.vz[i] * this.vz[i]);
    if (v > sp * 1.2) { this.vx[i] *= sp * 1.2 / v; this.vz[i] *= sp * 1.2 / v; }
    this.px[i] = x + this.vx[i] * dt; this.pz[i] = z + this.vz[i] * dt;
    // hard clamp inside the pond (never through the curb)
    const r2 = Math.sqrt(this.px[i] * this.px[i] + this.pz[i] * this.pz[i]);
    if (r2 > this.radius - 0.5) { const s = (this.radius - 0.5) / r2; this.px[i] *= s; this.pz[i] *= s; }
    const yawT = Math.atan2(this.vx[i], this.vz[i]);
    let dy = yawT - this.yaw[i]; dy = Math.atan2(Math.sin(dy), Math.cos(dy));
    this.yaw[i] += dy * Math.min(1, 6 * dt);
    const mv = i % this.nV, ms = (i / this.nV) | 0;
    this.rates[mv].setY(ms, 0.6 + Math.min(1.6, v / 0.5));
    this.rates[mv].setX(ms, this.ph[i]);
    const y = this.waterY - this.depth[i] + Math.sin(t * 0.8) * 0.02;
    this.q.setFromAxisAngle(this.up, this.yaw[i]);
    const s = 0.85 + (this.ph[i] % 1) * 0.5;
    this.meshes[mv].setMatrixAt(ms, this.m4.compose(this.p.set(this.center.x + this.px[i], y, this.center.z + this.pz[i]), this.q, this.sc.set(s, s, s)));
  }

  dispose(): void { const mats = new Set<THREE.Material>(); for (const m of this.meshes) { m.geometry.dispose(); mats.add(m.material as THREE.Material); m.dispose(); } mats.forEach((m) => m.dispose()); }
}

interface KoiMeta { verts: number; indices: number; maps: { color: string; opacity: string } }

/** swim undulation (travelling wave growing toward the tail) + pectoral-fin flap, in the vertex shader; `amp` = side-to-side amplitude in metres */
function koiSwim(mat: THREE.MeshStandardMaterial, key: string, amp: number): void {
  mat.customProgramCacheKey = () => key;
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uTime = sharedUniforms.uTime;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uTime; attribute vec2 aKoi; attribute float aFin;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
{
  float swim = uTime * (2.4 + 3.2 * aKoi.y) + aKoi.x;
  float tailK = clamp(-position.z * 2.6, 0.0, 2.2);                       // 0 at the head, 1 at the rump, more on the caudal fin
  transformed.x += sin(swim - position.z * 8.0) * ${amp.toFixed(3)} * (0.12 + tailK * tailK * 0.55);
  transformed.y += aFin * sin(swim * 0.9 + aKoi.x) * 0.034 * abs(position.x * 9.0);   // pectoral fins flap
}`);
  };
}

/** body + forked tail + pectoral fins + dorsal; head toward +z, length ~0.75 m; `aFin` marks the flapping fins */
function koiGeometry(): THREE.BufferGeometry {
  const prof: THREE.Vector2[] = [];
  for (let i = 0; i <= 16; i++) { const t = i / 16, r = 0.088 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.98 + 0.02)), 0.72) * (1.05 - 0.45 * t); prof.push(new THREE.Vector2(Math.max(r, 0.004), -0.34 + t * 0.7)); }
  const body = new THREE.LatheGeometry(prof, 14); body.rotateX(Math.PI / 2); body.scale(1, 0.78, 1);
  const parts: THREE.BufferGeometry[] = [body];
  const flat = (shape: THREE.Shape, mapFn: (g: THREE.BufferGeometry) => void): THREE.BufferGeometry => { const g = new THREE.ShapeGeometry(shape, 8); mapFn(g); return g; };
  // forked caudal tail fin (vertical plane, behind the body)
  const ts = new THREE.Shape(); ts.moveTo(0, 0); ts.quadraticCurveTo(0.12, 0.13, 0.30, 0.17); ts.quadraticCurveTo(0.2, 0.04, 0.19, 0); ts.quadraticCurveTo(0.2, -0.04, 0.30, -0.17); ts.quadraticCurveTo(0.12, -0.13, 0, 0);
  parts.push(flat(ts, (g) => { g.rotateY(Math.PI / 2); g.translate(0, 0, -0.32); }));
  // pectoral fins (horizontal plane, either side, swept back)
  for (const sx of [-1, 1]) {
    const ps = new THREE.Shape(); ps.moveTo(0, 0); ps.quadraticCurveTo(0.05, -0.02, 0.13, -0.09); ps.quadraticCurveTo(0.07, -0.01, 0, 0.04); ps.closePath();
    parts.push(flat(ps, (g) => { g.rotateX(-Math.PI / 2); if (sx < 0) g.scale(-1, 1, 1); g.translate(sx * 0.055, -0.03, 0.15); }));
  }
  // dorsal fin
  const ds = new THREE.Shape(); ds.moveTo(0, 0); ds.quadraticCurveTo(0.12, 0.09, 0.26, 0.02); ds.lineTo(0.26, 0); ds.closePath();
  parts.push(flat(ds, (g) => { g.rotateY(Math.PI / 2); g.translate(0, 0.07, 0.12); }));
  const merged = mergeGeometries(parts.map((g) => (g.index ? g.toNonIndexed() : g)), false)!;
  // flag the two pectoral fins (parts 2 and 3) for the flapping animation
  const arr = new Float32Array(merged.attributes.position.count); let o = 0;
  parts.forEach((g, k) => { const cnt = g.index ? g.index.count : g.attributes.position.count; for (let i = 0; i < cnt; i++) arr[o++] = k === 2 || k === 3 ? 1 : 0; });
  merged.setAttribute('aFin', new THREE.BufferAttribute(arr, 1));
  if (!merged.attributes.uv) merged.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(merged.attributes.position.count * 2), 2));
  merged.computeVertexNormals();
  return merged;
}

/** orange / red / black patches on white, wrapped around the body (u around, v tail -> head) */
function koiTexture(): THREE.CanvasTexture {
  const W = 256, H = 128, c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d')!;
  g.fillStyle = '#f4f1ea'; g.fillRect(0, 0, W, H);
  const rnd = mulberry32(99);
  for (let i = 0; i < 9; i++) {
    const x = rnd() * W, y = 8 + rnd() * (H - 16), rx = 14 + rnd() * 34, ry = 10 + rnd() * 24, col = rnd() < 0.22 ? '#1d1c1c' : rnd() < 0.5 ? '#e0501f' : '#f08a2a';
    for (const dx of [-W, 0, W]) { g.fillStyle = col; g.beginPath(); g.ellipse(x + dx, y, rx, ry, rnd() * 3, 0, Math.PI * 2); g.fill(); }
  }
  g.fillStyle = '#ffffff22'; for (let i = 0; i < 400; i++) g.fillRect(rnd() * W, rnd() * H, 1.5, 1.5);   // scale sheen
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}
