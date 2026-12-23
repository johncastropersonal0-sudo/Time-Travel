import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Controller } from '../player/Controller';
import type { World } from '../world/World';
import type { Body } from './Body';

/**
 * Zombies for a giant developer to step on (dev panel only; a cartoon, with only a little blood). They climb out of the ground, shuffle towards the giant with their arms held out and crowd round the feet. A
 * sandal presses them into a wide flat pancake with crossed eyes and the print of the sandal on it; being undead they peel off the ground like paper a few seconds later, pop back into shape, sway with stars round their heads and
 * come on again. Flying into them knocks them over: they tumble through the air, take others with them, lie there for a moment and get up. They are there only while the developer is a giant, and are drawn large enough to be seen from up there. Instanced meshes: three for the zombies, two for the pancake, three for
 * stars and dust.
 */
const N = 220, STARS = 260, PUFFS = 360, HALO = 240, DROPS = 200, SHOULDER = 1.22, THIN = 0.14, WIDE = 2.2, ROBES = [0x3f5a7a, 0x7a3b34, 0x4f6b4a, 0x8a6b3c, 0x5d4a72, 0xa8553a, 0x2f5f66, 0xb58a9a, 0x6d6a5c, 0xc7a24e], CLIMB = 1.3;
// after the squash, in seconds: peel up, stand there flat, pop into shape, sway
const PEEL = 0.45, SHEET = 0.7, POP = 0.7, DIZZY = 1.7, RISE = 0.9;
/** `flat`: seconds since the squash (0: on their feet); `popped`: the pop has been heard; `born`: seconds since they began to climb out of the ground;
 *  `ko`: seconds since they were knocked over (0: not), `lain`: of these, lying still; `roll`: how far round they have turned, on the way to `end` */
interface Man { x: number; y: number; z: number; to: number; yaw: number; phase: number; flat: number; popped: boolean; born: number; ko: number; lain: number; vx: number; vy: number; vz: number; roll: number; end: number; tall: number; tilt: THREE.Quaternion; robe: THREE.Color }
interface Bit { x: number; y: number; z: number; vx: number; vy: number; vz: number; r: number; age: number }
const UP = new THREE.Vector3(0, 1, 0), ease = (t: number): number => { const u = Math.min(1, Math.max(0, t)); return u * u * (3 - 2 * u); };

/** worn cloth, white so that each robe tints it: a woven grid with small crosses, seams, stains, holes with frayed edges. The top eighth stays plain, for the hands on the same mesh */
function cloth(): THREE.CanvasTexture {
  const S = 512, cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d')!, R = Math.random; g.fillStyle = '#fff'; g.fillRect(0, 0, S, S); const top = S / 8;
  g.save(); g.beginPath(); g.rect(0, top + 6, S, S); g.clip(); g.fillStyle = '#e9e5da'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < S; i += 3) { g.fillStyle = `rgba(40,36,28,${0.05 + 0.13 * R()})`; g.fillRect(i, 0, 1, S); g.fillStyle = `rgba(40,36,28,${0.04 + 0.12 * R()})`; g.fillRect(0, i, S, 1); }
  for (let y = 0; y < 14; y++) for (let x = 0; x < 16; x++) { const a = x * 32 + (y % 2) * 16 + 8, b = top + y * 32 + 18; g.fillStyle = `rgba(255,252,236,${0.35 + 0.5 * R()})`; g.fillRect(a - 6, b - 1.5, 12, 3); g.fillRect(a - 1.5, b - 6, 3, 12); }      // the kasuri pattern, half washed out
  for (let i = 0; i < 34; i++) { const x = R() * S, y = top + R() * S, r = 14 + 60 * R() * R(), c = R() < 0.6 ? '58,44,26' : '52,66,34', h = g.createRadialGradient(x, y, r * 0.2, x, y, r); h.addColorStop(0, `rgba(${c},${0.25 + 0.3 * R()})`); h.addColorStop(0.8, `rgba(${c},.16)`); h.addColorStop(1, `rgba(${c},0)`); g.fillStyle = h; g.fillRect(x - r, y - r, 2 * r, 2 * r); }
  for (let i = 0; i < 9; i++) {      // tears: a dark slit, threads across it
    const x = R() * S, y = top + 30 + R() * (S - top - 60), l = 14 + 26 * R(), w = 3 + 6 * R(); g.save(); g.translate(x, y); g.rotate((R() - 0.5) * 1.2); g.fillStyle = '#14120e'; g.beginPath(); g.moveTo(0, -l); for (let n = 0; n <= 6; n++) g.lineTo(w * (0.4 + R()), -l + n * l / 3); g.lineTo(0, l); for (let n = 6; n >= 0; n--) g.lineTo(-w * (0.4 + R()), -l + n * l / 3); g.fill();
    g.strokeStyle = 'rgba(236,228,204,.85)'; g.lineWidth = 1; for (let n = 0; n < 5; n++) { const b = -l * 0.7 + n * l * 0.35; g.beginPath(); g.moveTo(-w * 1.5, b); g.lineTo(w * 1.5, b + (R() - 0.5) * 6); g.stroke(); } g.restore(); }
  g.fillStyle = 'rgba(30,26,20,.4)'; g.fillRect(S * 0.25, 0, 2, S); g.fillRect(S * 0.77, 0, 2, S); g.setLineDash([7, 6]); g.strokeStyle = 'rgba(240,232,210,.7)'; g.beginPath(); g.moveTo(S * 0.25 + 6, 0); g.lineTo(S * 0.25 + 6, S); g.moveTo(S * 0.77 + 6, 0); g.lineTo(S * 0.77 + 6, S); g.stroke(); g.restore();
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}

