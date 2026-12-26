import * as THREE from 'three';
import { sharedUniforms } from '../materials/Weathering';
import type { World } from './World';

export interface Spot { x: number; y: number; z: number }
/**
 * The nearest place round (x, z), between `r0` and `r1` metres away, where something of radius `r` can stand in every era: nothing in the way, off the path and
 * the side path, and even to within `flat` metres. Null when there is none.
 */
export function freeSpot(W: World, x: number, z: number, r0: number, r1: number, r: number, flat: number, not: readonly (Spot & { r: number })[] = []): Spot | null {
  let out: Spot | null = null;
  for (let d = r0; d <= r1 && !out; d += 0.7) for (let k = 0; k < 20 && !out; k++) {
    const a = k / 20 * Math.PI * 2 + d * 1.7, px = x + Math.cos(a) * d, pz = z + Math.sin(a) * d, n = W.path.nearest(px, pz); if (n.d < n.hw + r + 0.25 || W.trail.distance(px, pz, r + 1.4) < r + 1.1) continue;
    if (not.some((o) => Math.hypot(o.x - px, o.z - pz) < o.r + r)) continue;
    let lo = 1e9, hi = -1e9; for (let i = 0; i < 9; i++) { const q = i < 8 ? r : 0, y = W.groundAt(px + Math.cos(i * 0.785) * q, pz + Math.sin(i * 0.785) * q); lo = Math.min(lo, y); hi = Math.max(hi, y); } if (hi - lo > flat) continue;
    let free = true; for (let e = 0; e < 4 && free; e++) { W.colliders.setEra(e); free = !W.colliders.hit(px, pz, r + 0.3, hi); } if (free) out = { x: px, y: hi, z: pz };
  }
  W.colliders.setEra(Math.round(sharedUniforms.uEraA.value)); return out;
}

/** no grass, fern or moss inside these circles: something else stands there now. Call it once, before the ground cover is drawn for the first time */
export function clearCover(scene: THREE.Object3D, at: readonly { x: number; z: number; r: number }[]): number {
  const m = new THREE.Matrix4(), w = new THREE.Matrix4(), none = new THREE.Matrix4().makeScale(0, 0, 0); let n = 0; if (!at.length) return 0; scene.updateMatrixWorld();
  scene.traverse((o) => {
    const im = o as THREE.InstancedMesh; if (!im.isInstancedMesh || !(im.material as THREE.Material & { defines?: Record<string, string> }).defines?.WX_FADE1) return; let hit = false;
    for (let i = 0; i < im.count; i++) { im.getMatrixAt(i, m); const e = w.multiplyMatrices(im.matrixWorld, m).elements; for (const c of at) if ((e[12] - c.x) ** 2 + (e[14] - c.z) ** 2 < c.r * c.r) { none.setPosition(m.elements[12], m.elements[13], m.elements[14]); im.setMatrixAt(i, none); hit = true; n++; break; } }
    if (hit) im.instanceMatrix.needsUpdate = true;
  });
  return n;
}
