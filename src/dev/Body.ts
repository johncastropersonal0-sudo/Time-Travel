import * as THREE from 'three';
import type { Controller } from '../player/Controller';
import type { World } from '../world/World';
import { Wings } from './Wings';
import { BIRDS, Bird, type BirdKind } from './Birds';

/**
 * The developer's own body (dev panel only): look down and it is there, in an indigo work jacket and trousers, a red sash, white tabi and straw sandals. It walks with the player, steps on the
 * ground under each foot, swings its arms, bends for a crouch, hangs in the air for a jump or a flight, and grows and shrinks with the size control. The head is drawn only in the outside view
 * (`outside`, key T), where the camera stands behind the body. Hidden in cutscenes and while the house holds the player still. One unit is one metre of a person of normal size; -z is forward.
 */
const THIGH = 0.44, SHIN = 0.43, ANKLE = 0.085, HIP = 0.9, BACK = 0.2, SIDE = 0.105, STEP = 0.24;       // the hips sit a little behind the eyes: that way the feet show in front of the knees when looking down
interface Leg { side: number; hip: THREE.Group; knee: THREE.Group; foot: THREE.Group; ground: number }

interface Arm { side: number; top: THREE.Group; low: THREE.Group }

export class Body {
  readonly group = new THREE.Group(); shown = true;
  /** where the two feet are in the world (also while the legs are not drawn); `down`: on the ground; `fell`: it has just come down (Crowd.ts clears it) */
  readonly feet = [{ x: 0, z: 0, down: false, fell: false }, { x: 0, z: 0, down: false, fell: false }];
  private active = false;
  /** seen from behind instead of through the eyes */
  outside = false; private view = 0;
  /** and then from the front, a little from the side */
  front = false; private round = 0;
  /** key T: through the eyes, from behind, from the front */
  look(): void { if (!this.outside) { this.outside = true; this.front = false; } else if (!this.front) this.front = true; else this.outside = this.front = false; }
  private spin = new THREE.Quaternion(); readonly wings: Wings;
  /** a bird in place of the person, or 'none' */
  readonly bird: Bird; private people: THREE.Object3D[] = [];
  private torso = new THREE.Group(); private head = new THREE.Group(); private arms: Arm[] = [];
  private shades: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>[] = [];
  private legs: Leg[] = []; private waist = new THREE.Group();
  private phase = 0; private stride = 0; private air = 0; private low = 0; private last = 0; private px = NaN; private pz = 0; private py = 0; private prone = 0; private tilt = 0; private bank = 0; private turned = 0; private at = new THREE.Vector3();

