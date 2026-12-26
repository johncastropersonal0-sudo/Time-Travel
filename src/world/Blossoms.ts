import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../core/noise';
import type { World } from './World';

/**
 * Cherry trees along the path in Edo and Meiji (the pink canopy in the benchmark pictures). One merged mesh, one draw call, instanced.
 * These are extra to the 1900 cedars, which are untouched. The quality tier sets how many are drawn.
 */
/** how big the cherry trees stand in each era (index: 0 modern, 1 Edo, 2 Meiji, 3 2126): young in Edo, full in Meiji, old and wide in our time, huge and glowing in 2126 */
const SIZE = [1.45, 0.6, 1.0, 1.9], GLOW = [0.34, 0.3, 0.34, 0.55];
const back = (x: number): number => 1 + 2.2 * Math.pow(x - 1, 3) + 1.2 * Math.pow(x - 1, 2);   // ease-out with a little overshoot: the crown swells and settles
export class Blossoms {
  readonly mesh: THREE.InstancedMesh;
  private total: number; private base: { p: THREE.Vector3; yaw: number; sc: number; sy: number; delay: number }[] = []; private era = -1; private t = 99; private done = true;
  private geo: THREE.BufferGeometry; private mat: THREE.MeshStandardMaterial;

  constructor(world: World, count = 44) {
    const r = mulberry32(2026), parts: THREE.BufferGeometry[] = [];
    const paint = (g: THREE.BufferGeometry, c: THREE.Color): THREE.BufferGeometry => {
      const n = g.attributes.position.count, a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
      g.setAttribute('color', new THREE.BufferAttribute(a, 3));
      return g.index ? g.toNonIndexed() : g;
    };
    const trunk = new THREE.CylinderGeometry(0.16, 0.3, 3.4, 7, 1); trunk.translate(0, 1.7, 0); trunk.deleteAttribute('uv');
    parts.push(paint(trunk, new THREE.Color(0x4a3426)));
    const pinks = [0xf2b4c8, 0xe99ab4, 0xf8cbd8, 0xdc88a6];
    for (let i = 0; i < 12; i++) {
      let b: THREE.BufferGeometry = new THREE.IcosahedronGeometry(0.9 + r() * 0.8, 3); b.deleteAttribute('normal'); b.deleteAttribute('uv'); b = mergeVertices(b); const p = b.attributes.position;
      for (let k = 0; k < p.count; k++) { const j = 1 + 0.12 * Math.sin(p.getX(k) * 3.1 + p.getY(k) * 2.3 + i) + 0.1 * Math.sin(p.getZ(k) * 9.3 + p.getX(k) * 7.1) + 0.06 * Math.sin(p.getY(k) * 13.7 + p.getZ(k) * 11.3 + i * 2); p.setXYZ(k, p.getX(k) * j, p.getY(k) * j * 0.8, p.getZ(k) * j); }
      p.needsUpdate = true;
      b.translate((r() - 0.5) * 3.6, 3.6 + r() * 2.0, (r() - 0.5) * 3.6);
      b.computeVertexNormals();
      // softness: lighter on top, deeper underneath, scattered paler and deeper flecks like petals in light
      const base = new THREE.Color(pinks[i % 4]), cc = new THREE.Color(), pale = new THREE.Color(0xfde6ee), deep = new THREE.Color(0xc4708e);
      const col = new Float32Array(p.count * 3);
      for (let k = 0; k < p.count; k++) {
        const up = Math.min(1, Math.max(0, (p.getY(k) + 1) / 2)), fl = Math.sin(p.getX(k) * 17 + p.getZ(k) * 23 + p.getY(k) * 11);
        cc.copy(base).lerp(deep, (1 - up) * 0.5).lerp(pale, up * 0.4 + Math.max(0, fl) * 0.25);
        col[k * 3] = cc.r; col[k * 3 + 1] = cc.g; col[k * 3 + 2] = cc.b;
      }
      b.setAttribute('color', new THREE.BufferAttribute(col, 3));
      parts.push(b.index ? b.toNonIndexed() : b);
    }
    this.geo = mergeGeometries(parts)!;
    this.mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, emissive: 0x8a3a52, emissiveIntensity: 0.34 });
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, count);
    this.mesh.name = 'blossoms'; this.mesh.castShadow = false; this.mesh.receiveShadow = true;
    const P = world.path, m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
    let n = 0, tries = 0;
    while (n < count && tries++ < 900) {
      const s = r() * P.total, seg = P.segAt(s), pt = P.pointAt(s), tg = P.tangentAt(s);
      const lat = (r() < 0.5 ? -1 : 1) * (seg.width / 2 + 4.5 + r() * 9), x = pt.x - tg.z * lat, z = pt.z + tg.x * lat;
      const nr = P.nearest(x, z);
      if (nr.d < nr.hw + 3.6 || world.nearPad(x, z, 5)) continue;
      const sc = 0.85 + r() * 0.6;
      m.compose(new THREE.Vector3(x, world.terrainAt(x, z) - 0.05, z), q.setFromAxisAngle(up, r() * 6.283), new THREE.Vector3(sc, sc * (0.9 + r() * 0.3), sc));
      this.base.push({ p: new THREE.Vector3(x, world.terrainAt(x, z) - 0.05, z), yaw: r() * 6.283, sc, sy: 0.9 + r() * 0.3, delay: r() * 1.4 });
      this.mesh.setMatrixAt(n++, m);
    }
    this.total = this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true; this.mesh.frustumCulled = false;
  }
  /** every frame: when the era changes the trees grow up from nothing to that era's size, one after another (a few hundred matrix writes for about 4 s, then nothing) */
  update(dt: number, era: number): void {
    if (era !== this.era) { const first = this.era < 0; this.era = era; this.t = first ? 99 : 0; this.done = false; }
    this.mat.emissiveIntensity = (GLOW[era] ?? 0.34) * this.glow;
    if (this.done) return;
    this.t += dt; const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), size = SIZE[era] ?? 1;
    this.base.forEach((b, i) => {
      const k = Math.min(1, Math.max(0, (this.t - b.delay) / 2.6)), g = k <= 0 ? 0.001 : back(k) * size * b.sc;
      m.compose(b.p, q.setFromAxisAngle(up, b.yaw), v.set(g, g * b.sy * (0.85 + 0.15 * k), g)); this.mesh.setMatrixAt(i, m);
    });
    this.mesh.instanceMatrix.needsUpdate = true; if (this.t > 4.2) this.done = true;
  }
  /** quality tier: fraction drawn */
  setScale(k: number): void { this.mesh.count = Math.max(1, Math.round(this.total * k)); }
  private glow = 1;
  /** `dark` 0 day .. 1 night: the crowns stop glowing by themselves; `tint` the colour of the season */
  look(dark: number, tint: THREE.Color): void { this.glow = 1 - 0.85 * dark; this.mat.color.copy(tint); this.mat.emissive.setHex(0x8a3a52).multiply(tint); }
  dispose(): void { this.geo.dispose(); this.mat.dispose(); }
}
