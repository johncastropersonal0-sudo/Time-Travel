import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../core/noise';
import type { World } from './World';

/**
 * Big cherry trees round the tree house, in every era: one instanced set of its own (the 1900 cedars and the path cherry trees are untouched).
 * They stand only in the south, south-west and west, so that nothing stands in the view from the room window and the ending camera (north), or from the
 * east balcony. Quality tiers change how the crown is made: high = many soft blobs with petal-like flecks, medium = fewer and simpler, low = three plain lumps.
 * They grow up from nothing whenever the era changes (a few matrix writes for about 4 s).
 */
type Tier = 'low' | 'medium' | 'high';
const SIZE = [1.1, 0.8, 1.0, 1.2];                       // by era: 0 modern, 1 Edo, 2 Meiji, 3 2126
const GLOW = [0.3, 0.26, 0.3, 0.5];
const back = (x: number): number => 1 + 2.2 * Math.pow(x - 1, 3) + 1.2 * Math.pow(x - 1, 2);
const deg = Math.PI / 180;

export class HouseBlossoms {
  readonly mesh: THREE.InstancedMesh;
  private mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, emissive: 0x8a3a52, emissiveIntensity: 0.3 });
  private base: { p: THREE.Vector3; yaw: number; sc: number; delay: number }[] = [];
  private era = -1; private t = 99; private done = true; private tier: Tier;
  /** where the trees stand (x, z, crown radius), for tests */
  readonly spots: [number, number, number][] = [];

  constructor(world: World, cx: number, cz: number, eyeY: number, outside: THREE.Vector3, tier: Tier) {
    this.tier = tier;
    const r = mulberry32(5150), N = 9;
    const o = world.path.nearest(outside.x, outside.z), seg = new THREE.Vector2(o.px - outside.x, o.pz - outside.z), segL = Math.max(0.01, seg.length());
    const nearDoorPath = (x: number, z: number): boolean => { const t = Math.max(0, Math.min(1, ((x - outside.x) * seg.x + (z - outside.z) * seg.y) / (segL * segL))); return Math.hypot(x - (outside.x + seg.x * t), z - (outside.z + seg.y * t)) < 6; };
    let tries = 0;
    while (this.spots.length < N && tries++ < 4000) {
      const d = 18 + r() * 18, a = (125 + r() * 155) * deg, R = 5.2;                       // a = bearing from north, turning east: 125 .. 280 degrees = south, south-west, west
      const sub = Math.asin(Math.min(1, R * 1.25 / d)) / deg, bd = a / deg;
      if (bd < 125 + sub || bd > 285 - sub) continue;                                       // north cone (+-75) and east cone (+-35 round east) stay clear, with the width of the crown
      const x = cx + Math.sin(a) * d, z = cz - Math.cos(a) * d;
      const nr = world.path.nearest(x, z);
      if (world.terrainAt(x, z) + 11.2 > eyeY - 1.5) continue;                                // a full-grown crown stays well below the eye line of the balcony and the window
      if (nr.d < nr.hw + 5 || world.nearPad(x, z, 6) || nearDoorPath(x, z)) continue;
      if (this.spots.some((s) => Math.hypot(s[0] - x, s[1] - z) < 9)) continue;
      this.spots.push([x, z, R]);
    }
    this.mesh = new THREE.InstancedMesh(this.build(tier), this.mat, Math.max(1, this.spots.length));
    this.mesh.name = 'house-blossoms'; this.mesh.castShadow = false; this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.mesh.layers.disable(1);
    for (const [x, z] of this.spots) {
      const sc = 0.95 + r() * 0.35; this.base.push({ p: new THREE.Vector3(x, world.terrainAt(x, z) - 0.1, z), yaw: r() * 6.283, sc, delay: r() * 1.4 });
      world.colliders.addCircle(x, z, 0.6 * sc);
    }
    this.mesh.count = this.spots.length;
  }

  /** the crown and trunk for a tier */
  private build(tier: Tier): THREE.BufferGeometry {
    const r = mulberry32(77), parts: THREE.BufferGeometry[] = [];
    const paint = (g: THREE.BufferGeometry, col: (k: number, p: THREE.BufferAttribute) => THREE.Color): THREE.BufferGeometry => {
      const p = g.attributes.position as THREE.BufferAttribute, a = new Float32Array(p.count * 3);
      for (let i = 0; i < p.count; i++) { const c = col(i, p); a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
      g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g.index ? g.toNonIndexed() : g;
    };
    const bark = new THREE.Color(0x4a3426);
    const trunk = new THREE.CylinderGeometry(0.28, 0.55, 5.2, tier === 'low' ? 5 : 8, 1); trunk.translate(0, 2.6, 0); trunk.deleteAttribute('uv'); parts.push(paint(trunk, () => bark));
    const nb = tier === 'high' ? 18 : tier === 'medium' ? 8 : 3, detail = tier === 'high' ? 4 : tier === 'medium' ? 2 : 1;
    if (tier !== 'low') for (let i = 0; i < 3; i++) {                                     // three limbs
      const a = i * 2.1 + 0.4, limb = new THREE.CylinderGeometry(0.1, 0.2, 3, 6, 1); limb.translate(0, 1.5, 0); limb.rotateZ(-0.7); limb.rotateY(a); limb.translate(0, 4.3, 0); limb.deleteAttribute('uv'); parts.push(paint(limb, () => bark));
    }
    const pinks = [0xf2b4c8, 0xe99ab4, 0xf8cbd8, 0xdc88a6], pale = new THREE.Color(0xfde6ee), deep = new THREE.Color(0xc4708e), cc = new THREE.Color();
    for (let i = 0; i < nb; i++) {
      let b: THREE.BufferGeometry = new THREE.IcosahedronGeometry(1.9 + r() * 1.5, detail); b.deleteAttribute('normal'); b.deleteAttribute('uv'); b = mergeVertices(b); const p = b.attributes.position as THREE.BufferAttribute;
      if (tier !== 'low') for (let k = 0; k < p.count; k++) {                              // a soft, lumpy surface
        const j = 1 + 0.1 * Math.sin(p.getX(k) * 2.3 + p.getY(k) * 1.7 + i) + (tier === 'high' ? 0.08 * Math.sin(p.getZ(k) * 7.3 + p.getX(k) * 5.1) + 0.05 * Math.sin(p.getY(k) * 11.7 + p.getZ(k) * 9.3 + i * 2) : 0);
        p.setXYZ(k, p.getX(k) * j, p.getY(k) * j * 0.85, p.getZ(k) * j);
      }
      const spread = nb <= 3 ? 1.6 : 3.6; b.translate((r() - 0.5) * spread * 2, 6.2 + r() * (nb <= 3 ? 1.2 : 2.6), (r() - 0.5) * spread * 2); b.computeVertexNormals();
      const base = new THREE.Color(pinks[i % 4]);
      parts.push(paint(b, (k, pp) => {
        const up = Math.min(1, Math.max(0, (pp.getY(k) - 4.5) / 7)), fl = tier === 'high' ? Math.sin(pp.getX(k) * 13 + pp.getZ(k) * 17 + pp.getY(k) * 9) : 0;
        return cc.copy(base).lerp(deep, (1 - up) * (tier === 'low' ? 0.2 : 0.5)).lerp(pale, up * 0.4 + Math.max(0, fl) * 0.25);
      }));
    }
    const out = mergeGeometries(parts)!; out.scale(0.55, 0.55, 0.55); return out;
  }

  /** a quality tier changed: a simpler or richer crown */
  setTier(tier: Tier): void { if (tier === this.tier) return; this.tier = tier; this.mesh.geometry.dispose(); this.mesh.geometry = this.build(tier); }

  /** every frame: grow when the era changes */
  update(dt: number, era: number): void {
    if (era !== this.era) { const first = this.era < 0; this.era = era; this.t = first ? 99 : 0; this.done = false; }
    this.mat.emissiveIntensity = (GLOW[era] ?? 0.3) * this.glow;
    if (this.done) return;
    this.t += dt; const m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), v = new THREE.Vector3(), size = SIZE[era] ?? 1;
    this.base.forEach((b, i) => {
      const k = Math.min(1, Math.max(0, (this.t - b.delay) / 3)), g = k <= 0 ? 0.001 : back(k) * size * b.sc;
      m.compose(b.p, q.setFromAxisAngle(up, b.yaw), v.set(g, g * (0.85 + 0.15 * k), g)); this.mesh.setMatrixAt(i, m);
    });
    this.mesh.instanceMatrix.needsUpdate = true; if (this.t > 4.8) this.done = true;
  }
  private glow = 1;
  /** `dark` 0 day .. 1 night: the crowns stop glowing by themselves; `tint` the colour of the season */
  look(dark: number, tint: THREE.Color): void { this.glow = 1 - 0.85 * dark; this.mat.color.copy(tint); this.mat.emissive.setHex(0x8a3a52).multiply(tint); }
  dispose(): void { this.mesh.geometry.dispose(); this.mat.dispose(); this.mesh.removeFromParent(); }
}
