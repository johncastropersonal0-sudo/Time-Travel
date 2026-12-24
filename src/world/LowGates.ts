import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { World } from './World';

/** height under the lintel: a crouching visitor (0.9 m to the eyes) passes, a standing one does not */
const CLEAR = 1.18, HALF = 0.62, COUNT = 7;

/**
 * A row of small votive gates a few steps off the path near the Okusha, low enough that one has to crouch (C) to go through. At the far end lies a stone
 * with a line on it. One merged mesh in the paint of the big gates; the lintels are colliders that only stop a head.
 */
export class LowGates {
  readonly group = new THREE.Group(); readonly end = new THREE.Vector3(); readonly mouth = new THREE.Vector3(); readonly yaw: number;
  constructor(world: World, at: { x: number; z: number; dx: number; dz: number }) {
    this.group.name = 'low-gates'; this.yaw = Math.atan2(at.dx, at.dz); const red: THREE.BufferGeometry[] = [], black: THREE.BufferGeometry[] = [], m = new THREE.Matrix4(), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw), one = new THREE.Vector3(1, 1, 1), rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    for (let i = 0; i < COUNT; i++) {
      const x = at.x + at.dx * i * 0.85, z = at.z + at.dz * i * 0.85, y = world.terrainAt(x, z) - 0.02; m.compose(new THREE.Vector3(x, y, z), q, one); const put = (to: THREE.BufferGeometry[], g: THREE.BufferGeometry): void => { to.push(g.toNonIndexed().applyMatrix4(m)); };
      for (const s of [-1, 1]) { put(red, new THREE.CylinderGeometry(0.055, 0.065, CLEAR + 0.32, 10).translate(s * HALF, (CLEAR + 0.32) / 2 - 0.1, 0)); put(black, new THREE.CylinderGeometry(0.075, 0.085, 0.16, 10).translate(s * HALF, 0.06, 0)); world.colliders.addCircle(x + rx * s * HALF, z + rz * s * HALF, 0.08); }
      put(red, new THREE.BoxGeometry(HALF * 2 + 0.24, 0.07, 0.07).translate(0, CLEAR + 0.03, 0)); put(red, new THREE.BoxGeometry(HALF * 2 + 0.5, 0.09, 0.12).translate(0, CLEAR + 0.24, 0)); put(black, new THREE.BoxGeometry(HALF * 2 + 0.6, 0.05, 0.16).translate(0, CLEAR + 0.31, 0)); put(black, new THREE.BoxGeometry(0.1, 0.16, 0.02).translate(0, CLEAR + 0.13, 0.05));
      world.colliders.addObb(x, z, HALF + 0.1, 0.06, this.yaw, 15, Infinity, y + CLEAR);       // `base` counts from the head: only a standing visitor is stopped
      if (i === 0) this.mouth.set(x, y + 0.9, z); if (i === COUNT - 1) this.end.set(x + at.dx * 1.1, y + 0.32, z + at.dz * 1.1);
    }
    const mats = world.matMap();
    for (const [list, mat] of [[red, mats.verm], [black, mats.black]] as const) { const mesh = new THREE.Mesh(mergeGeometries(list)!, mat); mesh.castShadow = mesh.receiveShadow = true; this.group.add(mesh); list.forEach((g) => g.dispose()); }
    const stone = new THREE.Mesh(new THREE.DodecahedronGeometry(0.34, 1).scale(1.1, 0.8, 0.7), mats.granite); stone.position.copy(this.end); stone.position.y -= 0.12; stone.rotation.y = this.yaw; stone.castShadow = true; this.group.add(stone); world.colliders.addCircle(this.end.x, this.end.z, 0.3);
  }
}
