import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../core/noise';
import type { World } from './World';

/**
 * Cherry trees along the path in Edo and Meiji (the pink canopy in the benchmark pictures). One merged mesh, one draw call, instanced.
 * These are extra to the 1900 cedars, which are untouched. The quality tier sets how many are drawn.
 */
export class Blossoms {
  readonly mesh: THREE.InstancedMesh;
  private total: number;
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
    for (let i = 0; i < 6; i++) {
      let b: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1.5 + r() * 0.9, 2); b.deleteAttribute('normal'); b.deleteAttribute('uv'); b = mergeVertices(b); const p = b.attributes.position;
      for (let k = 0; k < p.count; k++) { const j = 1 + 0.14 * Math.sin(p.getX(k) * 3.1 + p.getY(k) * 2.3 + i) + 0.07 * Math.sin(p.getZ(k) * 7.3 + p.getX(k) * 5.1); p.setXYZ(k, p.getX(k) * j, p.getY(k) * j * 0.8, p.getZ(k) * j); }
      p.needsUpdate = true;
      b.translate((r() - 0.5) * 2.6, 3.9 + r() * 1.6, (r() - 0.5) * 2.6);
      b.computeVertexNormals();
      parts.push(paint(b, new THREE.Color(pinks[i % 4])));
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
      this.mesh.setMatrixAt(n++, m);
    }
    this.total = this.mesh.count = n;
    this.mesh.instanceMatrix.needsUpdate = true; this.mesh.frustumCulled = false;
  }
  /** quality tier: fraction drawn */
  setScale(k: number): void { this.mesh.count = Math.max(1, Math.round(this.total * k)); }
  dispose(): void { this.geo.dispose(); this.mat.dispose(); }
}
