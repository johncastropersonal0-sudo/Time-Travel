import { veil } from '../core/Comfort';
import * as THREE from 'three';
import { BOUNDS, FAR, type World } from '../world/World';

const EYE_STAND = 1.7, EYE_CROUCH = 0.9, HEAD_STAND = 1.7, HEAD_CROUCH = 1.02;
const PLAYER_R = 0.28;
const ARROW_TURN = 1.9;                                         // radians a second the arrow keys turn the head
const GRAVITY = 9.8, JUMP_V = 4.6; // ~1.08 m apex
/** how far out onto the open hills you may walk (the Reclaimed Future has a natural barrier of bamboo, rock and fallen cedars there) */
const WALK = 2.6, BRISK = 4.6, CROUCH_SPEED = 1.3;
/** (forward, right) offsets in metres sampled for camera clearance */
const CLEAR_TAPS = [0, 0, 0.35, 0, 0.7, 0, 0.45, 0.4, 0.45, -0.4, 0, 0.45, 0, -0.45, -0.3, 0];

const size1 = (s: number): boolean => s > 0.5 && s < 2;

/** First-person controller: pointer-lock look, WASD, Shift brisk, C crouch; eye = groundY + 1.7 / 0.9 (damped). */
export class Controller {
  /** analog input from a gamepad (see Gamepad.ts); null without one */ pad: { mx: number; my: number; lx: number; ly: number; active: boolean } | null = null;
  yaw = 0; pitch = 0; sens = 1; invertY = false;
  /** the view sways a little, like a person who stands or walks (a setting; off with reduced motion) */ sway = 0; private swayT = 0; private swayK = 0; private roll = 0; private nod = 0;
  /** the head moves with the steps: how much (a setting) and where between two footfalls the walk is (0..1, from the sound of the steps) */ bob = 0; step = 0; private bobK = 0; private bobY = 0; private foot = 1; private lastStep = 0;
  /** a bow: seconds since it began, -1 for none */ private bowT = -1; private bowPitch = 0; private bowY = 0;
  /** walking by itself; `guide` gives the direction to turn to (or null), used while the player does not look around */ auto = false; guide: (() => number | null) | null = null; private looked = 9; private halted = 0; onAuto: ((on: boolean) => void) | null = null;
  /** a touch screen has no mouse to capture: the game simply runs */ touch = false; private virtual = false;
  readonly pos = new THREE.Vector3();   // feet position (y = ground surface)
  eyeY = 0;
  crouch = false;
  /** true while the house holds the player still (a fade, sitting down): no walking */
  hold = false;
  grounded = true;
  vy = 0;                                // vertical speed (the developer lift and taxi reset it)
  locked = false;
  private keys = new Set<string>();
  private vel = new THREE.Vector2();
  private startX = 0; private startZ = 0; private startYaw = 0;
  onLockChange?: (locked: boolean) => void;
  /** developer panel only: no ground, no walls, and how many times faster */
  fly = false; boost = 1;
  /** developer panel only: how many times as tall (1 = a person, 100 = a giant, 0.01 = an ant); `size` eases to `sizeTo`. A giant steps over everything and nothing blocks it; pace and jump grow slower than the body, so the map still fits */
  size = 1; sizeTo = 1;
  /** developer panel only: called when the camera has been moved (the legs follow it) */
  moved: (() => void) | null = null;
  private get eye(): number { return (this.crouch ? EYE_CROUCH : EYE_STAND) * this.size; }
  /** how far past BOUNDS one may walk (the developer panel widens it) */
  roam = FAR - 8;
  /** a cutscene holds the camera: it is called instead of walking, and the mouse does not turn the head */
  scene: ((dt: number, camera: THREE.PerspectiveCamera) => void) | null = null;
  /** take the mouse (needs a click; the browser refuses right after Esc, then the next click works) */
  enter(byKey = false): void { if (this.locked) return; if (this.touch || typeof this.dom.requestPointerLock !== 'function') { this.virtual = this.locked = true; this.onLockChange?.(true); return; } Promise.resolve(this.dom.requestPointerLock()).catch(() => { /* refused: the panel stays open */ if (byKey && !this.locked) { this.virtual = this.locked = true; this.onLockChange?.(true); } }); }   // someone who plays with the keyboard alone does not need the mouse to be taken