/** under a pancake: the ground cracked by the step, and a little blood */
function splat(): THREE.CanvasTexture {
  const S = 512, C = S / 2, cv = document.createElement('canvas'); cv.width = cv.height = S; const g = cv.getContext('2d')!, R = Math.random, ph = [0, 1, 2, 3].map(() => R() * 6.283);
  g.lineCap = 'round'; g.lineJoin = 'round'; for (let n = 0; n < 11; n++) { let a = n * 0.571 + R() * 0.3, x = C + Math.cos(a) * 60, y = C + Math.sin(a) * 60; const steps = 5 + Math.floor(R() * 4); for (let k = 0; k < steps; k++) { const nx = x + Math.cos(a) * 24, ny = y + Math.sin(a) * 24; g.strokeStyle = `rgba(24,18,12,${0.85 - k * 0.07})`; g.lineWidth = Math.max(1, 7 - k); g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke(); if (R() < 0.35) { g.lineWidth = 1.6; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a + 0.9) * 22, y + Math.sin(a + 0.9) * 22); g.stroke(); } x = nx; y = ny; a += (R() - 0.5) * 0.8; } }
  const blob = (r: number, c: string): void => { g.fillStyle = c; g.beginPath(); for (let a = 0; a < 6.29; a += 0.04) { const f = 1 + 0.16 * Math.sin(a * 3 + ph[0]!) + 0.1 * Math.sin(a * 5 + ph[1]!) + 0.05 * Math.sin(a * 11 + ph[2]!); g.lineTo(C + Math.cos(a) * r * f, C + Math.sin(a) * r * f); } g.fill(); };
  blob(102, '#5c0808'); blob(95, '#8a0d0c'); for (let n = 0; n < 46; n++) { const a = R() * 6.283, d = 125 + 95 * R() ** 1.6, r = 1.5 + 7 * R() ** 3; g.fillStyle = R() < 0.5 ? '#6d0a09' : '#8a0d0c'; g.beginPath(); g.ellipse(C + Math.cos(a) * d, C + Math.sin(a) * d, r * 1.6, r, a, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

export class Crowd {
  readonly group = new THREE.Group(); shown = true; stepped = 0; knocked = 0; /** also while the developer is of normal size */ always = false;
  private men: Man[] = []; private robe: THREE.InstancedMesh; private body: THREE.InstancedMesh; private arms: THREE.InstancedMesh;
  private extras: THREE.InstancedMesh[]; private splay: THREE.InstancedMesh; private dizzy: THREE.InstancedMesh; private starMesh: THREE.InstancedMesh; private puffMesh: THREE.InstancedMesh; private halo: THREE.InstancedMesh; private splats: THREE.InstancedMesh; private dropMesh: THREE.InstancedMesh; private drops: Bit[] = []; private nextDrop = 0;
  private stars: Bit[] = []; private puffs: Bit[] = []; private nextStar = 0; private nextPuff = 0;
  private last = 0; private turn = 0; private lastSound = 0; private nextGroan = 0; private was = new THREE.Vector3(NaN, 0, 0); private spread = 0;
  private m = new THREE.Matrix4(); private a = new THREE.Matrix4(); private q = new THREE.Quaternion(); private r = new THREE.Quaternion(); private e = new THREE.Euler(0, 0, 0, 'YXZ'); private p = new THREE.Vector3(); private s = new THREE.Vector3(); private none = new THREE.Matrix4().makeScale(0, 0, 0);

  constructor(scene: THREE.Scene, private c: Controller, private world: World, private legs: Body, private sound: (kind: 'squash' | 'pop' | 'groan' | 'knock') => void) {
    const paint = (g: THREE.BufferGeometry, hex: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1): THREE.BufferGeometry => {
      g.scale(sx, sy, sz); g.translate(x, y, z); const k = new THREE.Color(hex), n = g.attributes.position!.count, col = new Float32Array(n * 3); for (let i = 0; i < n; i++) col.set([k.r, k.g, k.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); return g; };
    const ball = (): THREE.BufferGeometry => new THREE.SphereGeometry(1, 12, 8), cyl = (a: number, b: number, h: number): THREE.BufferGeometry => new THREE.CylinderGeometry(a, b, h, 12), W = 0xffffff, SKIN = 0x86ad62, HAIR = 0x1d1714;
    const box = (x: number, y: number, z: number, turn = 0): THREE.BufferGeometry => new THREE.BoxGeometry(x, y, z).rotateZ(turn), fine = (): THREE.BufferGeometry => new THREE.SphereGeometry(1, 18, 12), bead = (): THREE.BufferGeometry => new THREE.SphereGeometry(1, 7, 5);
    /** darker and lighter by place: `f` gives the brightness at a point */
    const shade = (g: THREE.BufferGeometry, f: (x: number, y: number, z: number) => number): THREE.BufferGeometry => { const P = g.attributes.position!, C = g.attributes.color!; for (let i = 0; i < P.count; i++) { const v = f(P.getX(i), P.getY(i), P.getZ(i)); C.setXYZ(i, C.getX(i) * v, C.getY(i) * v, C.getZ(i) * v); } return g; };
    const blotch = (x: number, y: number, z: number): number => 0.9 + 0.2 * Math.sin(x * 47 + y * 31) * Math.sin(z * 43 - y * 53) + 0.13 * Math.sin(x * 97 + z * 89 + y * 71);
    const skin = (g: THREE.BufferGeometry): THREE.BufferGeometry => shade(g, blotch);
    /** cloth takes the woven part of the picture, everything else on the same mesh its plain top edge */
    const woven = (g: THREE.BufferGeometry, tall = 1): THREE.BufferGeometry => { const U = g.attributes.uv!; for (let i = 0; i < U.count; i++) U.setY(i, 0.02 + 0.82 * U.getY(i) * tall); return g; };
    const plain = (g: THREE.BufferGeometry): THREE.BufferGeometry => { const U = g.attributes.uv!; for (let i = 0; i < U.count; i++) U.setXY(i, 0.5, 0.95); return g; };
    /** an open tube of cloth: folds that deepen downwards and a torn hem; dark inside, muddy below */
    const drape = (a: number, b: number, h: number, seg: number, folds: number, deep: number, torn: number): THREE.BufferGeometry => {
      const g = new THREE.CylinderGeometry(a, b, h, seg, 5, true), P = g.attributes.position!; for (let i = 0; i < P.count; i++) { const x = P.getX(i), y = P.getY(i), z = P.getZ(i), t = 0.5 - y / h, w = Math.atan2(z, x), f = 1 + deep * t * (Math.sin(w * folds) + 0.4 * Math.sin(w * (folds * 2 + 1) + 1)); P.setXYZ(i, x * f, y + (t > 0.99 ? torn * (0.5 + 0.5 * Math.sin(w * 11) * Math.sin(w * 5 + 2) + 0.3 * Math.sin(w * 23)) : 0), z * f); }
      g.computeVertexNormals(); return g; };
    const mud = (g: THREE.BufferGeometry, from: number, to: number): THREE.BufferGeometry => shade(g, (x, y, z) => { const t = Math.min(1, Math.max(0, (y - from) / (to - from))); return (0.45 + 0.55 * t) * (0.93 + 0.1 * Math.sin(x * 29 + z * 37)); });
    const robe = mergeGeometries([mud(paint(woven(drape(0.2, 0.27, 0.72, 40, 7, 0.09, 0.2)), W, 0, 0.52, 0, 1, 1, 0.8), 0.16, 0.6), paint(woven(drape(0.155, 0.2, 0.42, 28, 5, 0.04, 0), 0.6), W, 0, 1.08, 0, 1, 1, 0.75), paint(woven(fine(), 0.4), W, 0, 1.26, 0, 0.19, 0.08, 0.13),
      paint(plain(cyl(0.19, 0.2, 0.02)), 0x15130f, 0, 0.6, 0, 1, 1, 0.75), paint(plain(ball()), 0x14100c, -0.07, 1.08, -0.118, 0.055, 0.055, 0.03),
      ...[-1, 1].map((e) => paint(plain(box(0.05, 0.27, 0.014, e * -0.4)), 0xcfc8ae, e * 0.052, 1.16, -0.14 - 0.005 * e)), paint(plain(box(0.12, 0.13, 0.012, 0.12)), 0xb9a884, 0.1, 0.66, -0.19)])!;      // the collar, crossed as a V, and a sewn-on patch
    const body = mergeGeometries([skin(paint(fine(), SKIN, 0, 1.5, 0, 0.125, 0.145, 0.13)), skin(paint(fine(), SKIN, 0, 1.435, -0.022, 0.095, 0.07, 0.1)), skin(paint(cyl(0.05, 0.055, 0.12), SKIN, 0, 1.34, 0)),
      shade(paint(fine(), HAIR, 0, 1.55, 0.025, 0.135, 0.125, 0.135), (x, y, z) => 0.7 + 1.1 * Math.max(0, Math.sin(Math.atan2(x, z - 0.02) * 17 + y * 5))), paint(ball(), HAIR, 0.02, 1.69, 0.04, 0.052, 0.05, 0.05), paint(cyl(0.03, 0.03, 0.02), 0xa23a2c, 0.015, 1.655, 0.035),
      paint(drape(0.206, 0.212, 0.14, 32, 9, 0.012, 0), 0xd8c49a, 0, 0.9, 0, 1, 1, 0.82), ...[-0.035, 0.035].map((y) => paint(cyl(0.213, 0.213, 0.012), 0x8c4a34, 0, 0.9 + y, 0, 1, 1, 0.82)),
      // eyes in dark hollows, with red-rimmed lids; the left one far too large
      ...([[-0.05, 1.515, 1.25], [0.05, 1.505, 0.92]] as const).flatMap(([x, y, r]) => [paint(ball(), 0x3d4c2c, x, y - 0.004, -0.098, 0.044 * r, 0.047 * r, 0.024), paint(bead(), 0xf4eea6, x, y, -0.11, 0.032 * r, 0.035 * r, 0.022), paint(bead(), 0xb9542e, x + 0.004, y - 0.002, -0.124, 0.015 * r, 0.016 * r, 0.01), paint(bead(), 0x0d0a08, x + 0.005, y - 0.002, -0.1315, 0.008 * r, 0.009 * r, 0.006), paint(ball(), 0x6b8a4c, x, y + 0.024 * r, -0.108, 0.036 * r, 0.014 * r, 0.027)]),
      // a crooked nose, a mouth with odd teeth, a chewed lip
      paint(bead(), 0x7a9c58, 0.003, 1.474, -0.13, 0.017, 0.026, 0.022), ...[-1, 1].map((e) => paint(bead(), 0x26301a, e * 0.009 + 0.003, 1.459, -0.147, 0.005, 0.005, 0.005)), paint(ball(), 0x4e3328, 0, 1.418, -0.107, 0.06, 0.037, 0.02), paint(ball(), 0x1b0b0a, 0, 1.418, -0.114, 0.05, 0.028, 0.02),
      ...([[-0.03, 1.434, 0.016], [-0.008, 1.437, 0.021], [0.017, 1.436, 0.013], [0.024, 1.403, 0.019], [-0.018, 1.4, 0.014]] as const).map(([x, y, h], n) => paint(box(0.012, h, 0.01, (n - 2) * 0.12), n % 2 ? 0xe9deb0 : 0xc9b67c, x, y, -0.133)),
      ...[-1, 1].flatMap((e) => [skin(paint(bead(), 0x7aa058, e * 0.125, 1.5, 0.005, 0.02, 0.036, 0.026)), paint(bead(), 0x4c6636, e * 0.133, 1.5, -0.006, 0.009, 0.02, 0.014), paint(box(0.066, 0.013, 0.016, e * -0.35), HAIR, e * 0.052, 1.571, -0.117), paint(bead(), 0x5d7a42, e * 0.075, 1.458, -0.084, 0.024, 0.03, 0.02)]),
      // sewn cuts on the cheek and the forehead, ribs in the hole on the chest, stitches round the patch, the knot of the sash
      ...([[-0.078, 1.452, -0.105, 0.5, 0.07], [0.02, 1.553, -0.123, -0.25, 0.06]] as const).flatMap(([x, y, z, t, l]) => [paint(box(l, 0.008, 0.01, t), 0x5a2620, x, y, z), ...[-0.36, 0, 0.36].map((e) => paint(box(0.006, 0.028, 0.012, t), 0x1d1512, x + e * l * Math.cos(t), y + e * l * Math.sin(t), z - 0.001))]),
      ...[-1, 0, 1].map((e) => paint(new THREE.CylinderGeometry(0.0075, 0.0075, 0.085, 6).rotateZ(1.57 + e * 0.12), 0xe4dcbe, -0.07, 1.08 + e * 0.027, -0.147)), ...[-1, 1].flatMap((e) => [-0.04, 0, 0.04].flatMap((n) => [paint(box(0.007, 0.026, 0.008), 0xf0e8cc, 0.1 + n, 0.66 + e * 0.063, -0.197), paint(box(0.026, 0.007, 0.008), 0xf0e8cc, 0.1 + e * 0.058, 0.66 + n, -0.197)])),
      ...[-1, 1].flatMap((e) => [paint(ball(), 0xb59f6c, e * 0.05, 0.9, 0.175, 0.055, 0.04, 0.025), paint(box(0.035, 0.2, 0.01, e * 0.2), 0xb59f6c, e * 0.03, 0.78, 0.2)]),
      // loose hair
      ...[0, 1, 2, 3, 4, 5, 6, 7].map((n) => { const w = n * 0.9 + 0.3; return paint(new THREE.ConeGeometry(0.014, 0.13 + 0.05 * Math.sin(n * 3), 5).rotateX(Math.cos(w) * 0.9).rotateZ(-Math.sin(w) * 0.9), HAIR, Math.sin(w) * 0.095, 1.655, 0.025 + Math.cos(w) * 0.095); }), ...[-0.1, -0.065, 0.09, 0.11].map((x, n) => paint(new THREE.ConeGeometry(0.01, 0.16 + 0.03 * n, 5).rotateX(Math.PI).rotateZ(x), HAIR, x * 1.15, 1.5, -0.075 + 0.02 * n)),
      // shins, and toes over straw sandals, one of them lost
      ...[-1, 1].flatMap((e) => [skin(paint(cyl(0.047, 0.04, 0.34), SKIN, e * 0.09, 0.19, 0)), skin(paint(ball(), SKIN, e * 0.09, 0.045, -0.045, 0.045, 0.032, 0.095)), ...[-1, 0, 1].map((n) => paint(bead(), 0x9cc274, e * 0.09 + n * 0.026, 0.034, -0.138, 0.013, 0.014, 0.02))]), paint(ball(), 0xb8934f, -0.09, 0.014, -0.04, 0.062, 0.014, 0.13), paint(box(0.1, 0.012, 0.03), 0x8f6a34, -0.09, 0.072, -0.075)])!;
    const HAND = SKIN, arm = [-1, 1].flatMap((e) => [mud(paint(woven(drape(0.055, 0.1, 0.34, 20, 4, 0.07, 0.09), 0.5), W, e * 0.215, -0.17, 0), -0.36, -0.1), skin(paint(plain(cyl(0.034, 0.028, 0.34)), HAND, e * 0.215, -0.31, 0)), skin(paint(plain(ball()), HAND, e * 0.215, -0.49, 0, 0.044, 0.05, 0.024)),
      ...[-1.5, -0.5, 0.5, 1.5].flatMap((n) => [paint(plain(new THREE.CylinderGeometry(0.0095, 0.008, 0.055, 6).rotateZ(n * 0.16)), HAND, e * 0.215 + n * 0.022, -0.548, -0.004), paint(plain(new THREE.CylinderGeometry(0.0085, 0.006, 0.05, 6).rotateX(0.5).rotateZ(n * 0.16)), HAND, e * 0.215 + n * 0.031, -0.592, -0.016), paint(plain(bead()), 0x5a5136, e * 0.215 + n * 0.035, -0.616, -0.026, 0.006, 0.011, 0.005)]),
      paint(plain(new THREE.CylinderGeometry(0.012, 0.008, 0.07, 6).rotateZ(-e * 0.9)), HAND, e * 0.163, -0.505, -0.006), paint(plain(cyl(0.0345, 0.0345, 0.045)), 0xf4eedc, e * 0.215, -0.4, 0)].map((g) => g.rotateX(e * 0.16))), arms = mergeGeometries(arm)!;
    // (in the shader: the hands, the collar and the patch keep their own colour instead of the robe's)
    const weave = cloth(), make = (g: THREE.BufferGeometry, wov = false): THREE.InstancedMesh => { const o = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, map: wov ? weave : null, bumpMap: wov ? weave : null, bumpScale: 1.2, side: wov ? THREE.DoubleSide : THREE.FrontSide }), N); if (wov) { const mt = o.material as THREE.MeshStandardMaterial; mt.onBeforeCompile = (h) => { h.vertexShader = h.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\n if (uv.y > 0.9) vColor.rgb = color.rgb;'); }; mt.customProgramCacheKey = () => 'dev-cloth'; } o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); o.frustumCulled = false; o.receiveShadow = true; o.layers.disable(1); this.group.add(o); return o; };
    this.robe = make(robe, true); this.body = make(body); this.arms = make(arms, true);
    // what sets some of them apart: a torn straw hat, an arrow through the back, a bandage round the head
    const brim = new THREE.ConeGeometry(0.3, 0.17, 26, 3), BP = brim.attributes.position!; for (let i = 0; i < BP.count; i++) { const x = BP.getX(i), z = BP.getZ(i), r = Math.hypot(x, z); if (r > 0.25) { const f = 1 - 0.22 * Math.max(0, Math.sin(Math.atan2(z, x) * 7)) * Math.abs(Math.sin(Math.atan2(z, x) * 3)); BP.setXYZ(i, x * f, BP.getY(i) - 0.012 * Math.sin(r * 90), z * f); } }
    const hat = shade(paint(brim.rotateX(0.12), 0xc9a860, 0, 1.69, 0.02), (x, y, z) => 0.72 + 0.3 * Math.sin(Math.atan2(x, z) * 38) * Math.sin(y * 160) + 0.15 * Math.sin(Math.hypot(x, z) * 120));
    const shaft = (g: THREE.BufferGeometry, z: number): THREE.BufferGeometry => g.rotateX(Math.PI / 2).translate(0, 0, z), arrow = [paint(shaft(new THREE.CylinderGeometry(0.009, 0.009, 0.85, 6), 0), 0x9a7648, 0, 0, 0), paint(shaft(new THREE.ConeGeometry(0.028, 0.09, 4), 0).rotateY(Math.PI), 0x8b8f94, 0, 0, -0.46), ...[0, 1, 2].map((n) => paint(new THREE.BoxGeometry(0.004, 0.09, 0.15).translate(0, 0.045, 0.36).rotateZ(n * 2.094), n ? 0xe8e2d2 : 0xa23a2c, 0, 0, 0))].map((g) => g.rotateX(-0.28).rotateY(0.3).translate(0.07, 1.13, 0.05));
    const wrap = [0, 1, 2].map((n) => paint(new THREE.CylinderGeometry(0.143, 0.143, 0.026, 22, 1, true).rotateZ(0.1 - n * 0.09).rotateX(0.1), n === 1 ? 0xd9d0b8 : 0xefe8d6, 0, 1.575 + n * 0.02, 0.012)).concat([paint(box(0.03, 0.17, 0.006, 0.25), 0xe3dac4, 0.05, 1.48, 0.155), paint(ball(), 0x7d6a35, -0.06, 1.595, -0.117, 0.03, 0.017, 0.012)]);
    this.extras = [hat, mergeGeometries(arrow)!, mergeGeometries(wrap)!].map((g) => make(g)); for (const o of this.extras) { (o.material as THREE.MeshStandardMaterial).side = THREE.DoubleSide; for (let i = 0; i < N; i++) o.setMatrixAt(i, this.none); }
    for (let i = 0; i < N; i++) this.men.push({ x: NaN, y: 0, z: 0, to: Math.random() * 6.28, yaw: 0, phase: Math.random() * 9, flat: 0, popped: true, born: 0, ko: 0, lain: 0, vx: 0, vy: 0, vz: 0, roll: 0, end: 0, tall: 0.94 + 0.18 * Math.random(), tilt: new THREE.Quaternion(), robe: new THREE.Color(ROBES[i % ROBES.length]!).lerp(new THREE.Color(0x5d5f4a), 0.35).multiplyScalar(0.85 + 0.35 * Math.random()) });
    this.men.forEach((_, i) => this.paint(i));
    // the pancake: arms flung out, and a face with crossed eyes and the tongue out
    const spread = [-1, 1].flatMap((e) => [paint(woven(drape(0.06, 0.1, 0.44, 20, 4, 0.07, 0.09), 0.5).rotateZ(e * 1.95), W, e * 0.36, 1.32, 0), paint(plain(ball()), SKIN, e * 0.6, 1.42, 0, 0.055, 0.055, 0.045), ...[-1.5, -0.5, 0.5, 1.5].map((n) => paint(plain(cyl(0.013, 0.009, 0.1)).rotateZ(e * (1.95 + n * 0.3)), SKIN, e * (0.67 - 0.012 * n * n), 1.45 - n * 0.036, 0))]);
    const cross = (x: number): THREE.BufferGeometry[] => [paint(ball(), 0xffffff, x, 1.51, -0.115, 0.046, 0.05, 0.025), ...[-1, 1].map((e) => paint(new THREE.BoxGeometry(0.085, 0.02, 0.016).rotateZ(e * 0.785), 0x111111, x, 1.51, -0.146))];
    // pressed into it: the tread of a straw sandal, creases, one eye out on its stalk, teeth knocked loose
    const tread: THREE.BufferGeometry[] = []; for (let n = 0; n < 11; n++) { const u = n / 10 * 2 - 1, w = 0.15 * Math.sqrt(1 - u * u * 0.82) * (u < 0 ? 0.86 : 1); tread.push(paint(plain(box(w * 2, 0.026, 0.01, n % 2 ? 0.1 : -0.1)), 0x2b2117, 0.02, 0.8 + u * 0.4, -0.262)); for (const e of [-1, 1]) if (n < 10) tread.push(paint(plain(box(0.013, 0.086, 0.01)), 0x2b2117, 0.02 + e * w, 0.84 + u * 0.4, -0.262)); }
    const crease = [-1, 1].flatMap((e) => [0.28, 0.42, 1.12, 1.2].map((y, n) => paint(plain(box(0.1 + 0.02 * n, 0.007, 0.01, e * (0.35 - n * 0.12))), 0x1c1813, e * (n < 2 ? 0.19 : 0.12), y, -0.262)));
    const gone = [paint(plain(new THREE.CylinderGeometry(0.008, 0.008, 0.16, 6).rotateZ(-0.95)), 0xb5554a, 0.12, 1.56, -0.2), paint(plain(fine()), 0xf7f1d8, 0.2, 1.61, -0.2, 0.05, 0.075, 0.2), paint(plain(ball()), 0xb9542e, 0.212, 1.615, -0.37, 0.022, 0.034, 0.05), paint(plain(bead()), 0x0d0a08, 0.214, 1.617, -0.41, 0.011, 0.018, 0.04),
      ...([[-0.2, 1.52, 0.4], [-0.25, 1.4, 1.3], [0.25, 1.43, -0.5], [-0.16, 1.68, 2]] as const).map(([x, y, t]) => paint(plain(box(0.022, 0.034, 0.12, t)), 0xeadfb4, x, y, -0.02)), paint(plain(ball()), 0x8a0d0c, 0.025, 1.375, -0.2, 0.032, 0.02, 0.06), paint(plain(ball()), 0x8a0d0c, -0.1, 1.09, -0.26, 0.045, 0.032, 0.03)];
    spread.push(...tread, ...crease, ...gone);
    this.splay = make(mergeGeometries(spread)!, true);
    const under = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2); under.setAttribute('aFade', new THREE.InstancedBufferAttribute(new Float32Array(N), 1).setUsage(THREE.DynamicDrawUsage));
    const stain = new THREE.MeshStandardMaterial({ map: splat(), transparent: true, roughness: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }); stain.customProgramCacheKey = () => 'dev-splat';
    stain.onBeforeCompile = (h) => { h.vertexShader = h.vertexShader.replace('#include <common>', '#include <common>\nattribute float aFade; varying float vFade;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vFade = aFade;'); h.fragmentShader = h.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFade;').replace('#include <map_fragment>', '#include <map_fragment>\n diffuseColor.a *= vFade;'); };
    this.splats = new THREE.InstancedMesh(under, stain, N); this.splats.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.splats.frustumCulled = false; this.splats.layers.disable(1); this.splats.renderOrder = 1; this.group.add(this.splats); for (let i = 0; i < N; i++) this.splats.setMatrixAt(i, this.none); this.dizzy = make(mergeGeometries([...cross(-0.055), ...cross(0.055), paint(ball(), 0x7a2a22, 0, 1.425, -0.118, 0.045, 0.024, 0.02), paint(ball(), 0xe8707a, 0.012, 1.385, -0.132, 0.026, 0.05, 0.016)])!);
    for (let i = 0; i < N; i++) { this.splay.setMatrixAt(i, this.none); this.dizzy.setMatrixAt(i, this.none); this.splay.setColorAt(i, this.men[i]!.robe); }
    // stars and dust
    const five = new THREE.Shape(); for (let n = 0; n < 10; n++) { const a = n * Math.PI / 5, r = n % 2 ? 0.45 : 1; five[n ? 'lineTo' : 'moveTo'](Math.sin(a) * r, Math.cos(a) * r); }
    const star = new THREE.ExtrudeGeometry(five, { depth: 0.3, bevelEnabled: false }).translate(0, 0, -0.15), few = (g: THREE.BufferGeometry, mt: THREE.Material, n: number): THREE.InstancedMesh => { const o = new THREE.InstancedMesh(g, mt, n); o.instanceMatrix.setUsage(THREE.DynamicDrawUsage); o.frustumCulled = false; o.layers.disable(1); for (let i = 0; i < n; i++) o.setMatrixAt(i, this.none); this.group.add(o); return o; };
    const gold = new THREE.MeshStandardMaterial({ color: 0xffd23c, emissive: 0xffb400, emissiveIntensity: 0.55, roughness: 0.5 });
    this.starMesh = few(star, gold, STARS); this.halo = few(star, gold, HALO); this.puffMesh = few(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0xe9dfc8, roughness: 1 }), PUFFS);
    const bit = (): Bit => ({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: 0, age: 9 }); for (let i = 0; i < STARS; i++) this.stars.push(bit()); for (let i = 0; i < PUFFS; i++) this.puffs.push(bit());
    this.dropMesh = few(new THREE.SphereGeometry(1, 7, 5), new THREE.MeshStandardMaterial({ color: 0x8a0d0c, roughness: 0.35 }), DROPS); for (let i = 0; i < DROPS; i++) this.drops.push(bit());
    this.group.visible = false; this.group.name = 'dev-crowd'; scene.add(this.group);
  }

  /** a free spot round the giant, more often in front, never under a foot */
  private put(o: Man, far: number, k: number): void {
    const { c, world } = this;
    for (let i = 0; i < 12; i++) {
      const a = c.yaw + (Math.random() < 0.6 ? (Math.random() - 0.5) * 1.8 : Math.random() * 6.28), d = far * (c.fly && this.turn > 1 ? 0.5 + 0.48 * Math.random() : 0.1 + 0.86 * Math.sqrt(Math.random())), x = c.pos.x - Math.sin(a) * d, z = c.pos.z - Math.cos(a) * d, y = world.groundAt(x, z);
      if (world.colliders.hit(x, z, 0.4 * Math.min(k, 3), y)) continue;
      o.x = x; o.z = z; o.y = y; o.flat = o.ko = 0; o.born = c.fly ? CLIMB : -Math.random() * 1.5; o.popped = true; o.to = o.yaw = Math.random() * 6.28; return;
    }
  }

  /** the hat, the arrow or the bandage goes where the body goes */
  private wear(i: number, m: THREE.Matrix4): void { const x = this.extras[i % 5]; if (x) x.setMatrixAt(Math.floor(i / 5), m); }
  private paint(i: number): void { this.robe.setColorAt(i, this.men[i]!.robe); this.arms.setColorAt(i, this.men[i]!.robe); }
  /** how the ground lies at (x, z), looked at over the distance `r` */
  private tilt(x: number, z: number, r: number, out: THREE.Quaternion): THREE.Quaternion { const g = (a: number, b: number): number => this.world.groundAt(a, b); this.p.set(g(x - r, z) - g(x + r, z), 2 * r, g(x, z - r) - g(x, z + r)).normalize(); return out.setFromUnitVectors(UP, this.p); }
  /** dust pushed out in a ring from (x, z) */
  private dust(x: number, z: number, from: number, k: number, count: number): void {
    const y = this.world.groundAt(x, z); for (let n = 0; n < count; n++) { const a = (n + Math.random() * 0.6) / count * 6.283, v = (2 + 1.6 * Math.random()) * k; Object.assign(this.puffs[this.nextPuff]!, { x: x + Math.cos(a) * from, y: y + 0.06 * k, z: z + Math.sin(a) * from, vx: Math.cos(a) * v, vy: 0.5 * k * Math.random(), vz: Math.sin(a) * v, r: (0.05 + 0.06 * Math.random()) * k, age: 0 }); this.nextPuff = (this.nextPuff + 1) % PUFFS; } }
  /** thrown over by something that comes with the speed (vx, vz): on the back when hit from the front, else on the face, with a somersault or two for a hard hit */
  private knock(o: Man, vx: number, vz: number, k: number, stars: boolean): void {
    const v = Math.hypot(vx, vz) || 1, w = Math.min(v * 0.75, 9 * k ** 0.6) * (0.75 + 0.5 * Math.random()), a = Math.atan2(vx, vz) + (Math.random() - 0.5) * 0.9, front = -Math.sin(o.yaw) * vx - Math.cos(o.yaw) * vz < 0, turns = Math.min(2, Math.floor(w / (3.2 * k ** 0.6) + Math.random() * 0.6));
    o.vx = Math.sin(a) * w; o.vz = Math.cos(a) * w; o.vy = (2.2 + 2.4 * Math.random()) * k ** 0.6 + 0.25 * w; o.yaw = front ? a : a + Math.PI; o.roll = 0; o.end = (front ? 1 : -1) * (Math.PI / 2 + turns * 2 * Math.PI); o.ko = 0.001; o.lain = 0; o.born = CLIMB; this.knocked++;
    if (stars) this.burst(o, k, 4);
  }
  private burst(o: Man, k: number, count: number): void {
    for (let n = 0; n < count; n++) { const a = (n + Math.random()) / count * 6.283, v = 1.3 + 1.1 * Math.random(); Object.assign(this.stars[this.nextStar]!, { x: o.x, y: o.y + 0.9 * k, z: o.z, vx: Math.cos(a) * v * k, vy: (2 + 1.6 * Math.random()) * k, vz: Math.sin(a) * v * k, r: (0.12 + 0.07 * Math.random()) * k, age: 0 }); this.nextStar = (this.nextStar + 1) % STARS; }
  }
  private squash(o: Man, k: number): void {
    o.flat = 0.001; o.ko = 0; o.popped = false; this.tilt(o.x, o.z, 0.6 * k, o.tilt); this.stepped++; this.dust(o.x, o.z, 0.7 * k, k, 9);
    for (let n = 0; n < 9; n++) { const a = (n + Math.random()) * 0.698, v = 1.1 + 1.9 * Math.random(); Object.assign(this.drops[this.nextDrop]!, { x: o.x + Math.cos(a) * 0.4 * k, y: o.y + 0.1 * k, z: o.z + Math.sin(a) * 0.4 * k, vx: Math.cos(a) * v * k, vy: (1.4 + 1.8 * Math.random()) * k, vz: Math.sin(a) * v * k, r: (0.016 + 0.024 * Math.random()) * k, age: 0 }); this.nextDrop = (this.nextDrop + 1) % DROPS; }
    for (let n = 0; n < 6; n++) { const a = (n + Math.random()) * 1.047, v = 1.3 + 1.1 * Math.random(); Object.assign(this.stars[this.nextStar]!, { x: o.x, y: o.y + 0.3 * k, z: o.z, vx: Math.cos(a) * v * k, vy: (2.6 + 1.6 * Math.random()) * k, vz: Math.sin(a) * v * k, r: (0.14 + 0.08 * Math.random()) * k, age: 0 }); this.nextStar = (this.nextStar + 1) % STARS; }
  }

  /** every frame, `on`: a developer session is open */
  update(on: boolean): void {
    const { c, world } = this, size = c.size, live = on && this.shown && (size > 1.5 || (this.always && size > 0.9)) && !c.scene && !c.hold, now = performance.now(), dt = Math.min(0.05, (now - this.last) / 1000); this.last = now;
    if (!live) { if (this.group.visible) { this.group.visible = false; this.spread = 0; for (const o of this.men) o.x = NaN; for (const b of [...this.stars, ...this.puffs, ...this.drops]) b.age = 9; } return; }
    this.group.visible = true; this.turn++;
    const k = Math.max(1.1, size * 0.28), far = 14 + 3 * size, feet = this.legs.feet, air = !c.grounded || c.fly;      // over a quarter of the giant's height, at least a person
    if (size === c.sizeTo && Math.abs(far / this.spread - 1) > 0.3) { this.spread = far; for (const o of this.men) o.x = NaN; }                 // a new size: spread out anew, or they would stand in one bunch
    // flying: the way since the last frame, as a line; whoever stands on it is knocked over
    const wx = c.pos.x - this.was.x, wz = c.pos.z - this.was.z, way = Math.hypot(wx, wz), rush = c.fly && way > 0.9 * size ** 0.75 * dt && way < far, reach = 0.2 * size + 0.35 * k; this.was.copy(c.pos); let bonks = 0;
    let hits = 0, pops = 0, rings = 0; const bx = Math.sin(c.yaw), bz = Math.cos(c.yaw), small = size < 5, many = small ? 110 : N, side0 = Math.cos(c.yaw); this.robe.count = this.body.count = this.arms.count = this.splay.count = this.dizzy.count = many;      // a smaller giant sees them close by: fewer do
    for (const x of this.extras) x.count = many / 5; const fade = this.splats.geometry.getAttribute('aFade') as THREE.InstancedBufferAttribute; this.splats.count = many;
    this.men.forEach((o, i) => {
      if (i >= many) { o.x = NaN; return; }
      this.splats.setMatrixAt(i, this.none);
      const gone = Math.hypot(o.x - c.pos.x, o.z - c.pos.z);
      if (Number.isNaN(o.x) || gone > far * (o.ko ? 2.2 : 1.15) || (!o.flat && !o.ko && (o.x - c.pos.x) * bx + (o.z - c.pos.z) * bz > far * 0.45)) this.put(o, far, k);
      if (Number.isNaN(o.x)) { for (const w of [this.robe, this.body, this.arms, this.splay, this.dizzy]) w.setMatrixAt(i, this.none); this.wear(i, this.none); return; }
      const h = k * o.tall, rise = 4 + (i % 5) * 0.3;
      {
        // the nearest sandal, in its own axes: an oval as long as the sole
        let near = Infinity, nx = 0, nz = 0, under = false;
        feet.forEach((f) => {
          const dx = o.x - f.x, dz = o.z - f.z, d = Math.hypot(dx, dz), side = dx * side0 - dz * bx, along = dx * bx + dz * bz, w = 0.066 * size + 0.27 * k, l = 0.15 * size + 0.3 * k;
          if (d < near) { near = d; nx = dx / (d || 1); nz = dz / (d || 1); } if (f.down && !air && (side / w) ** 2 + (along / l) ** 2 < 1) under = true;
        });
        if (under && o.born > CLIMB * 0.5 && (!o.flat || o.flat > rise + PEEL) && !(o.ko && !o.lain)) { hits++; this.squash(o, k); }
        else if (o.flat) { if (!(under && o.flat + dt > rise)) o.flat += dt; if (!o.popped && o.flat > rise + SHEET) { o.popped = true; pops++; } if (o.flat > rise + SHEET + POP + DIZZY) o.flat = 0; }
        else if (o.ko) {
          o.ko += dt;
          if (!o.lain) {
            o.vy -= 11 * k ** 0.6 * dt; o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt; o.roll += Math.sign(o.end) * Math.max(3, Math.abs(o.end) * 1.5) / k ** 0.2 * dt; if (Math.abs(o.roll) > Math.abs(o.end)) o.roll = o.end;
            if (world.colliders.hit(o.x, o.z, 0.3, o.y)) { o.vx *= -0.4; o.vz *= -0.4; o.x += o.vx * dt * 2; o.z += o.vz * dt * 2; }
            for (let n = (this.turn + i) % 2; n < many; n += 2) { const b = this.men[n]!; if (n !== i && !b.ko && !b.flat && b.born >= CLIMB && Math.abs(b.x - o.x) < 0.5 * k && Math.abs(b.z - o.z) < 0.5 * k && o.y < b.y + 1.5 * k && Math.hypot(o.vx, o.vz) > 2.2 * k ** 0.6) { this.knock(b, o.vx * 0.8, o.vz * 0.8, k, false); o.vx *= 0.7; o.vz *= 0.7; } }      // skittles
            const g = world.groundAt(o.x, o.z); if (o.y < g) { o.y = g; if (o.vy < -1.5 * k ** 0.6) this.dust(o.x, o.z, 0.4 * k, k * 0.7, 5); o.vy *= -0.36; o.vx *= 0.55; o.vz *= 0.55; if (Math.abs(o.vy) < 0.9 * k ** 0.6 && Math.abs(o.roll) > Math.abs(o.end) - 1.6) o.lain = 0.001; }
          } else { o.lain += dt; o.roll += (o.end - o.roll) * (1 - Math.exp(-12 * dt)); const f = Math.exp(-4 * dt); o.vx *= f; o.vz *= f; o.x += o.vx * dt; o.z += o.vz * dt; o.y = world.groundAt(o.x, o.z); if (o.lain > 1.5 + (i % 5) * 0.35 + RISE) o.ko = 0; }
        }
        else if (rush && o.born > CLIMB * 0.6 && c.pos.y < o.y + 1.75 * h && c.pos.y + 1.75 * size > o.y && ((): boolean => { const t = Math.min(1, Math.max(0, ((o.x - c.pos.x + wx) * wx + (o.z - c.pos.z + wz) * wz) / (way * way))); return Math.hypot(o.x - c.pos.x + wx * (1 - t), o.z - c.pos.z + wz * (1 - t)) < reach; })()) { this.knock(o, wx / dt, wz / dt, k, true); bonks++; }
        else {
          // on towards the nearest foot, up to a place in the rings round it; a lurch with every other step
          const wait = near < 0.17 * size + (0.75 + (i % 6) * 0.7) * k; o.to = Math.atan2(nx, nz) + (wait ? 0 : Math.sin(o.phase * 0.21 + i) * 0.45); o.born += dt;
          const d = Math.atan2(Math.sin(o.to - o.yaw), Math.cos(o.to - o.yaw)); o.yaw += d * (1 - Math.exp(-3 * dt));
          const v = wait || o.born < CLIMB ? 0 : (0.8 + (i % 5) * 0.16) * (0.55 + 0.9 * Math.max(0, Math.sin(o.phase))) * k ** 0.75 * dt; let x = o.x - Math.sin(o.yaw) * v, z = o.z - Math.cos(o.yaw) * v; o.phase += dt * (wait ? 2.2 : 4.6) / k ** 0.15;
          if ((this.turn + i) % 4 === 0) for (let n = 0; n < many; n++) { const b = this.men[n]!, ax = x - b.x, az = z - b.z, gap = 0.62 * k; if (n === i || b.flat || b.ko || !(Math.abs(ax) < gap && Math.abs(az) < gap)) continue; const l = Math.hypot(ax, az) || 1; if (l < gap) { x += ax / l * (gap - l) * 0.3; z += az / l * (gap - l) * 0.3; } }      // not inside one another
          if ((this.turn + i) % 4 === 0 && world.colliders.hit(x, z, 0.3, o.y)) o.to = o.yaw + 2.2; else { o.x = x; o.z = z; }
          if ((this.turn + i) % 4 === 0) o.y += (world.groundAt(o.x, o.z) - o.y) * 0.6;
        }
      }
      if (o.flat) {
        // lying: on the back, face up; then up on the feet, still flat; then round again, with too much swing at first
        const wide = 1.15 * k * (0.7 + 0.3 * ease(o.flat / 0.5)); this.r.setFromAxisAngle(UP, i * 2.4); this.a.compose(this.p.set(o.x, o.y + 0.02 * k, o.z), this.q.copy(o.tilt).multiply(this.r), this.s.set(wide, 1, wide)); this.splats.setMatrixAt(i, this.a); fade.setX(i, ease((rise + SHEET + POP + DIZZY - o.flat) / 1.2));
        const t = o.flat - rise, up = ease(t / PEEL), pop = Math.max(0, t - SHEET), round = pop > 0 ? 1 - Math.exp(-7 * pop) * Math.cos(15 * pop) : 0, lie = (1 - up) * Math.PI / 2, wave = t > 0 && pop === 0 ? Math.sin(t * 24) : 0, sway = pop > 0 ? ease(pop / 0.5) * ease((POP + DIZZY - pop) / 0.4) : 0, hit = Math.exp(-9 * o.flat) * Math.cos(o.flat * 34);
        this.q.setFromAxisAngle(UP, o.yaw).premultiply(o.tilt); this.p.set(0, 0, -0.85 * h * Math.sin(lie) * 1.3).applyQuaternion(this.q); this.p.x += o.x; this.p.y += o.y + (0.035 + 0.25 * Math.max(0, Math.sin(Math.min(1, pop / 0.35) * Math.PI))) * h; this.p.z += o.z;
        this.e.set(lie + 0.12 * sway * Math.sin(pop * 5), wave * 0.35, 0.2 * sway * Math.cos(pop * 5) + wave * 0.05); this.q.multiply(this.r.setFromEuler(this.e));
        this.m.compose(this.p, this.q, this.s.set(h * (WIDE + (1 - WIDE) * round + 0.35 * hit), h * (1.35 - 0.35 * round + 0.2 * hit + (pop > 0 ? 0.25 * Math.exp(-5 * pop) * Math.sin(15 * pop) : 0)), h * Math.max(THIN, THIN + (1 - THIN) * round)));
        this.robe.setMatrixAt(i, this.m); this.body.setMatrixAt(i, this.m); this.wear(i, this.m); this.dizzy.setMatrixAt(i, this.m);
        if (pop > 0) { this.a.makeRotationX(0.5 * sway * Math.sin(pop * 6)); this.a.setPosition(0, SHOULDER, 0); this.a.premultiply(this.m); this.arms.setMatrixAt(i, this.a); this.splay.setMatrixAt(i, this.none); } else { this.arms.setMatrixAt(i, this.none); this.splay.setMatrixAt(i, this.m); }
        if (pop > 0) for (let n = 0; n < 4 && rings < HALO; n++) { const a = pop * 6 + n * 1.571; this.p.set(Math.cos(a) * 0.34, 1.78 + 0.05 * Math.sin(a * 2), Math.sin(a) * 0.34).applyMatrix4(this.m); this.q.setFromAxisAngle(UP, a * 2); this.a.compose(this.p, this.q, this.s.setScalar(0.12 * h * ease(pop / 0.3))); this.halo.setMatrixAt(rings++, this.a); }
        return;
      }
      this.splay.setMatrixAt(i, this.none); this.dizzy.setMatrixAt(i, this.none);
      if (o.ko) {
        // turning about the middle of the body, which comes down to the ground as they lie
        const rest = 1.5 + (i % 5) * 0.35, up = ease((o.lain - rest) / RISE), roll = up > 0 ? Math.sign(o.end) * (1 - up) * Math.PI / 2 : o.roll, mid = (0.15 + 0.7 * Math.abs(Math.cos(roll))) * h;
        this.q.setFromAxisAngle(UP, o.yaw); this.e.set(roll, 0, up > 0 ? 0.3 * Math.sin(up * Math.PI) : 0); this.q.multiply(this.r.setFromEuler(this.e)); this.p.set(0, -0.85 * h, 0).applyQuaternion(this.q); this.p.x += o.x; this.p.y += o.y + mid; this.p.z += o.z; this.m.compose(this.p, this.q, this.s.setScalar(h));
        this.robe.setMatrixAt(i, this.m); this.body.setMatrixAt(i, this.m); this.wear(i, this.m); if (up < 0.5) this.dizzy.setMatrixAt(i, this.m);
        this.a.makeRotationX(o.lain ? 2.5 - 0.9 * up + 0.12 * Math.sin(o.ko * 9) * (1 - up) : 1.8 + 1.3 * Math.sin(o.ko * 17 + i)); this.a.setPosition(0, SHOULDER, 0); this.a.premultiply(this.m); this.arms.setMatrixAt(i, this.a);
        if (o.lain) for (let n = 0; n < 3 && rings < HALO; n++) { const a = o.ko * 6 + n * 2.094; this.p.set(0, 1.55, 0).applyMatrix4(this.m); this.p.x += Math.cos(a) * 0.32 * h; this.p.y += 0.32 * h; this.p.z += Math.sin(a) * 0.32 * h; this.q.setFromAxisAngle(UP, a * 2); this.a.compose(this.p, this.q, this.s.setScalar(0.1 * h * ease(o.lain / 0.3) * (1 - up))); this.halo.setMatrixAt(rings++, this.a); }
        return;
      }
      {
        const hop = Math.abs(Math.sin(o.phase)) * 0.03 - 1.95 * (1 - ease(o.born / CLIMB)), lean = Math.sin(i * 5.3) * 0.13; this.e.set(-0.1 - 0.07 * Math.sin(o.phase * 2), o.yaw, lean + Math.sin(o.phase) * 0.15); this.q.setFromEuler(this.e); this.p.set(o.x, o.y + 0.02 * k + hop * h, o.z); this.m.compose(this.p, this.q, this.s.setScalar(h));
      }
      this.robe.setMatrixAt(i, this.m); this.body.setMatrixAt(i, this.m); this.wear(i, this.m);
      const up = o.born < CLIMB ? 2.7 + 0.25 * Math.sin(o.born * 9 + i) : 1.62 + Math.sin(o.phase + i) * 0.16;      // out of the ground hands first, then held out in front
      this.a.makeRotationX(up); this.a.setPosition(0, SHOULDER, 0); this.a.premultiply(this.m); this.arms.setMatrixAt(i, this.a);
    });
    this.robe.instanceMatrix.needsUpdate = this.body.instanceMatrix.needsUpdate = this.arms.instanceMatrix.needsUpdate = this.splay.instanceMatrix.needsUpdate = this.dizzy.instanceMatrix.needsUpdate = this.halo.instanceMatrix.needsUpdate = true; this.halo.count = rings; this.splats.instanceMatrix.needsUpdate = fade.needsUpdate = true; for (const x of this.extras) x.instanceMatrix.needsUpdate = true;
    if (bonks && now - this.lastSound > 70) { this.lastSound = now; this.sound('knock'); }
    if ((hits || pops) && now - this.lastSound > 90) { this.lastSound = now; this.sound(hits ? 'squash' : 'pop'); }
    if (now > this.nextGroan) { this.nextGroan = now + 2600 + 3200 * Math.random(); this.sound('groan'); }
    feet.forEach((f) => { if (f.fell) { f.fell = false; this.dust(f.x, f.z, 0.12 * size, 0.09 * size, 7); } });      // every heavy step raises a little dust
    this.stars.forEach((b, i) => { if (b.age > 1.6) { this.starMesh.setMatrixAt(i, this.none); return; } b.age += dt; b.vy -= 7 * k * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; const g = world.groundAt(b.x, b.z) + b.r; if (b.y < g) { b.y = g; b.vy = Math.abs(b.vy) * 0.55; } this.q.setFromAxisAngle(UP, b.age * 7 + i); this.starMesh.setMatrixAt(i, this.m.compose(this.p.set(b.x, b.y, b.z), this.q, this.s.setScalar(b.r * ease((1.6 - b.age) / 0.4)))); });
    this.puffs.forEach((b, i) => { if (b.age > 0.7) { this.puffMesh.setMatrixAt(i, this.none); return; } b.age += dt; const slow = Math.exp(-5 * dt); b.vx *= slow; b.vz *= slow; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; this.puffMesh.setMatrixAt(i, this.m.compose(this.p.set(b.x, b.y, b.z), this.q.identity(), this.s.setScalar(b.r * (1 + 2 * b.age) * ease((0.7 - b.age) / 0.45)))); });
    // a drop stays where it lands until it has dried
    this.drops.forEach((b, i) => { if (b.age > 5) { this.dropMesh.setMatrixAt(i, this.none); return; } b.age += dt; let low = 1; const g = world.groundAt(b.x, b.z); if (b.vy === 0) low = 0.18; else { b.vy -= 7 * k * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; if (b.y < g && b.vy < 0) { b.y = g; b.vy = 0; } } const r = b.r * ease((5 - b.age) / 1) * (low < 1 ? 1.5 : 1); this.dropMesh.setMatrixAt(i, this.m.compose(this.p.set(b.x, b.y, b.z), this.q.identity(), this.s.set(r, r * low, r))); });
    this.dropMesh.instanceMatrix.needsUpdate = this.starMesh.instanceMatrix.needsUpdate = this.puffMesh.instanceMatrix.needsUpdate = true;
  }
}
