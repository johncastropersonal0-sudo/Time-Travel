import * as THREE from 'three';
import * as Art from './HomeArt';
import { homeMat } from './HomeMat';

/**
 * The mother of the ending, in the soft stylised look of the fire guardian: simple shapes, soft shading, a painted face. About 1.55 m tall, in a dusky
 * blue-green kimono with a pattern of plum blossoms and an ochre obi with a bow, her hair up in a low bun with a hairpin. A round head with a painted face
 * (big calm eyes with a light in them, thin brows, a small nose, a gentle smile; a second texture with the eyes shut for blinking), hair with strands,
 * hands, and a tray with her cooking on it (rice, soup, grilled fish, pickles). Eighteen meshes, five textures, no real lights; everything is thrown away with the room.
 * Animation is a few numbers moved every frame without creating anything: the walk (bob, sway, two feet peeking out of the hem), the head that turns to the
 * player and nods while she talks, a blink now and then, and two arms that follow the tray by simple two-bone reaching (so she can carry it and put it down).
 */
const UP = new THREE.Vector3(0, 1, 0);
const SHOULDER = 0.172, SY = 1.37, UPPER = 0.27, FORE = 0.25;                       // shoulders: sideways, height; arm segments in metres

export interface MomPose {
  /** 0 standing .. 1 walking */ walk: number;
  /** world point her head turns to */ look: THREE.Vector3;
  /** 0..1 how much she is talking */ talk: number;
  /** 0 the tray is carried .. 1 it stands on the table */ tray: number;
  /** 0 hands on the tray .. 1 folded in front of her */ fold: number;
  /** how far she bends forward */ bend: number;
}

export class Mother {
  readonly root = new THREE.Group();
  /** where the tray is when it stands on the table, in the world: set by the room (the table top, in front of her) */
  readonly table = new THREE.Vector3();
  private body = new THREE.Group(); private torso = new THREE.Group(); private head = new THREE.Group(); private tray = new THREE.Group();
  private headMesh: THREE.Mesh; private faceOpen: THREE.MeshBasicMaterial; private faceShut: THREE.MeshBasicMaterial;
  private upper: THREE.Mesh[] = []; private fore: THREE.Mesh[] = []; private hands: THREE.Mesh[] = []; private feet: THREE.Mesh[] = [];
  private owned: (THREE.Material | THREE.Texture | THREE.BufferGeometry)[] = [];
  private phase = 0; private t = 0; private blink = 0; private blinkAt = 2; private yaw = 0; private pitch = 0; private walkK = 0;
  private a = new THREE.Vector3(); private b = new THREE.Vector3(); private c = new THREE.Vector3(); private e = new THREE.Vector3(); private elbow = new THREE.Vector3(); private end = new THREE.Vector3();
  private p1 = new THREE.Vector3(); private p2 = new THREE.Vector3(); private p3 = new THREE.Vector3();

  constructor() {
    const own = <T extends THREE.Material | THREE.Texture | THREE.BufferGeometry>(x: T): T => { this.owned.push(x); return x; };
    const kimonoT = own(Art.kimono()), obiT = own(Art.obi()), faceT = own(Art.face(false)), blinkT = own(Art.face(true)), hairT = own(Art.hair());
    const kimono = own(homeMat(kimonoT, { wrap: 0.7 })), sleeve = own(homeMat(kimonoT, { wrap: 0.7, side: THREE.DoubleSide })), obi = own(homeMat(obiT, { wrap: 0.6 })), skin = own(homeMat(null, { tint: 0xf0cdb2, wrap: 0.8 }));
    this.faceOpen = own(homeMat(faceT, { wrap: 0.8 })); this.faceShut = own(homeMat(blinkT, { wrap: 0.8 }));
    const hair = own(homeMat(hairT, { alphaTest: 0.5, wrap: 0.5, side: THREE.DoubleSide })), hairSolid = own(homeMat(null, { tint: 0x241a16, wrap: 0.5 })), gold = own(homeMat(null, { tint: 0xd8b25a, emit: 0.25 })), red = own(homeMat(null, { tint: 0xc4382c }));
    const tabi = own(homeMat(null, { tint: 0xeee6d6, wrap: 0.6 })), lacquer = own(homeMat(null, { tint: 0x6e3023, wrap: 0.4 })), white = own(homeMat(null, { tint: 0xf3efe6, wrap: 0.6 })), rice = own(homeMat(null, { tint: 0xfffaf0, wrap: 0.8 }));
    const soup = own(homeMat(null, { tint: 0x8a5a34, wrap: 0.6 })), dark = own(homeMat(null, { tint: 0x2c2420, wrap: 0.4 })), fish = own(homeMat(null, { tint: 0xc08048, wrap: 0.6 })), green = own(homeMat(null, { tint: 0x6e9446, wrap: 0.7 }));
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0, sx = 1, sy = 1, sz = 1): THREE.Mesh => { own(g); const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.scale.set(sx, sy, sz); parent.add(o); return o; };