  /** leave the walk without a captured mouse (the touch menu button) */
  leave(): void { if (document.pointerLockElement) document.exitPointerLock(); else if (this.virtual) { this.virtual = this.locked = false; this.keys.clear(); this.onLockChange?.(false); } }
  bow(): void { if (this.bowT < 0 && !this.scene && this.sway >= 0) this.bowT = 0; }
  setAuto(on: boolean): void { if (on === this.auto) return; this.auto = on; this.halted = 0; this.onAuto?.(on); }

  constructor(private camera: THREE.PerspectiveCamera, private dom: HTMLElement, private world: World) {
    camera.rotation.order = 'YXZ';
    addEventListener('keydown', (e) => {
      this.keys.add(e.code); if (e.code === 'Escape' && this.virtual && !this.touch) this.leave();
      if (this.locked && e.code.startsWith('Arrow')) e.preventDefault();
      if (e.code === 'KeyC' && !e.repeat) { if (this.crouch) { const c = this.world.colliders; c.head = HEAD_STAND; if (c.hit(this.pos.x, this.pos.z, PLAYER_R, this.pos.y) && !this.fly) c.head = HEAD_CROUCH; else this.crouch = false; c.head = HEAD_STAND; } else this.crouch = true; }   // no standing up under a low gate
      if (this.auto && /^Key[WASD]$/.test(e.code)) this.setAuto(false);                  // here and not only in update(): a quick tap can begin and end between two frames
      if (e.code === 'KeyY') { if (!e.repeat) { if (this.auto) this.setAuto(false); else if (this.locked) this.held = performance.now(); } }
      if (e.code === 'Space' && !e.repeat && this.locked && this.grounded && !this.crouch) { this.jump(); e.preventDefault(); }
      if (e.code === 'KeyR' && !e.repeat) this.reset();
    });
    addEventListener('keyup', (e) => { this.keys.delete(e.code); if (e.code === 'KeyY') this.held = 0; });
    addEventListener('blur', () => this.keys.clear());
    addEventListener('mousemove', (e) => {
      if (!this.locked || this.scene) return; this.looked = 0;
      this.yaw -= e.movementX * 0.0022 * this.sens;
      this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch - e.movementY * 0.0022 * this.sens * (this.invertY ? -1 : 1)));
    });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === this.dom || this.virtual;
      if (!this.locked) { this.keys.clear(); this.setAuto(false); }
      this.onLockChange?.(this.locked);
    });
    dom.addEventListener('click', () => this.enter());
  }

  private held = 0;
  /** test hook: hold exactly these key codes (e.g. ['KeyW','ShiftLeft']) */
  holdKeys(codes: string[]): void { this.keys = new Set(codes); }

  jump(): void { if (this.grounded && !this.crouch) { this.vy = JUMP_V * this.size ** 0.75; this.grounded = false; } }   // with the gravity below: as high as the body is tall, whatever its size

  /** where R goes back to; `move` also puts the player there now */
  setStart(x: number, z: number, yaw: number, move = true): void { this.startX = x; this.startZ = z; this.startYaw = yaw; if (move) this.reset(); }
  reset(): void { this.place(this.startX, this.startZ, this.startYaw); }

  /** stand the player on the ground at (x, z): start position, R reset */
  place(x: number, z: number, yaw?: number): void {
    if ((x - this.pos.x) ** 2 + (z - this.pos.z) ** 2 > 9) veil();
    this.pos.set(x, this.world.footAt(x, z), z);
    this.vel.set(0, 0);
    this.vy = 0; this.grounded = true;
    if (yaw !== undefined) this.yaw = yaw;
    this.pitch = 0;
    this.eyeY = this.pos.y + this.eye;
    this.apply();
  }

  update(dt: number): void {
    if (this.scene) { this.vel.set(0, 0); this.scene(dt, this.camera); return; }
    if (this.size !== this.sizeTo) { const was = this.size, d = Math.log(this.sizeTo / was); this.size = Math.abs(d) < 0.01 ? this.sizeTo : was * Math.exp(d * (1 - Math.exp(-3.5 * dt))); this.eyeY = this.pos.y + (this.eyeY - this.pos.y) * (this.size / was); }
    const size = this.size, giant = size > 3, k = this.keys;
    if (this.locked) {                                                                // the arrow keys turn the head like the mouse: up and down look up and down
      this.yaw += ((k.has('ArrowLeft') ? 1 : 0) - (k.has('ArrowRight') ? 1 : 0)) * dt * ARROW_TURN;
      this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch + ((k.has('ArrowUp') ? 1 : 0) - (k.has('ArrowDown') ? 1 : 0)) * dt * ARROW_TURN * 0.8));
    }
    const pd = this.locked && this.pad?.active ? this.pad : null;
    if (pd) { this.yaw -= pd.lx * dt * 2.6 * this.sens; this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch - pd.ly * dt * 2.0 * this.sens * (this.invertY ? -1 : 1))); }
    if (this.held && performance.now() - this.held > 350 && k.has('KeyY')) { this.held = 0; this.setAuto(true); }
    if (this.auto) {                              // walks along the path; looking around or a step back takes over again
      if (k.has('KeyW') || k.has('KeyS') || this.hold || (pd && Math.abs(pd.my) > 0.3)) this.setAuto(false);
      this.looked += dt; if (pd && (pd.lx || pd.ly)) this.looked = 0; const to = this.looked > 1.2 ? this.guide?.() ?? null : null;
      if (to !== null) { const d = Math.atan2(Math.sin(to - this.yaw), Math.cos(to - this.yaw)); this.yaw += Math.sign(d) * Math.min(Math.abs(d), dt * Math.min(0.9, Math.abs(d) * 1.8)); }
      if (Math.hypot(this.vel.x, this.vel.y) < 0.4) { if ((this.halted += dt) > 2) this.setAuto(false); } else this.halted = 0;
    }
    const f = Math.max(-1, Math.min(1, (k.has('KeyW') || this.auto ? 1 : 0) - (k.has('KeyS') ? 1 : 0) + (pd ? pd.my : 0)));
    const r = Math.max(-1, Math.min(1, (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0) + (pd ? pd.mx : 0)));
    const speed = (this.crouch && !this.fly ? CROUCH_SPEED : (k.has('ShiftLeft') || k.has('ShiftRight')) ? BRISK : WALK) * this.boost * size ** 0.75;
    const sin = Math.sin(this.yaw), cos = Math.cos(this.yaw);
    let wx = -sin * f + cos * r, wz = -cos * f - sin * r;
    if (this.hold) { wx = 0; wz = 0; }
    const l = Math.hypot(wx, wz);
    if (l > 0) { const m = Math.min(1, l); wx = (wx / l) * speed * m; wz = (wz / l) * speed * m; }
    const a = 1 - Math.exp(-(this.grounded ? (l > 0 ? 10 : 12) : 2.5) * dt);
    this.vel.x += (wx - this.vel.x) * a;
    this.vel.y += (wz - this.vel.y) * a;

    if (this.fly) {
      const up = (k.has('Space') ? 1 : 0) - (k.has('KeyC') ? 1 : 0) + f * Math.sin(this.pitch);
      this.pos.x += this.vel.x * dt; this.pos.z += this.vel.y * dt; this.pos.y += up * speed * dt; this.eyeY = this.pos.y + EYE_STAND * size; this.grounded = false; this.vy = 0; this.apply();
      return;
    }
    const nx = this.pos.x + this.vel.x * dt, nz = this.pos.z + this.vel.y * dt;
    const cur = this.pos.y, lim = giant ? Infinity : this.world.maxStep(), body = PLAYER_R * Math.min(1, size), drop = Math.max(0.45, 0.45 * size);
    this.world.colliders.head = this.crouch ? HEAD_CROUCH : HEAD_STAND;
    const stuck = giant || this.world.colliders.hit(this.pos.x, this.pos.z, body, cur);
    const ok = (x: number, z: number) => {
      if (x < BOUNDS.x0 - this.roam || x > BOUNDS.x1 + this.roam || z < BOUNDS.z0 - this.roam || z > BOUNDS.z1 + this.roam) return false;
      if (!stuck && this.world.colliders.hit(x, z, body, cur)) return false;
      return this.world.footAt(x, z, cur) - cur <= lim;
    };
    if (ok(nx, nz)) { this.pos.x = nx; this.pos.z = nz; }
    else if (ok(nx, this.pos.z)) { this.pos.x = nx; this.vel.y = 0; }
    else if (ok(this.pos.x, nz)) { this.pos.z = nz; this.vel.x = 0; }
    else this.vel.set(0, 0);
    this.world.colliders.head = HEAD_STAND;
    const g = this.world.footAt(this.pos.x, this.pos.z, this.pos.y);
    if (this.grounded) {
      if (g < this.pos.y - drop) { this.grounded = false; this.vy = 0; } else this.pos.y = g;
    }
    if (!this.grounded) {
      this.vy -= GRAVITY * Math.sqrt(size) * dt;
      this.pos.y += this.vy * dt;
      if (this.pos.y <= g && this.vy <= 0) { this.pos.y = g; this.grounded = true; this.vy = 0; }
    }

    this.swaying(dt); this.nodding(dt);
    const target = this.pos.y + this.eye;
    this.eyeY += (target - this.eyeY) * (1 - Math.exp(-(this.grounded ? 14 : 40) * dt));
    this.apply();
  }

  /** the head sinks a little at every footfall and leans over the foot that carries; a bow bends the view down and up again */
  private nodding(dt: number): void {
    const sp = Math.hypot(this.vel.x, this.vel.y), want = this.grounded && this.locked && size1(this.size) ? this.bob * Math.min(1, sp / WALK) * (this.crouch ? 0.5 : 1) : 0; this.bobK += (want - this.bobK) * Math.min(1, dt * 5);
    if (this.step < this.lastStep - 0.3) this.foot = -this.foot; this.lastStep = this.step;
    const s = Math.sin(Math.PI * this.step); this.bobY = this.bobK > 0.002 ? this.bobK * 0.026 * (s - 0.62) * (sp > 3.5 ? 1.35 : 1) : 0; if (this.bobK > 0.002) this.roll += this.foot * this.bobK * 0.0024 * s;
    if (this.bowT >= 0) { this.bowT += dt; const t = this.bowT / 2.1, k = t >= 1 ? 0 : Math.sin(Math.PI * Math.min(1, t)) ** 1.4; this.bowPitch = -0.52 * k; this.bowY = -0.2 * k; if (t >= 1) { this.bowT = -1; this.bowPitch = this.bowY = 0; } }
  }

  private swaying(dt: number): void {
    this.swayK += ((this.locked && size1(this.size) ? this.sway : 0) - this.swayK) * Math.min(1, dt * 2); if (this.swayK < 0.002) { this.swayK = this.roll = this.nod = 0; return; }
    this.swayT += dt; const t = this.swayT, k = this.swayK; this.roll = (Math.sin(t * 0.63) * 0.0026 + Math.sin(t * 1.07 + 1.3) * 0.0012) * k; this.nod = (Math.sin(t * 0.81 + 0.7) * 0.0022 + Math.sin(t * 1.9) * 0.0008) * k;
  }

  /**
   * Lowest eye height that keeps the near plane out of the ground: the highest terrain within ~0.6 m around and ahead of the camera (steep
   * hillsides rise towards the face) plus a margin. It only lifts the camera; it never blocks walking.
   */
  private clearance(): number {
    const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw), fx = -sy, fz = -cy, rx = cy, rz = -sy;
    let h = -Infinity;
    for (let i = 0; i < CLEAR_TAPS.length; i += 2) { const a = CLEAR_TAPS[i] * this.size, b = CLEAR_TAPS[i + 1] * this.size, y = this.world.walkAt(this.pos.x + fx * a + rx * b, this.pos.z + fz * a + rz * b, this.pos.y); if (y > h) h = y; }
    return h + 0.34 * this.size;
  }

  private apply(): void {
    this.eyeY = Math.max(this.eyeY, this.clearance());
    this.camera.position.set(this.pos.x, Math.max(this.eyeY + this.bobY + this.bowY, this.pos.y + 0.4), this.pos.z);
    this.camera.rotation.set(Math.max(-1.55, this.pitch + this.nod + this.bowPitch), this.yaw, this.roll);
    this.moved?.();
  }
}
