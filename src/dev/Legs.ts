import * as THREE from 'three';
import type { Controller } from '../player/Controller';
import type { World } from '../world/World';

/**
 * The developer's own legs (dev panel only): look down and they are there, in indigo work trousers, white tabi and straw sandals. They walk with the player, step on the ground under
 * each foot, bend for a crouch, hang in the air for a jump or a flight, and grow and shrink with the size control. Hidden in cutscenes and while the house holds the player still.
 * One unit of the group is one metre of a person of normal size; -z is forward.
 */
const THIGH = 0.44, SHIN = 0.43, ANKLE = 0.085, HIP = 0.9, BACK = 0.2, SIDE = 0.105, STEP = 0.24;       // the hips sit a little behind the eyes: that way the feet show in front of the knees when looking down
interface Leg { side: number; hip: THREE.Group; knee: THREE.Group; foot: THREE.Group; ground: number }

export class Legs {
  readonly group = new THREE.Group(); shown = true;
  private legs: Leg[] = []; private waist = new THREE.Group();
  private phase = 0; private stride = 0; private air = 0; private low = 0; private last = 0; private px = NaN; private pz = 0;

  constructor(scene: THREE.Scene, private c: Controller, private world: World) {
    const mat = (color: number, roughness = 0.9): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color, roughness, emissive: color, emissiveIntensity: 0.22 });
    const cloth = mat(0x4b5a78), fold = mat(0x3a4763), sash = mat(0x9a2f24), tabi = mat(0xece6d8), straw = mat(0xb8934f), strap = mat(0xa8281e);
    const add = (to: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1): THREE.Mesh => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.receiveShadow = true; o.frustumCulled = false; o.layers.disable(1); to.add(o); return o; };
    const ball = new THREE.SphereGeometry(1, 20, 14);
    // the hips under a red sash: what one sees of oneself straight below
    add(this.waist, ball, cloth, 0, 0, 0, 0.185, 0.15, 0.125); add(this.waist, new THREE.CylinderGeometry(0.142, 0.202, 0.095, 32), sash, 0, 0.078, 0, 1, 1, 0.7); add(this.waist, ball, fold, 0, 0.12, 0, 0.134, 0.05, 0.09);
    add(this.waist, ball, sash, 0.05, 0.085, -0.118, 0.034, 0.026, 0.024); for (const e of [-1, 1]) { const t = add(this.waist, new THREE.BoxGeometry(0.036, 0.17, 0.008), sash, 0.05 + e * 0.024, 0.0, -0.142); t.rotation.set(0.12, 0, e * 0.14); }     // its knot and two ends
    this.group.add(this.waist);
    for (const side of [-1, 1]) {
      const hip = new THREE.Group(), knee = new THREE.Group(), foot = new THREE.Group();
      add(hip, new THREE.CylinderGeometry(0.098, 0.078, THIGH, 18), cloth, 0, -THIGH / 2, 0); add(hip, ball, cloth, 0, 0, 0, 0.098, 0.09, 0.098);
      add(knee, ball, cloth, 0, 0, 0, 0.079, 0.079, 0.079);
      add(knee, new THREE.CylinderGeometry(0.077, 0.088, SHIN * 0.72, 18), cloth, 0, -SHIN * 0.36, 0);                                // the trouser leg, a little wider at its hem
      add(knee, new THREE.CylinderGeometry(0.09, 0.09, 0.025, 18), fold, 0, -SHIN * 0.72, 0);
      add(knee, new THREE.CylinderGeometry(0.05, 0.044, SHIN * 0.32, 14), tabi, 0, -SHIN * 0.86, 0);
      // the foot, its middle 6 cm in front of the ankle
      add(foot, ball, tabi, 0, 0, 0.005, 0.047, 0.05, 0.05); add(foot, ball, tabi, 0, -0.03, -0.065, 0.047, 0.037, 0.115); add(foot, ball, tabi, -side * 0.017, -0.036, -0.155, 0.024, 0.027, 0.036); add(foot, ball, tabi, side * 0.016, -0.038, -0.148, 0.03, 0.025, 0.036);
      add(foot, new THREE.CylinderGeometry(0.06, 0.06, 0.018, 24), straw, 0, -ANKLE + 0.012, -0.065, 1, 1, 2.25);
      for (const e of [-1, 1]) { const s = add(foot, new THREE.CylinderGeometry(0.0075, 0.0075, 0.105, 8), strap, e * 0.024, -0.02, -0.098); s.rotation.set(1.18, 0, e * 0.5); }
      knee.position.y = -THIGH; hip.add(knee); this.group.add(hip, foot); this.legs.push({ side, hip, knee, foot, ground: 0 });
    }
    this.group.visible = false; this.group.name = 'dev-legs'; scene.add(this.group); c.moved = () => this.pose();
  }

  /** every frame, `on`: a developer session is open */
  update(on: boolean): void { this.group.visible = on && this.shown && !this.c.scene && !this.c.hold; }

  /** called by the controller as soon as it has moved the camera, so the legs never trail behind it */
  private pose(): void {
    if (!this.group.visible) { this.px = NaN; return; }
    const { c, world } = this, now = performance.now(), dt = Math.min(0.05, (now - this.last) / 1000), k = c.size, p = c.pos; this.last = now;
    const dx = Number.isNaN(this.px) ? 0 : (p.x - this.px) / k, dz = Number.isNaN(this.px) ? 0 : (p.z - this.pz) / k, gone = Math.hypot(dx, dz), sn = Math.sin(c.yaw), cs = Math.cos(c.yaw); this.px = p.x; this.pz = p.z;
    const flying = c.fly || !c.grounded, ease = 1 - Math.exp(-9 * dt);
    if (gone > 0 && gone < 1.5 && !flying) this.phase += (gone / (4 * STEP)) * Math.PI * 2 * (-dx * sn - dz * cs < -0.3 * gone ? -1 : 1);      // two steps a turn; backwards when walking backwards
    this.stride += ((!flying && gone > 1e-4 ? 1 : 0) - this.stride) * ease; this.air += ((flying ? 1 : 0) - this.air) * ease; this.low += ((c.crouch && !c.fly ? 1 : 0) - this.low) * ease;
    this.group.position.set(p.x, c.eyeY - (1.7 - 0.8 * this.low) * k, p.z); this.group.rotation.y = c.yaw; this.group.scale.setScalar(k);     // hung from the eyes: they ease up a step, and the body with them
    const drop = (p.y - this.group.position.y) / k, hipY = HIP - 0.5 * this.low - 0.07 * this.stride + 0.018 * this.stride * Math.cos(this.phase * 2), hipZ = BACK + 0.1 * this.low;
    this.waist.position.set(0, hipY + 0.03, hipZ); this.waist.rotation.set(-0.25 * this.low, 0.07 * this.stride * Math.sin(this.phase), 0);
    for (const l of this.legs) {
      const a = this.phase + (l.side > 0 ? Math.PI : 0), x = l.side * SIDE, swing = Math.max(0, Math.sin(a));
      let z = -0.05 + 0.05 * this.stride + STEP * this.stride * Math.cos(a) * (1 - this.air) + (0.16 + l.side * 0.07) * this.air - 0.1 * this.low * l.side * (1 - this.stride), lift = 0.11 * swing * this.stride + (0.06 + 0.05 * l.side) * this.air;
      // the ground under this very foot (a step, a slope), at most a step up or down from where the body stands
      let g = 0; if (!flying) { const wx = p.x + (x * cs + z * sn) * k, wz = p.z + (-x * sn + z * cs) * k; g = Math.max(-0.28, Math.min(0.28, (world.walkAt(wx, wz, p.y) - p.y) / k)); }
      l.ground += (g - l.ground) * (1 - Math.exp(-16 * dt)); lift += l.ground;
      let y = ANKLE + lift + drop; const reach = THIGH + SHIN - 0.004; let ry = y - hipY, rz = z - hipZ, d = Math.hypot(ry, rz); if (d > reach) { ry *= reach / d; rz *= reach / d; d = reach; y = hipY + ry; z = hipZ + rz; }
      // two bones: the hip aims at the ankle and leans forward by the angle of the triangle, the knee bends back
      const aim = Math.atan2(-rz, -ry), A = Math.acos(Math.max(-1, Math.min(1, (THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d)))), B = Math.acos(Math.max(-1, Math.min(1, (THIGH * THIGH + SHIN * SHIN - d * d) / (2 * THIGH * SHIN))));
      l.hip.position.set(x, hipY, hipZ); l.hip.rotation.x = aim + A; l.knee.rotation.x = -(Math.PI - B);
      l.foot.position.set(x, y, z); l.foot.rotation.set((0.35 * this.stride * (Math.sin(a) > 0 ? -swing * Math.cos(a * 0.5) : 0)) - 0.45 * this.air, -l.side * 0.09, 0);
    }
  }
}