    // kimono: one lathe from the hem to the shoulders, a little oval; the seam is at the back, under the bow
    const prof = [[0.2, 0.02], [0.21, 0.16], [0.225, 0.4], [0.235, 0.7], [0.215, 0.9], [0.185, 1.02], [0.18, 1.12], [0.2, 1.24], [0.2, 1.32], [0.17, 1.4], [0.09, 1.45], [0.058, 1.48]].map(([r, y]) => new THREE.Vector2(r, y));
    const lathe = new THREE.LatheGeometry(prof, 28); const P = lathe.attributes.position; for (let i = 0; i < P.count; i++) { const ang = Math.atan2(P.getX(i), P.getZ(i)), y = P.getY(i); P.setXYZ(i, P.getX(i), y, P.getZ(i) * (1 + 0.04 * Math.sin(ang * 9 + y * 5) * (1 - y / 1.5))); }   // soft folds in the cloth
    lathe.computeVertexNormals(); const k = mesh(lathe, kimono, this.torso, 0, 0, 0, 1.12, 1, 0.82); k.rotation.y = Math.PI;
    const ob = mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.17, 24, 1, true), obi, this.torso, 0, 1.06, 0, 1.16, 1, 0.86); ob.scale.multiplyScalar(1.0);
    mesh(new THREE.BoxGeometry(0.34, 0.2, 0.07), obi, this.torso, 0, 1.08, -0.2); mesh(new THREE.BoxGeometry(0.09, 0.1, 0.09), obi, this.torso, 0, 1.08, -0.18);                            // the bow
    mesh(new THREE.CylinderGeometry(0.044, 0.05, 0.09, 12), skin, this.torso, 0, 1.45, 0);
    // head: a sphere seen flat from the front for the face, jaw narrowed, with ears, a nose and the hair over it
    const HR = 0.105, hg = new THREE.SphereGeometry(1, 48, 36), HP = hg.attributes.position, HU = hg.attributes.uv;
    for (let i = 0; i < HP.count; i++) { let x = HP.getX(i), y = HP.getY(i), z = HP.getZ(i); HU.setXY(i, x * 0.5 + 0.5, y * 0.5 + 0.5); if (y < 0) { const t = Math.min(1, -y); x *= 1 - 0.3 * t * t; z *= 1 - 0.12 * t * t; y *= 1 + 0.06 * t; } HP.setXYZ(i, x, y, z); }
    hg.computeVertexNormals(); this.head.position.set(0, 1.465, 0.005); this.torso.add(this.head);
    this.headMesh = mesh(hg, this.faceOpen, this.head, 0, 0.11, 0.0, HR * 0.95, HR * 1.12, HR * 0.98);
    for (const s of [-1, 1]) mesh(new THREE.SphereGeometry(1, 10, 8), skin, this.head, s * HR * 0.93, 0.105, 0.0, 0.016, 0.03, 0.02);
    mesh(new THREE.SphereGeometry(1, 10, 8), skin, this.head, 0, 0.088, HR * 0.955, 0.009, 0.011, 0.008);                                                                                 // the tip of the nose
    const hh = hg.clone(), HHP = hh.attributes.position, HHU = hh.attributes.uv; for (let i = 0; i < HHP.count; i++) if (HHP.getZ(i) < 0.05) HHU.setXY(i, HHP.getX(i) * 0.3 + 0.5, 0.02);   // the back of the head is all hair: the opening for the face is only at the front
    mesh(hh, hair, this.head, 0, 0.115, -0.004, HR * 1.0, HR * 1.16, HR * 1.03);
    mesh(new THREE.SphereGeometry(1, 14, 10), hairSolid, this.head, 0, 0.065, -HR * 1.0, 0.06, 0.052, 0.05);                                                                             // the bun, low at the back
    mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.17, 6), gold, this.head, 0.03, 0.07, -HR * 1.04, 1, 1, 1).rotation.z = 1.2; mesh(new THREE.SphereGeometry(0.014, 8, 6), red, this.head, 0.11, 0.1, -HR * 1.04);   // the hairpin and its bead

    // arms: an upper arm and a sleeve (the forearm), each side, and the hands
    for (const s of [-1, 1]) {
      const u = mesh(new THREE.CylinderGeometry(0.045, 0.04, UPPER, 10), sleeve, this.torso), f = mesh(new THREE.CylinderGeometry(0.05, 0.088, FORE, 12, 1, true), sleeve, this.torso), h = mesh(new THREE.SphereGeometry(1, 10, 8), skin, this.torso, 0, 0, 0, 0.032, 0.022, 0.052);
      this.upper[s < 0 ? 0 : 1] = u; this.fore[s < 0 ? 0 : 1] = f; this.hands[s < 0 ? 0 : 1] = h;
      const ft = mesh(new THREE.BoxGeometry(0.075, 0.05, 0.19), tabi, this.body, s * 0.07, 0.025, 0); this.feet[s < 0 ? 0 : 1] = ft;
    }
    // the tray: lacquered, with the meal on it
    mesh(new THREE.BoxGeometry(0.48, 0.022, 0.32), lacquer, this.tray); for (const [x, z, w, d] of [[0, 0.16, 0.48, 0.015], [0, -0.16, 0.48, 0.015], [0.24, 0, 0.015, 0.32], [-0.24, 0, 0.015, 0.32]]) mesh(new THREE.BoxGeometry(w, 0.03, d), lacquer, this.tray, x, 0.015, z);
    mesh(new THREE.CylinderGeometry(0.06, 0.04, 0.065, 16), white, this.tray, -0.13, 0.043, 0.07); mesh(new THREE.SphereGeometry(0.058, 14, 8, 0, 6.3, 0, 1.2), rice, this.tray, -0.13, 0.062, 0.07);   // the rice
    mesh(new THREE.CylinderGeometry(0.058, 0.038, 0.06, 16), dark, this.tray, 0.12, 0.04, 0.075); mesh(new THREE.CylinderGeometry(0.052, 0.052, 0.004, 16), soup, this.tray, 0.12, 0.071, 0.075);       // the miso soup
    mesh(new THREE.BoxGeometry(0.17, 0.012, 0.1), white, this.tray, -0.05, 0.017, -0.07); mesh(new THREE.SphereGeometry(1, 12, 8), fish, this.tray, -0.05, 0.036, -0.07, 0.07, 0.022, 0.03);          // the grilled fish
    mesh(new THREE.CylinderGeometry(0.04, 0.03, 0.025, 12), white, this.tray, 0.14, 0.02, -0.08); mesh(new THREE.SphereGeometry(1, 8, 6), green, this.tray, 0.14, 0.036, -0.08, 0.026, 0.012, 0.026);   // pickles
    for (const x of [-0.015, 0.015]) mesh(new THREE.CylinderGeometry(0.004, 0.003, 0.2, 5), dark, this.tray, x, 0.02, 0.14).rotation.z = Math.PI / 2;                                                       // chopsticks
    this.torso.add(this.tray); this.body.add(this.torso); this.body.scale.setScalar(0.93); this.root.add(this.body);
  }

  /** places a cylinder (its axis is y, `base` metres long) between two points */
  private limb(m: THREE.Mesh, p: THREE.Vector3, q: THREE.Vector3, base: number): void {
    m.position.copy(p).add(q).multiplyScalar(0.5); const v = this.e.subVectors(q, p), l = v.length() || 1; m.quaternion.setFromUnitVectors(UP, v.multiplyScalar(1 / l)); m.scale.set(1, l / base, 1);
  }
  /** shoulder to hand with the elbow bent outwards and down */
  private reach(i: number, hand: THREE.Vector3): void {
    const s = i ? 1 : -1, S = this.a.set(s * SHOULDER, SY, 0), d = this.b.subVectors(hand, S), dist = Math.min(d.length(), UPPER + FORE - 0.002); d.normalize();
    const along = (UPPER * UPPER - FORE * FORE + dist * dist) / (2 * dist), h = Math.sqrt(Math.max(UPPER * UPPER - along * along, 0));
    const pole = this.c.set(s * 0.7, -0.9, -0.25); pole.addScaledVector(d, -pole.dot(d)).normalize();                  // the pole: away from the body and down
    this.elbow.copy(S).addScaledVector(d, along).addScaledVector(pole, h); this.end.copy(S).addScaledVector(d, dist);
    this.limb(this.upper[i], S, this.elbow, UPPER); this.limb(this.fore[i], this.elbow, this.end, FORE); this.hands[i].position.copy(this.end); this.hands[i].rotation.set(0, 0, s * 0.3);
  }

  /** once per frame; `look` is a world point */
  update(dt: number, p: MomPose): void {
    this.t += dt; this.walkK += (p.walk - this.walkK) * (1 - Math.exp(-dt * 5)); this.phase += dt * 6.2 * this.walkK;
    const w = this.walkK, step = Math.sin(this.phase), bob = Math.abs(step) * 0.016 * w;
    this.body.position.y = bob; this.torso.rotation.z = Math.sin(this.phase * 0.5) * 0.022 * w; this.torso.rotation.x += (p.bend * 0.5 + 0.02 * w - this.torso.rotation.x) * (1 - Math.exp(-dt * 6));
    this.feet[0].position.z = 0.04 + 0.14 * Math.max(0, step) * w; this.feet[1].position.z = 0.04 + 0.14 * Math.max(0, -step) * w; this.feet[0].position.y = 0.025 + 0.03 * Math.max(0, step) * w; this.feet[1].position.y = 0.025 + 0.03 * Math.max(0, -step) * w;
    // the head turns to the point she looks at, a little of the body follows, a nod while she talks
    const r = this.root.position, dx = p.look.x - r.x, dz = p.look.z - r.z, dist = Math.hypot(dx, dz) || 1;
    let to = Math.atan2(dx, dz) - this.root.rotation.y; to = Math.atan2(Math.sin(to), Math.cos(to)); to = Math.max(-1.1, Math.min(1.1, to));
    const up = Math.max(-0.4, Math.min(0.4, Math.atan2(r.y + 1.45 - p.look.y, dist) * -1));
    const k = 1 - Math.exp(-dt * 4); this.yaw += (to - this.yaw) * k; this.pitch += (up - this.pitch) * k;
    this.head.rotation.set(this.pitch * 0.6 + p.talk * 0.05 * Math.sin(this.t * 11) - p.bend * 0.3, this.yaw * 0.78, Math.sin(this.t * 0.7) * 0.02); this.torso.rotation.y = this.yaw * 0.22;
    this.blinkAt -= dt; if (this.blinkAt < 0) { this.blink = 0.13; this.blinkAt = 2.2 + (Math.sin(this.t * 7.7) + 1) * 1.6; }
    this.blink = Math.max(0, this.blink - dt); const m = this.blink > 0 ? this.faceShut : this.faceOpen; if (this.headMesh.material !== m) this.headMesh.material = m;
    // the tray: carried in front of the chest, or put down on the table; the hands follow it, or fold
    const carry = this.p1.set(0, 1.0 + Math.sin(this.phase) * 0.004 * w, 0.37), down = this.p2.copy(this.table); this.torso.worldToLocal(down); down.y += 0.02;
    this.tray.position.lerpVectors(carry, down, p.tray);
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1, hold = this.p3.set(this.tray.position.x + s * 0.2, this.tray.position.y - 0.012, this.tray.position.z - 0.02);
      if (p.fold > 0) hold.lerp(this.p1.set(s * 0.045, 0.96, 0.24), p.fold);
      this.reach(i, hold);
    }
  }
  dispose(): void { this.root.removeFromParent(); for (const o of this.owned) o.dispose(); }
}