  constructor(scene: THREE.Scene, private camera: THREE.PerspectiveCamera, private c: Controller, private world: World) {
    const mat = (color: number, roughness = 0.9): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color, roughness, emissive: color, emissiveIntensity: 0.22 });
    const cloth = mat(0x4b5a78), fold = mat(0x3a4763), sash = mat(0x9a2f24), tabi = mat(0xece6d8), straw = mat(0xb8934f), strap = mat(0xa8281e);
    const add = (to: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1): THREE.Mesh => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.receiveShadow = true; o.frustumCulled = false; o.layers.disable(1); to.add(o); return o; };
    const ball = new THREE.SphereGeometry(1, 20, 14);
    // the hips under a red sash: what one sees of oneself straight below
    add(this.waist, ball, cloth, 0, 0, 0, 0.185, 0.15, 0.125); add(this.waist, new THREE.CylinderGeometry(0.142, 0.202, 0.095, 32), sash, 0, 0.078, 0, 1, 1, 0.7); 
    add(this.waist, ball, sash, 0.05, 0.085, -0.118, 0.034, 0.026, 0.024); for (const e of [-1, 1]) { const t = add(this.waist, new THREE.BoxGeometry(0.036, 0.17, 0.008), sash, 0.05 + e * 0.024, 0.0, -0.142); t.rotation.set(0.12, 0, e * 0.14); }     // its knot and two ends
    this.group.add(this.waist);
    // the jacket: a chest and shoulders with a crossed collar, its hem over the sash
    const skin = mat(0xd9a67e, 0.75), hair = mat(0x17120f, 0.6), white = mat(0xe9e2d2), trim = mat(0x8f2a20), t = this.torso, V = (r: number, y: number): THREE.Vector2 => new THREE.Vector2(r, y);
    add(t, new THREE.LatheGeometry([V(0.001, 0.02), V(0.155, 0.02), V(0.163, 0.1), V(0.178, 0.22), V(0.19, 0.33), V(0.182, 0.41), V(0.14, 0.47), V(0.07, 0.5), V(0.001, 0.5)], 32), cloth, 0, 0.1, 0, 1, 1, 0.62);
    for (const e of [-1, 1]) { add(t, ball, cloth, e * 0.165, 0.525, 0, 0.074, 0.07, 0.082); const b = add(t, new THREE.BoxGeometry(0.042, 0.36, 0.014), e > 0 ? trim : white, e * 0.047, 0.41, -0.112); b.rotation.set(-0.04, 0, e * 0.24); }
    this.group.add(t);
    for (const side of [-1, 1]) {      // the arms: a wide sleeve, a forearm and a hand
      const top = new THREE.Group(), low = new THREE.Group(); top.position.set(side * 0.215, 0.53, 0); low.position.y = -0.28;
      add(top, ball, cloth, 0, 0, 0, 0.066, 0.066, 0.07); add(top, new THREE.CylinderGeometry(0.062, 0.066, 0.28, 18), cloth, 0, -0.14, 0); add(low, ball, cloth, 0, 0, 0, 0.066, 0.066, 0.066);
      add(low, new THREE.CylinderGeometry(0.064, 0.076, 0.13, 18), cloth, 0, -0.06, 0); add(low, new THREE.CylinderGeometry(0.078, 0.078, 0.02, 18), trim, 0, -0.125, 0); add(low, new THREE.CylinderGeometry(0.04, 0.029, 0.15, 14), skin, 0, -0.19, 0);
      add(low, ball, skin, 0, -0.3, 0, 0.022, 0.048, 0.04); add(low, ball, skin, 0, -0.355, -0.006, 0.018, 0.04, 0.034); add(low, ball, skin, -side * 0.008, -0.305, -0.042, 0.013, 0.034, 0.015);
      top.add(low); t.add(top); this.arms.push({ side, top, low });
    }
    // the head and neck, only for the outside view: from the eyes the neck would show as a stump when looking straight down
    const h = this.head; h.position.set(0, 0.79, -0.005); add(h, ball, skin, 0, -0.225, -0.05, 0.045, 0.055, 0.042); add(h, new THREE.CylinderGeometry(0.05, 0.058, 0.12, 18), skin, 0, -0.16, 0.01); add(h, ball, skin, 0, 0, 0, 0.092, 0.122, 0.105); add(h, ball, skin, 0, -0.07, -0.028, 0.066, 0.055, 0.07); add(h, ball, hair, 0, 0.032, 0.018, 0.101, 0.112, 0.108); add(h, ball, hair, 0, 0.135, 0.05, 0.034, 0.045, 0.034);
    add(h, new THREE.TorusGeometry(0.1, 0.011, 8, 32), trim, 0, 0.045, 0.005, 1, 1.09, 1.2).rotation.x = Math.PI / 2; add(h, ball, skin, 0, -0.018, -0.108, 0.014, 0.022, 0.017);
    for (const e of [-1, 1]) { add(h, ball, skin, e * 0.093, -0.01, 0.005, 0.014, 0.028, 0.02); add(h, ball, hair, e * 0.034, 0.008, -0.1, 0.013, 0.008, 0.008); add(h, new THREE.BoxGeometry(0.034, 0.007, 0.012), hair, e * 0.034, 0.03, -0.1); }
    t.add(h);
    // a soft shade under each foot gives it its weight
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const x2 = cv.getContext('2d')!, gr = x2.createRadialGradient(32, 32, 6, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,.75)'); gr.addColorStop(1, 'rgba(0,0,0,0)'); x2.fillStyle = gr; x2.fillRect(0, 0, 64, 64); const shade = new THREE.CanvasTexture(cv);
    for (let i = 0; i < 2; i++) { const o = new THREE.Mesh(new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: shade, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); o.frustumCulled = false; o.layers.disable(1); this.group.add(o); this.shades.push(o); }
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
    this.people = [...this.group.children].filter((o) => !this.shades.includes(o as never)); this.wings = new Wings(scene); t.add(this.wings.group); this.bird = new Bird(scene); this.group.add(this.bird.group);
    try { const b = localStorage.getItem('fushimi.dev.bird'); if (b && b in BIRDS) this.become(b as BirdKind); } catch { /* storage is closed */ }
    this.group.visible = false; this.group.name = 'dev-body'; scene.add(this.group); c.moved = () => this.pose();
  }

  /** turns the developer into a bird, or back into a person with 'none' */
  become(kind: BirdKind): void { this.bird.set(kind); this.bird.group.visible = kind !== 'none'; for (const o of this.people) o.visible = kind === 'none'; this.wings.hide(); try { localStorage.setItem('fushimi.dev.bird', kind); } catch { /* not kept */ } }

  /** every frame, `on`: a developer session is open */
  update(on: boolean): void {
    this.active = on && !this.c.scene && !this.c.hold; this.group.visible = this.active && this.shown; if (!this.group.visible) { this.wings.hide(); this.bird.hide(); } }

  /** called by the controller as soon as it has moved the camera, so the body never trails behind it */
  private pose(): void {
    if (!this.active) { this.px = NaN; return; }
    const { c, world } = this, now = performance.now(), dt = Math.min(0.05, (now - this.last) / 1000), k = c.size, p = c.pos; this.last = now;
    const dx = Number.isNaN(this.px) ? 0 : (p.x - this.px) / k, dz = Number.isNaN(this.px) ? 0 : (p.z - this.pz) / k, dy = Number.isNaN(this.px) ? 0 : (p.y - this.py) / k, gone = Math.hypot(dx, dz), sn = Math.sin(c.yaw), cs = Math.cos(c.yaw); this.px = p.x; this.py = p.y; this.pz = p.z;
    const flying = c.fly || !c.grounded, ease = 1 - Math.exp(-9 * dt);
    if (gone > 0 && gone < 1.5 && !flying) this.phase += (gone / (4 * STEP)) * Math.PI * 2 * (-dx * sn - dz * cs < -0.3 * gone ? -1 : 1);      // two steps a turn; backwards when walking backwards
    this.stride += ((!flying && gone > 1e-4 ? 1 : 0) - this.stride) * ease; this.air += ((flying ? 1 : 0) - this.air) * ease; this.low += ((c.crouch && !c.fly ? 1 : 0) - this.low) * ease;
    this.group.rotation.set(0, c.yaw, 0, 'YXZ'); this.group.position.set(p.x, c.eyeY - (1.7 - 0.8 * this.low) * k, p.z); this.group.scale.setScalar(k);     // hung from the eyes: they ease up a step, and the body with them
    const drop = (p.y - this.group.position.y) / k, hipY = HIP - 0.5 * this.low - 0.07 * this.stride + 0.018 * this.stride * Math.cos(this.phase * 2), out = (this.view += ((this.outside ? 1 : 0) - this.view) * (1 - Math.exp(-6 * dt))), hipZ = (BACK + 0.1 * this.low) * (1 - out) + (0.02 + 0.16 * this.low) * out;
    this.waist.position.set(0, hipY + 0.03, hipZ); this.waist.rotation.set(-0.25 * this.low, 0.07 * this.stride * Math.sin(this.phase), 0);
    this.head.visible = out > 0.5; this.torso.position.set(0, hipY, hipZ); this.torso.rotation.set(-(0.05 * this.stride + 0.5 * this.low) * out + 0.08 * this.low * (1 - out), -0.09 * this.stride * Math.sin(this.phase), 0);
    // flying forwards one lies in the air: flat along the way, the head up; tipped up for a climb, down for a dive, over to the side in a turn. Hovering stands nearly upright
    const pace = Math.min(1, k ** -0.25);
    if (dt > 0) {
      const v = gone / dt / pace, u = dy / dt / pace, ahead = -(dx * sn + dz * cs) / dt / pace, to = c.fly ? Math.min(1, Math.max(0, (v - 0.35) / 1.6)) * (ahead < -0.2 * v ? 0.25 : 1) : 0, spin = Math.atan2(Math.sin(c.yaw - this.turned), Math.cos(c.yaw - this.turned)) / dt, side = (dx * cs - dz * sn) / dt / pace; this.turned = c.yaw; const slow = 1 - Math.exp(-3.2 * dt);
      this.prone += (to - this.prone) * slow; this.tilt += ((c.fly ? 0.1 + this.prone * (1.36 - 0.75 * Math.atan2(u, Math.max(0.8, v))) : 0) - this.tilt) * (1 - Math.exp(-4.5 * dt)); this.bank += (this.prone * Math.max(-0.95, Math.min(0.95, spin * 0.42 - side * 0.16)) - this.bank) * slow;
    }
    const beast = this.bird.kind !== 'none', wings = beast ? this.bird.wings : this.wings; wings.fallYaw = c.yaw;
    if (dt > 0 && !beast) { this.wings.update(dt, c.fly, flying, dy / dt / pace, gone / dt / pace, k, out < 0.5, this.at.set(p.x, this.group.position.y + (hipY + 0.45) * k, p.z), this.group.visible, this.prone); }
    this.head.rotation.x = this.tilt * 0.72;
    for (const m of this.arms) { const w = Math.cos(this.phase + (m.side > 0 ? Math.PI : 0)) * 0.55 * this.stride * (1 - this.air); m.top.rotation.set(w + 0.06 + 0.35 * this.low + 0.25 * this.air * (1 - 1.9 * this.prone), 0, m.side * (0.1 + 0.75 * this.air * (1 - 0.8 * this.prone))); m.low.rotation.set(0.22 + 0.3 * this.stride + Math.max(0, w) * 0.5 + 0.5 * this.low, 0, 0); }
    for (const l of this.legs) {
      const a = this.phase + (l.side > 0 ? Math.PI : 0), x = l.side * SIDE, swing = Math.max(0, Math.sin(a));
      let z = (-0.05 + 0.05 * this.stride) * (1 - out) + 0.03 * out + STEP * this.stride * Math.cos(a) * (1 - this.air) + (0.16 + l.side * 0.07) * this.air * (1 - this.prone) - 0.1 * this.low * l.side * (1 - this.stride), lift = 0.11 * swing * this.stride + (0.06 + 0.05 * l.side) * this.air * (1 - this.prone) + 0.02 * this.prone * Math.sin(this.last * 0.004 + l.side);
      // the ground under this very foot (a step, a slope), at most a step up or down from where the body stands
      let g = 0; if (!flying) { const wx = p.x + (x * cs + z * sn) * k, wz = p.z + (-x * sn + z * cs) * k; g = Math.max(-0.28, Math.min(0.28, (world.walkAt(wx, wz, p.y) - p.y) / k)); }
      l.ground += (g - l.ground) * (1 - Math.exp(-16 * dt)); lift += l.ground;
      let y = ANKLE + lift + drop; const reach = THIGH + SHIN - 0.004; let ry = y - hipY, rz = z - hipZ, d = Math.hypot(ry, rz); if (d > reach) { ry *= reach / d; rz *= reach / d; d = reach; y = hipY + ry; z = hipZ + rz; }
      { const f = this.feet[l.side > 0 ? 1 : 0]!, fz = z - 0.065, down = !flying && lift - l.ground < 0.035; if (down && !f.down) f.fell = true; f.down = down; const u = this.shades[l.side > 0 ? 1 : 0]!, up = Math.max(0, lift - l.ground); u.position.set(x, l.ground + drop + 0.012, z - 0.06); u.scale.set(0.13 + up * 0.3, 1, 0.24 + up * 0.3); u.material.opacity = Math.max(0, 0.8 - up * 4) * (1 - this.air); f.x = p.x + (x * cs + fz * sn) * k; f.z = p.z + (-x * sn + fz * cs) * k; }
      // two bones: the hip aims at the ankle and leans forward by the angle of the triangle, the knee bends back
      const aim = Math.atan2(-rz, -ry), A = Math.acos(Math.max(-1, Math.min(1, (THIGH * THIGH + d * d - SHIN * SHIN) / (2 * THIGH * d)))), B = Math.acos(Math.max(-1, Math.min(1, (THIGH * THIGH + SHIN * SHIN - d * d) / (2 * THIGH * SHIN))));
      l.hip.position.set(x, hipY, hipZ); l.hip.rotation.x = aim + A; l.knee.rotation.x = -(Math.PI - B);
      l.foot.position.set(x, y, z); l.foot.rotation.set((0.35 * this.stride * (Math.sin(a) > 0 ? -swing * Math.cos(a * 0.5) : 0)) - (0.45 + 0.65 * this.prone) * this.air, -l.side * 0.09, 0);
    }
    if (dt > 0 && beast) this.bird.update(dt, { flying: c.fly, air: flying, up: dy / dt / pace, along: gone / dt / pace, k, eyes: out < 0.5, prone: this.prone, tilt: this.tilt, stride: this.stride, phase: this.phase, low: this.low, feet: this.legs.map((l) => l.foot.position), at: this.at.set(p.x, c.eyeY - 0.5 * k, p.z), yaw: c.yaw, seen: this.group.visible, camera: this.camera });
    // hung from the eyes, which stay where they are
    if (this.tilt > 0.002 || Math.abs(this.bank) > 0.002) { const high = c.eyeY - this.group.position.y; this.group.rotation.set(-this.tilt, c.yaw, this.bank, 'YXZ'); this.at.set(0, -high, 0).applyEuler(this.group.rotation); this.group.position.set(p.x + this.at.x, c.eyeY + this.at.y + wings.bob * k * out, p.z + this.at.z); }
    if (out > 0.002) {       // the outside view: behind the head and a little to the right, turning with the mouse; never under the ground
      const cam = this.camera, cp = Math.cos(c.pitch), turn = (this.round += ((this.front ? 1 : 0) - this.round) * 0.12), swing = 2.6 * turn, far = 4.1 + 0.9 * wings.reach + 1.3 * this.prone, d = (far + (2.9 - far) * turn * (1 - this.prone)) * k * out, side = 0.55 * (1 - turn) * k * out, y = c.eyeY + (-0.25 + 1.65 * this.prone) * k * out;
      const s2 = Math.sin(c.yaw + swing), c2 = Math.cos(c.yaw + swing); cam.position.set(p.x + s2 * cp * d + c2 * side, y - Math.sin(c.pitch) * d, p.z + c2 * cp * d - s2 * side); if (turn > 0.001) cam.quaternion.premultiply(this.spin.setFromAxisAngle(this.at.set(0, 1, 0), swing));
      cam.position.y = Math.max(cam.position.y, world.terrainAt(cam.position.x, cam.position.z) + 0.35 * k * out);
    }
  }
}
