import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { AudioEngine } from '../audio/Audio';
import type { Text } from '../packs/schema';
import type { Things } from '../ui/Things';

export type RiteId = 'wash' | 'bow' | 'coin' | 'bell' | 'lantern';
const T = (en: string, ja: string): Text => ({ en, ja });
/** eras in which the halls and the water pavilion stand (in 2126 their roofs have come down) */
const STANDING = 7;

/**
 * What visitors do at a shrine: wash the hands, bow at the gate, toss a coin, ring the bell with its rope, light a lantern. Each has a small movement
 * and its sound; `onDone` tells the checklist. The bells and ropes hang from the eaves over the offering boxes and share one material.
 */
export class Rites {
  readonly group = new THREE.Group();
  onDone: ((r: RiteId) => void) | null = null;
  private ropes: { g: THREE.Group; t: number }[] = []; private ladle = new THREE.Group(); private ladleT = -1; private coin: THREE.Mesh; private coinT = -1; private from = new THREE.Vector3(); private to = new THREE.Vector3(); private stream: THREE.Mesh; private washAt = new THREE.Vector3();

  constructor(things: Things, places: { basin: THREE.Object3D; halls: THREE.Object3D[]; gate: THREE.Vector3 }, private audio: AudioEngine, private bow: () => void, private cam: THREE.Vector3) {
    this.group.name = 'rites';
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.15 }), tint = (g: THREE.BufferGeometry, c: number): THREE.BufferGeometry => { const n = g.attributes.position.count, k = new THREE.Color(c), a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([k.r, k.g, k.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g; };
    // the bell (suzu) with its slit, and a rope in red and white with a tassel; the origin is where it hangs
    const parts: THREE.BufferGeometry[] = [tint(new THREE.SphereGeometry(0.17, 16, 12).scale(1, 0.92, 1).translate(0, -0.2, 0), 0xc79a3c), tint(new THREE.TorusGeometry(0.172, 0.012, 6, 20).rotateX(Math.PI / 2).translate(0, -0.2, 0), 0x8f6a22), tint(new THREE.BoxGeometry(0.02, 0.05, 0.36).translate(0, -0.35, 0), 0x1c140a)];
    for (let i = 0; i < 26; i++) { const y = -0.38 - i * 0.085; for (let s = 0; s < 3; s++) { const a = i * 0.9 + s * 2.094; parts.push(tint(new THREE.SphereGeometry(0.03, 5, 4).scale(1, 1.8, 1).translate(Math.cos(a) * 0.024, y, Math.sin(a) * 0.024), s === 0 ? 0xc8321f : 0xe9e2d2)); } }
    parts.push(tint(new THREE.ConeGeometry(0.075, 0.2, 10).translate(0, -2.68, 0), 0xc8321f));
    const bellGeo = mergeGeometries(parts.map((p) => p.index ? p.toNonIndexed() : p))!; parts.forEach((p) => p.dispose());
    for (const h of places.halls) {
      h.updateWorldMatrix(true, false); const at = h.localToWorld(new THREE.Vector3(0, 3.95, 5.95)), k = h.scale.x, g = new THREE.Group(), m = new THREE.Mesh(bellGeo, mat); m.castShadow = true; g.add(m); g.position.copy(at); g.scale.setScalar(k); g.rotation.y = h.rotation.y; this.group.add(g);
      const rope = { g, t: -1 }; this.ropes.push(rope);
      const grip = h.localToWorld(new THREE.Vector3(0, 2.0, 5.95)), box = h.localToWorld(new THREE.Vector3(0, 0.8, 6.9));
      things.add(
        { at: grip, reach: 4.6 * k, aim: 0.93, mask: STANDING, text: T('Ring the bell with the rope', '鈴の緒を振って鈴を鳴らす'), use: () => { rope.t = 0; audio.rite('suzu'); this.done('bell'); } },
        { at: box, reach: 3.4 * k, aim: 0.93, mask: STANDING, text: T('Toss a coin into the offering box', '賽銭箱にお賽銭を入れる'), use: () => { if (this.coinT >= 0) return; this.coinT = 0; this.from.copy(this.cam); this.from.y -= 0.35; this.to.copy(box); } },
      );
    }
    // the dipper and its stream of water
    const wood = tint(new THREE.CylinderGeometry(0.012, 0.012, 0.6, 8).rotateX(Math.PI / 2).translate(0, 0, 0.32), 0xa87b48), cup = tint(new THREE.CylinderGeometry(0.055, 0.045, 0.08, 12, 1, true), 0xb98a55), base = tint(new THREE.CircleGeometry(0.045, 12).rotateX(-Math.PI / 2).translate(0, -0.04, 0), 0x9c6f3f);
    const dip = new THREE.Mesh(mergeGeometries([wood, cup, base].map((g) => g.toNonIndexed()))!, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide })); this.ladle.add(dip); this.ladle.visible = false;
    this.stream = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.02, 0.5, 8).translate(0, -0.28, 0), new THREE.MeshStandardMaterial({ color: 0xcfe6ee, transparent: true, opacity: 0.55, roughness: 0.05, depthWrite: false })); this.stream.visible = false;
    this.coin = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.004, 14), new THREE.MeshStandardMaterial({ color: 0xd9b25a, metalness: 0.9, roughness: 0.3 })); this.coin.visible = false;
    this.group.add(this.ladle, this.stream, this.coin);
    places.basin.updateWorldMatrix(true, false); const water = places.basin.localToWorld(new THREE.Vector3(0, 0.62, 0));
    things.add({ at: water, reach: 3.8, aim: 0.86, mask: STANDING, text: T('Wash your hands at the basin', '手水で手を清める'), use: () => { if (this.ladleT >= 0) return; this.ladleT = 0; this.washAt.copy(water); this.audio.rite('ladle'); } });
    things.add({ at: places.gate, reach: 9, aim: 0.9, text: T('Bow before the great gate', '大鳥居に一礼する'), use: () => this.bowNow() });
  }
  private done(r: RiteId): void { this.onDone?.(r); }
  /** a bow (the U key anywhere, or E at the great gate) */
  bowNow(): void { this.bow(); this.audio.rite('bow'); this.done('bow'); }

  update(dt: number, era: number, travelling: boolean): void {
    this.group.visible = true; const stands = era !== 3 && !travelling;
    for (const r of this.ropes) {
      r.g.visible = stands && r.g.position.distanceToSquared(this.cam) < 4900; if (r.t < 0) continue;
      r.t += dt; const a = Math.exp(-r.t * 1.7) * 0.17; r.g.rotation.x = Math.sin(r.t * 9) * a; r.g.rotation.z = Math.cos(r.t * 7.3) * a * 0.6; if (r.t > 4) { r.t = -1; r.g.rotation.x = r.g.rotation.z = 0; }
    }
    if (this.coinT >= 0) {
      this.coinT += dt; const k = Math.min(1, this.coinT / 0.62), c = this.coin; c.visible = true; c.position.lerpVectors(this.from, this.to, k); c.position.y += 0.75 * 4 * k * (1 - k); c.rotation.set(this.coinT * 19, 0, this.coinT * 13);
      if (k >= 1) { this.coinT = -1; c.visible = false; this.audio.rite('coin'); this.done('coin'); }
    }
    if (this.ladleT >= 0) {                      // dips, comes up and is tipped twice: left hand, right hand
      const t = (this.ladleT += dt), g = this.ladle, dx = this.cam.x - this.washAt.x, dz = this.cam.z - this.washAt.z, yaw = Math.atan2(dx, dz), up = THREE.MathUtils.smoothstep(t, 0.35, 0.9), pour = Math.max(Math.sin(Math.PI * Math.min(1, Math.max(0, (t - 1.0) / 0.9))), Math.sin(Math.PI * Math.min(1, Math.max(0, (t - 2.2) / 0.9))));
      g.visible = t < 3.5; g.position.set(this.washAt.x + Math.sin(yaw) * 0.5, this.washAt.y - 0.02 + 0.42 * up, this.washAt.z + Math.cos(yaw) * 0.5); g.rotation.set(0, yaw, pour * 1.15, 'YXZ');
      this.stream.visible = pour > 0.35 && t < 3.3; this.stream.position.set(g.position.x - Math.cos(yaw) * 0.06, g.position.y, g.position.z + Math.sin(yaw) * 0.06); if (t >= 3.5) { this.ladleT = -1; this.done('wash'); }
    }
  }
}
