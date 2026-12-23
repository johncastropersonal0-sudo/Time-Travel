import * as THREE from 'three';
import type { World } from '../world/World';
import * as Art from './HomeArt';
import { homeMat, Mesher } from './HomeMat';

/**
 * The three floors of the tree house, inside its shell (TreeHouse.ts): floor 1 kitchen and living room, floor 2 the mother's room, floor 3 the user's room
 * on the balcony level. This file builds what the shell does not have: the floors of floor 2 and 3 (with stairwells), the two flights between the floors,
 * the colliders of the walls, and the furniture of floors 1 and 2. All of it is merged by material (a handful of draw calls) and lit by the cheap light of
 * HomeMat.ts; on the medium and high tiers each floor also gets one warm point light so the model's own plaster and timber glow. Coordinates are offsets from
 * the middle of the tree house, heights from the top of the platform (`y1`).
 */
export const LEVEL2 = 2.95, LEVEL3 = 5.88, RISE = 0.366, TREAD = 0.3;
const IX = 3.7, IZ = 3.1;                                                                // half the inside of the shell (7.4 x 6.2 m)

/** the stairwell of each flight: [x0, x1, z0, z1] */
export const WELL_A: [number, number, number, number] = [2.4, 3.6, -1.74, 0.5];          // floor 1 -> 2, on the east wall, climbing north
export const WELL_B: [number, number, number, number] = [-3.6, -2.4, -1.8, 0.3];         // floor 2 -> 3, on the west wall, climbing south

export class HomeFloors {
  readonly group = new THREE.Group(); readonly lights: THREE.PointLight[] = []; private glows: THREE.Material[] = []; private lamp = [1, 1, 1]; private lampCur = [1, 1, 1];
  private owned: { dispose(): void }[] = [];
  constructor(private world: World, private cx: number, private cz: number, private y1: number, tier: 'low' | 'medium' | 'high') {
    const tx = <T extends THREE.Texture>(t: T): T => { this.owned.push(t); return t; }, mat = <T extends THREE.Material>(m: T): T => { this.owned.push(m); return m; };
    const vc = { vertexColors: true }, woodT = tx(Art.wood(30, 44, 13)), woodD = tx(Art.wood(22, 27, 31)), floorT = tx(Art.wood(36, 50, 7));
    const M = {
      floor: mat(homeMat(floorT, { ...vc, tint: 0xf0e0c6 })), wood: mat(homeMat(woodT, vc)), woodD: mat(homeMat(woodD, vc)), plaster: mat(homeMat(tx(Art.plaster()), vc)),
      rug: mat(homeMat(tx(Art.linen()), { ...vc, tint: 0x9a4a3a, wrap: 0.8, side: THREE.DoubleSide })), cloth: mat(homeMat(null, { ...vc, tint: 0xb8392b, wrap: 0.7 })), cloth2: mat(homeMat(null, { ...vc, tint: 0x3f6a7a, wrap: 0.7 })),
      cloth3: mat(homeMat(null, { ...vc, tint: 0xd9b45a, wrap: 0.7 })), green: mat(homeMat(null, { ...vc, tint: 0x4f7a45, wrap: 0.6 })), dark: mat(homeMat(null, { ...vc, tint: 0x2a2420 })),
      white: mat(homeMat(null, { ...vc, tint: 0xece8de })), paper: mat(homeMat(tx(Art.lampGlow()), { ...vc, emit: 1.1 })), paper2: mat(homeMat(tx(Art.lampGlow()), { ...vc, emit: 1.1 })), glow: mat(homeMat(null, { ...vc, tint: 0xffd890, emit: 1.3 })),
      shoji: mat(homeMat(tx(Art.shoji()), { ...vc, emit: 0.35 })), tatami: mat(homeMat(tx(Art.tatami()), vc)), fusuma: mat(homeMat(tx(Art.fusuma()), vc)), futon: mat(homeMat(tx(Art.futon()), { ...vc, wrap: 0.7 })), cotton: mat(homeMat(tx(Art.cotton()), { ...vc, wrap: 0.7 })),
      pink: mat(homeMat(null, { ...vc, tint: 0xd88aa0, wrap: 0.7 })), mirror: mat(homeMat(null, { ...vc, tint: 0xb9c7cc, emit: 0.25 })),
      books1: mat(homeMat(null, { ...vc, tint: 0x6a2f2a })), books2: mat(homeMat(null, { ...vc, tint: 0x2f4a5c })), books3: mat(homeMat(null, { ...vc, tint: 0x8a7a3a })),
    };
    const R = new Mesher(), x0 = cx, z0 = cz, Y = y1;
    // box with its foot at height `y` (above the platform) and its middle at (x, z) from the middle of the house
    const bx = (key: keyof typeof M, x: number, y: number, z: number, w: number, h: number, d: number, tex: number | [number, number] = 0.6, k = 1): void => { R.box(key, x0 + x, Y + y + h / 2, z0 + z, w, h, d, tex, k); };
    const col = (x: number, z: number, hx: number, hz: number, top: number, base = -0.1): void => { world.colliders.addObb(x0 + x, z0 + z, hx, hz, 0, 15, Y + top, base === -Infinity ? base : Y + base); };
    const cyl = (key: keyof typeof M, x: number, y: number, z: number, r: number, h: number): void => { R.geo(key, new THREE.CylinderGeometry(r, r, h, 14), [x0 + x, Y + y + h / 2, z0 + z]); };
    const ball = (key: keyof typeof M, x: number, y: number, z: number, r: number, sy = 1): void => { R.geo(key, new THREE.SphereGeometry(r, 14, 10), [x0 + x, Y + y, z0 + z], [1, sy, 1]); };

    // ---- floor 1: planks over the platform, then the living room ----
    {   // the planks, with a stairwell where the spiral stair of the model comes up through the platform (x -1.6 .. 1.6 along the north wall): the stair is walked through it, so no floor over it
      const px = 8 / (2 * IX), pz = 7 / (2 * IZ), HX0 = -0.6, HX1 = 2.5, HZ = -2.05;
      R.quad('floor', [x0 - IX, Y + 0.02, z0 + IZ], [2 * IX, 0, 0], [0, 0, HZ - IZ], px * 2 * IX, pz * (IZ - HZ), 1.4);
      for (const [a, b] of [[-IX, HX0], [HX1, IX]]) R.quad('floor', [x0 + a, Y + 0.02, z0 + HZ], [b - a, 0, 0], [0, 0, -IZ - HZ], px * (b - a), pz * (HZ + IZ), 1.4);
      bx('woodD', 0.95, -0.05, HZ - 0.02, 3.1, 0.1, 0.06, 0.4);                                                      // a timber edge round the stairwell
      // a rail round it: the south and east sides; the west side is the top step and stays open
      const RH = 0.92, RX1 = HX1 - 0.09, RZ = HZ + 0.03, RZ1 = -IZ + 0.08;
      for (let i = 0; i <= 4; i++) bx('woodD', HX0 + 0.03 + (i / 4) * (RX1 - HX0 - 0.03), 0, RZ, 0.06, RH, 0.06, 0.4);
      bx('woodD', RX1, 0, RZ1, 0.06, RH, 0.06, 0.4);
      for (const [h, t] of [[RH, 0.06], [0.6, 0.035], [0.3, 0.035]] as const) { bx('woodD', (HX0 + RX1) / 2, h, RZ, RX1 - HX0 + 0.08, t, t + 0.01, 0.4); bx('woodD', RX1, h, (RZ + RZ1) / 2, t + 0.01, t, RZ - RZ1, 0.4); }
      // it stops a body at floor level or on the upper treads (`base` counts from the head, feet + 1.7 m), not one still climbing underneath
      col(0.5, RZ, 1.1, 0.04, RH, 1.2); col((1.6 + RX1) / 2, RZ, (RX1 - 1.6) / 2, 0.04, RH, 1.5); col(RX1, (RZ + RZ1) / 2, 0.04, (RZ - RZ1) / 2, RH, 1.5);
    }
    // the walls of the model end below the underside of the floor above: a plaster frieze closes the gap all round (the doorway in the south wall stays open below 2.4 m)
    const fr = (o: [number, number, number], u: [number, number, number]): void => { R.quad('plaster', [x0 + o[0], Y + o[1], z0 + o[2]], u, [0, LEVEL2 - o[1], 0], 6, 1, 1.2); };
    fr([-IX + 0.02, 2.0, -IZ + 0.02], [2 * IX - 0.04, 0, 0]); fr([IX - 0.02, 2.0, IZ - 0.02], [-(2 * IX - 0.04), 0, 0]); fr([-IX + 0.02, 2.0, IZ - 0.02], [0, 0, -(2 * IZ - 0.04)]); fr([IX - 0.02, 2.0, -IZ + 0.02], [0, 0, 2 * IZ - 0.04]);
    R.quad('rug', [x0 - 1.8, Y + 0.035, z0 + 2.0], [3.2, 0, 0], [0, 0, -2.2], 4, 3, 1.1);                              // the rug
    bx('woodD', -0.2, 0, 0.9, 1.1, 0.34, 0.7, 0.6); bx('wood', -0.2, 0.34, 0.9, 1.16, 0.04, 0.76, 0.6);                    // the low table
    for (const [px, pz, k] of [[-1.15, 0.9, 'cloth'], [0.75, 0.9, 'cloth2'], [-0.2, 1.75, 'cloth3'], [-0.2, 0.05, 'cloth']] as const) bx(k, px, 0.035, pz, 0.58, 0.1, 0.58, 0.5);   // cushions
    cyl('white', -0.35, 0.38, 0.85, 0.07, 0.1); cyl('dark', 0.0, 0.38, 0.95, 0.05, 0.07);                                       // a teapot and a cup on the table
    for (let i = 0; i < 5; i++) bx('wood', -2.4, 0.05 + i * 0.4, 2.93, 2.0, 0.04, 0.3, 0.5);                                        // bookshelf on the south wall, west of the door
    bx('woodD', -3.4, 0, 2.93, 0.05, 1.95, 0.3, 0.5); bx('woodD', -1.4, 0, 2.93, 0.05, 1.95, 0.3, 0.5); bx('woodD', -2.4, 1.95, 2.93, 2.1, 0.05, 0.32, 0.5);
    ['books1', 'books2', 'books3', 'books1', 'books2'].forEach((k, i) => { for (let j = 0; j < 7; j++) bx(k as keyof typeof M, -3.25 + j * 0.27 + (i % 2) * 0.05, 0.09 + (i % 4) * 0.4, 2.93, 0.14, 0.26 + (j % 3) * 0.03, 0.2, 0.3); });
    bx('woodD', 1.85, 0, 2.9, 1.0, 0.95, 0.42, 0.6); bx('wood', 1.85, 0.95, 2.9, 1.06, 0.05, 0.46, 0.6); cyl('cloth2', 1.7, 1.0, 2.9, 0.09, 0.25); ball('green', 1.7, 1.35, 2.9, 0.16);   // a cabinet with a vase
    cyl('woodD', -2.3, 0, 1.9, 0.03, 1.1); bx('paper', -2.3, 1.1, 1.9, 0.32, 0.4, 0.32, 0.4);                                    // a paper floor lamp
    ball('paper', 0.0, 2.3, 0.9, 0.3, 1.1); bx('woodD', 0.0, 2.55, 0.9, 0.02, 0.4, 0.02, 0.3);                                  // the hanging lamp
    col(-0.2, 0.9, 0.58, 0.38, 0.4); col(-2.4, 2.93, 1.05, 0.17, 2.0); col(1.85, 2.9, 0.5, 0.22, 1.0);

    // ---- floor 2: the mother's floor. A hall with the two stairs (north) and her room behind a paper partition (south) ----
    const F2 = LEVEL2;
    // the model's walls of floor 2 end at about 1.95 m, the floor above begins at 2.79 m: the frieze closes that band on the inside (it used to start at 2.2 m and left a slit of daylight) and again on the outside, so it is not see-through from the balcony roofs
    const FB = 1.85;
    const fr2 = (o: [number, number, number], u: [number, number, number]): void => { R.quad('plaster', [x0 + o[0], Y + o[1], z0 + o[2]], u, [0, LEVEL3 - 0.16 - o[1], 0], 6, 1, 1.2); };
    fr2([-IX + 0.02, F2 + FB, -IZ + 0.02], [2 * IX - 0.04, 0, 0]); fr2([IX - 0.02, F2 + FB, IZ - 0.02], [-(2 * IX - 0.04), 0, 0]); fr2([-IX + 0.02, F2 + FB, IZ - 0.02], [0, 0, -(2 * IZ - 0.04)]); fr2([IX - 0.02, F2 + FB, -IZ + 0.02], [0, 0, 2 * IZ - 0.04]);
    // the same band facing outward, in the plane of the outer wall face (a one-sided inner frieze is invisible from outside and showed the rooms through the gap)
    { const OX = 3.98, OZ = 3.28, h = LEVEL3 - 0.16 - (F2 + FB), yb = F2 + FB;
      for (const [o, u] of [[[-OX, -OZ - 0.02], [0, 2 * OZ + 0.04]], [[OX, OZ + 0.02], [0, -(2 * OZ + 0.04)]]] as const) R.quad('plaster', [x0 + o[0], Y + yb, z0 + o[1]], [0, 0, u[1]], [0, h, 0], 6, 1, 1.2);
      R.quad('plaster', [x0 + OX, Y + yb, z0 - OZ], [-2 * OX, 0, 0], [0, h, 0], 6, 1, 1.2); R.quad('plaster', [x0 - OX, Y + yb, z0 + OZ], [2 * OX, 0, 0], [0, h, 0], 6, 1, 1.2); }
    // the south wall of floor 2 is plain inside: a full plaster wall with a paper-screen window, so nothing of the porch roof outside shows through
    R.quad('plaster', [x0 + IX - 0.02, Y + F2, z0 + IZ - 0.03], [-(2 * IX - 0.04), 0, 0], [0, LEVEL3 - 0.16 - F2, 0], 10, 4, 1.2);
    R.quad('shoji', [x0 + 1.3, Y + F2 + 0.8, z0 + IZ - 0.05], [-2.6, 0, 0], [0, 1.3, 0], 4, 2, 1.0); for (const [qx, qy, qw, qh] of [[0, F2 + 0.78, 2.7, 0.06], [0, F2 + 2.1, 2.7, 0.06], [-1.33, F2 + 0.8, 0.06, 1.3], [1.33, F2 + 0.8, 0.06, 1.3], [0, F2 + 1.45, 0.04, 1.3]]) bx('woodD', qx, qy, 3.05, qw, qh, 0.08, 0.4);
    // timber wainscot round the walls of floor 2 (also hides where the model's eave roofs touch the walls)
    for (const [wx, wz, w, d] of [[-(IX - 0.03), 0, 0.06, 2 * IZ], [IX - 0.03, 0, 0.06, 2 * IZ], [0, -(IZ - 0.03), 2 * IX, 0.06], [0, IZ - 0.1, 2 * IX, 0.06]]) { bx('woodD', wx, F2, wz, w, 0.8, d, 0.6); bx('wood', wx, F2 + 0.8, wz, w + 0.04, 0.04, d + 0.04, 0.6); }
    // the partition (z = 0.7): paper panels either side of a doorway at x -0.55 .. 0.55, with a lintel and posts
    const PZ = 0.7, panel = (x0p: number, x1p: number): void => { for (const [zz, dir] of [[PZ - 0.04, -1], [PZ + 0.04, 1]] as const) R.quad('fusuma', [x0 + (dir > 0 ? x0p : x1p), Y + F2, z0 + zz], [(dir > 0 ? 1 : -1) * (x1p - x0p), 0, 0], [0, LEVEL3 - 0.16 - F2, 0], Math.max(2, Math.round((x1p - x0p) * 2)), 4, 1.1); bx('woodD', (x0p + x1p) / 2, F2, PZ, x1p - x0p, LEVEL3 - 0.16 - F2, 0.06, 0.5); };
    panel(-IX + 0.02, -0.55); panel(0.55, IX - 0.02);
    bx('woodD', 0, F2 + 2.0, PZ, 1.1, 0.12, 0.12, 0.5); bx('woodD', -0.58, F2, PZ, 0.08, 2.1, 0.12, 0.5); bx('woodD', 0.58, F2, PZ, 0.08, 2.1, 0.12, 0.5);
    for (const [px, w] of [[-0.55 - (IX - 0.55) / 2, IX - 0.55], [0.55 + (IX - 0.55) / 2, IX - 0.55]] as const) col(px, PZ, w / 2, 0.05, LEVEL3 - 0.05, F2 - 0.1);
    // her room: tatami, a futon bed along the west wall with a lamp, a chest of drawers and flowers on the east wall, a mirror and stool, a round tea table, her sewing and photographs
    const rb = F2 + 0.02;
    R.quad('tatami', [x0 - 3.6, Y + rb, z0 + 3.05], [7.2, 0, 0], [0, 0, -2.3], 12, 4, [3.6, 3.6]);
    bx('woodD', -3.0, rb, 2.0, 1.08, 0.16, 2.0, 0.6); bx('futon', -3.0, rb + 0.16, 2.0, 0.98, 0.12, 1.9, 1.0); bx('cloth2', -3.0, rb + 0.27, 1.65, 0.96, 0.06, 1.1, 0.8); bx('cotton', -3.0, rb + 0.27, 2.75, 0.5, 0.12, 0.3, 0.5);
    cyl('woodD', -2.2, rb, 2.85, 0.025, 0.7); bx('paper2', -2.2, rb + 0.7, 2.85, 0.3, 0.34, 0.3, 0.4); bx('wood', -2.2, rb, 2.4, 0.4, 0.4, 0.4, 0.5);            // the bedside lamp and a little stand
    bx('woodD', 3.42, rb, 1.9, 0.5, 1.15, 1.5, 0.6); for (let i = 0; i < 4; i++) { bx('wood', 3.16, rb + 0.1 + i * 0.27, 1.9, 0.02, 0.22, 1.4, 0.5); bx('dark', 3.14, rb + 0.2 + i * 0.27, 1.9, 0.02, 0.03, 0.2, 0.3); }
    bx('cloth2', 3.42, rb + 1.15, 1.5, 0.4, 0.07, 0.5, 0.5); bx('cloth', 3.42, rb + 1.22, 1.5, 0.34, 0.07, 0.44, 0.5); cyl('cloth2', 3.4, rb + 1.15, 2.4, 0.07, 0.2); ball('green', 3.4, rb + 1.5, 2.4, 0.15); ball('pink', 3.35, rb + 1.52, 2.35, 0.07); ball('pink', 3.45, rb + 1.5, 2.45, 0.07);
    bx('cloth3', 3.62, rb + 1.5, 1.2, 0.03, 0.5, 0.7, 0.5);                                                                                      // a hanging picture
    bx('wood', 0.9, rb, 2.95, 0.8, 0.12, 0.3, 0.5); bx('woodD', 0.9, rb + 0.12, 2.98, 0.76, 0.9, 0.06, 0.5); bx('mirror', 0.9, rb + 0.22, 2.94, 0.62, 0.7, 0.02, 0.5); cyl('cloth', 0.9, rb, 2.4, 0.18, 0.3);            // mirror stand and stool
    cyl('wood', 0.0, rb, 1.95, 0.5, 0.3); cyl('woodD', 0.0, rb + 0.3, 1.95, 0.52, 0.03); cyl('white', -0.15, rb + 0.33, 1.9, 0.07, 0.1); cyl('dark', 0.15, rb + 0.33, 2.0, 0.045, 0.06); cyl('dark', 0.05, rb + 0.33, 1.75, 0.045, 0.06);     // the tea table
    bx('cloth3', -0.85, rb, 1.95, 0.55, 0.08, 0.55, 0.5); bx('cloth', 0.85, rb, 1.5, 0.55, 0.08, 0.55, 0.5);
    cyl('wood', -1.5, rb, 2.7, 0.22, 0.2); ball('cloth3', -1.55, rb + 0.25, 2.7, 0.09); ball('cloth2', -1.42, rb + 0.24, 2.76, 0.08); ball('cloth', -1.5, rb + 0.22, 2.62, 0.08);   // the sewing basket with yarn
    bx('wood', -1.0, rb + 0.55, 2.98, 1.2, 0.04, 0.2, 0.5); for (const px of [-1.4, -1.1, -0.8]) { bx('woodD', px, rb + 0.59, 2.98, 0.16, 0.2, 0.03, 0.3); bx('white', px, rb + 0.63, 2.965, 0.12, 0.14, 0.01, 0.3); }   // photographs on a shelf
    bx('cloth', 0.3, rb, 1.1, 0.12, 0.05, 0.28, 0.3); bx('cloth', 0.45, rb, 1.1, 0.12, 0.05, 0.28, 0.3);                                         // slippers by the doorway
    ball('paper2', 0.0, rb + 2.2, 1.9, 0.27, 1.1); bx('woodD', 0.0, rb + 2.4, 1.9, 0.02, 0.4, 0.02, 0.3);
    col(-3.0, 2.0, 0.55, 1.0, F2 + 0.4, F2 - 0.1); col(3.42, 1.9, 0.27, 0.77, F2 + 1.2, F2 - 0.1); col(0.0, 1.95, 0.52, 0.52, F2 + 0.35, F2 - 0.1); col(0.9, 2.95, 0.4, 0.15, F2 + 1.0, F2 - 0.1);
    // the hall: a runner, a bench with cushions, a bookcase against the partition, a plant, a lantern and a hanging lamp
    R.quad('rug', [x0 - 0.9, Y + rb + 0.01, z0 + 0.3], [1.8, 0, 0], [0, 0, -3.1], 4, 8, 1.1);
    bx('woodD', 0.0, rb, -2.85, 2.4, 0.42, 0.42, 0.6); bx('wood', 0.0, rb + 0.42, -2.85, 2.46, 0.04, 0.46, 0.6); bx('cloth', -0.7, rb + 0.46, -2.85, 0.5, 0.1, 0.4, 0.5); bx('cloth3', 0.1, rb + 0.46, -2.85, 0.5, 0.1, 0.4, 0.5); bx('cloth2', 0.8, rb + 0.46, -2.85, 0.5, 0.1, 0.4, 0.5);
    bx('cloth3', 0.0, rb + 1.2, -3.06, 1.4, 0.8, 0.03, 0.5); bx('woodD', 0.0, rb + 2.0, -3.06, 1.5, 0.04, 0.05, 0.4);                              // a hanging above the bench
    for (let i = 0; i < 5; i++) bx('wood', -1.5, rb + 0.05 + i * 0.4, 0.5, 1.8, 0.04, 0.26, 0.5); bx('woodD', -2.4, rb, 0.5, 0.05, 1.95, 0.26, 0.5); bx('woodD', -0.6, rb, 0.5, 0.05, 1.95, 0.26, 0.5);
    ['books2', 'books3', 'books1', 'books2', 'books3'].forEach((k, i) => { for (let j = 0; j < 6; j++) bx(k as keyof typeof M, -2.3 + j * 0.27 + (i % 2) * 0.04, rb + 0.09 + (i % 4) * 0.4, 0.5, 0.14, 0.26 + (j % 3) * 0.03, 0.18, 0.3); });
    cyl('dark', 1.9, rb, -2.7, 0.2, 0.34); ball('green', 1.9, rb + 0.7, -2.7, 0.38, 1.2); cyl('woodD', -1.9, rb, -1.0, 0.03, 1.0); bx('paper2', -1.9, rb + 1.0, -1.0, 0.3, 0.38, 0.3, 0.4);
    ball('paper2', 0.0, rb + 2.3, -1.2, 0.3, 1.1); bx('woodD', 0.0, rb + 2.55, -1.2, 0.02, 0.4, 0.02, 0.3);
    col(0.0, -2.85, 1.25, 0.23, F2 + 0.5, F2 - 0.1); col(-1.5, 0.5, 0.95, 0.15, F2 + 2.0, F2 - 0.1);

    // ---- the floors above (with their stairwells) and the two flights ----
    this.slab(R, LEVEL2, [-IX - 0.05, IX + 0.05], [-IZ - 0.05, IZ + 0.05], WELL_A);
    // the deck of floor 3 / the balcony: replaces the model's own (cut away in TreeHouse.ts) so that it can have a stairwell
    this.slab(R, LEVEL3, [-5.4, 5.4], [-2.7, 2.7], WELL_B, [[-3.98, 3.98, -3.3, 3.3]]);   // the room's footprint out to the plane of the outer wall face (it stopped 13 cm short and left a slit along the front edge of the deck)
    this.flight(R, WELL_A, 3.0, 'z-', 0.5, LEVEL2);
    this.flight(R, WELL_B, -3.0, 'z+', -1.8, LEVEL3 - LEVEL2, LEVEL2);
    // the walls of the shell stop the player; the door is a gap in the south wall (the curtained doorway of the model)
    const wall = (x: number, z: number, hx: number, hz: number, base = -0.3): void => col(x, z, hx, hz, Infinity, base);
    wall(0, -3.3, 3.95, 0.16); wall(-3.9, 0, 0.16, 3.4); wall(3.9, 0, 0.16, 3.4); wall(-2.45, 3.3, 1.6, 0.16); wall(2.45, 3.3, 1.6, 0.16);
    wall(0, 3.3, 3.95, 0.16, LEVEL2 - 0.1);                                                                        // floor 2 and up: the south wall has no door
    wall(-0.925, -1.97, 3.025, 0.07, LEVEL3 - 0.1); wall(3.625, -1.97, 0.325, 0.07, LEVEL3 - 0.1); wall(-3.725, 1.97, 0.225, 0.07, LEVEL3 - 0.1); wall(0, 1.97, 2.1, 0.07, LEVEL3 - 0.1); wall(3.625, 1.97, 0.325, 0.07, LEVEL3 - 0.1);   // doors: north x 2.1..3.3, south x -3.5..-2.1 and 2.1..3.3
    for (const [x, z, hx, hz] of [[0, -2.75, 5.45, 0.06], [0, 2.75, 5.45, 0.06], [-5.45, 0, 0.06, 2.8], [5.45, 0, 0.06, 2.8]]) wall(x, z, hx, hz, LEVEL3 - 0.1);   // the balcony rail

    // ---- floor 3: the user's room is the Bedroom; here the rug, the balcony door, the reading nook beside it and the balcony itself ----
    const T3 = LEVEL3;
    R.quad('rug', [x0 - 0.2, Y + T3 + 0.014, z0 + 1.4], [1.8, 0, 0], [0, 0, -1.7], 3, 3, 1.1);                           // under the low table
    for (const [pz, xs] of [[-2.0, [2.1, 3.3]], [2.0, [-3.5, -2.1, 2.1, 3.3]]] as const) { for (const px of xs) bx('woodD', px, T3, pz, 0.09, 2.1, 0.14, 0.4); for (let i = 0; i < xs.length; i += 2) bx('woodD', (xs[i] + xs[i + 1]) / 2, T3 + 2.1, pz, xs[i + 1] - xs[i] + 0.1, 0.1, 0.14, 0.4); }   // the doors: posts and lintels
    bx('woodD', 3.45, T3, -0.95, 0.4, 1.7, 1.3, 0.5); for (const [yy, kk] of [[0.3, 'books1'], [0.75, 'books2'], [1.2, 'books3']] as const) bx(kk, 3.42, T3 + yy, -0.95, 0.3, 0.26, 1.1, 0.4);   // the bookshelf in the nook
    col(3.45, -0.95, 0.2, 0.65, T3 + 1.7, T3 - 0.1);
    for (const [px, pz, k] of [[2.7, -0.7, 'cloth2'], [2.9, -1.3, 'cloth3'], [2.4, -1.0, 'cloth']] as const) bx(k, px, T3, pz, 0.55, 0.1, 0.55, 0.5);   // cushions to read on
    bx('woodD', 4.3, T3, -2.4, 1.2, 0.42, 0.4, 0.5); bx('cloth', 4.3, T3 + 0.42, -2.4, 1.1, 0.08, 0.34, 0.5); col(4.3, -2.4, 0.6, 0.2, T3 + 0.5, T3 - 0.1);   // a bench on the balcony
    cyl('dark', -4.6, T3, -2.35, 0.2, 0.34); ball('green', -4.6, T3 + 0.62, -2.35, 0.3, 1.1); cyl('dark', 4.9, T3, 2.3, 0.2, 0.34); ball('green', 4.9, T3 + 0.62, 2.3, 0.3, 1.1);   // pots with plants
    for (const px of [-4.6, -3.4, 3.4, 4.6]) { bx('woodD', px, T3, -2.72, 0.04, 1.62, 0.04, 0.3); bx('glow', px, T3 + 1.3, -2.72, 0.14, 0.2, 0.14, 0.3); }   // small paper lanterns along the balcony rail
    this.glows = [M.paper, M.paper2]; this.group.add(R.build(M)); this.group.traverse((o) => { o.castShadow = false; o.receiveShadow = false; o.layers.disable(1); });
    // one warm light per floor (not on the low tier: its rooms keep the baked light only)
    if (tier !== 'low') for (const [y, i] of [[1.5, 3.2], [LEVEL2 + 1.6, 2.4], [LEVEL3 + 1.5, 2.6]] as const) {
      const l = new THREE.PointLight(0xffb36a, i * 4, 8, 1.5); l.position.set(x0, Y + y, z0); this.group.add(l); this.lights.push(l);
    }
  }

  /** a floor at `level` over the rectangle `xs` x `zs` with a hole where the stairs come up; `extra`: more rectangles [x0, x1, z0, z1]. Drawn as planks 0.16 m thick, walkable */
  private slab(R: Mesher, level: number, xs: [number, number], zs: [number, number], well: [number, number, number, number], extra: [number, number, number, number][] = []): void {
    const rects: [number, number, number, number][] = [[xs[0], xs[1], zs[0], zs[1]], ...extra];
    const X = [...new Set([...rects.flatMap((r) => [r[0], r[1]]), well[0], well[1]])].sort((a, b) => a - b), Z = [...new Set([...rects.flatMap((r) => [r[2], r[3]]), well[2], well[3]])].sort((a, b) => a - b);
    const { cx, cz, y1 } = this;
    for (let i = 0; i + 1 < X.length; i++) for (let j = 0; j + 1 < Z.length; j++) {
      const mx = (X[i] + X[i + 1]) / 2, mz = (Z[j] + Z[j + 1]) / 2;
      if (!rects.some((r) => mx > r[0] && mx < r[1] && mz > r[2] && mz < r[3]) || (mx > well[0] && mx < well[1] && mz > well[2] && mz < well[3])) continue;
      const w = X[i + 1] - X[i], d = Z[j + 1] - Z[j];
      R.box('floor', cx + mx, y1 + level - 0.08, cz + mz, w, 0.16, d, 1.4); this.world.addFloor(cx + mx, cz + mz, w / 2, d / 2, 0, y1 + level);
    }
  }

  /** eight solid steps in the stairwell, climbing towards -z ('z-') or +z ('z+') from `z0`; each tread is its own walkable box. `rise`: the height of the flight; `from`: the level it starts at */
  private flight(R: Mesher, well: [number, number, number, number], x: number, dir: 'z-' | 'z+', z0: number, rise: number, from = 0): void {
    const n = 8, r = rise / n, { cx, cz, y1 } = this, w = well[1] - well[0], s = dir === 'z-' ? -1 : 1, t = dir === 'z-' ? 0.32 : TREAD;
    for (let i = 1; i <= n; i++) {
      const top = from + i * r, z = z0 + s * (i - 0.5) * t, h = i * r, base = from;
      R.box('woodD', cx + x, y1 + base + h / 2, cz + z, w - 0.1, h, t, 0.5); R.box('wood', cx + x, y1 + top - 0.025, cz + z, w, 0.05, t + 0.04, 0.5);
      this.world.addFloor(cx + x, cz + z, (w - 0.1) / 2, t / 2 + 0.02, 0, y1 + top);
    }
    // a handrail on the open side: a post and a short rail on every step
    const side = x > 0 ? well[0] - 0.04 : well[1] + 0.04;
    for (let i = 1; i <= n; i++) { const top = from + i * r, z = z0 + s * (i - 0.5) * t; R.box('woodD', cx + side, y1 + top + 0.45, cz + z, 0.05, 0.9, 0.05, 0.4); R.box('woodD', cx + side, y1 + top + 0.9, cz + z, 0.05, 0.05, t + 0.02, 0.4); }
  }

  /** floors 1 and 2 have their own paper lamps: on or off (the glow and that floor's point light ease to it) */
  setLamp(floor: number, on: boolean): void { this.lamp[floor] = on ? 1 : 0; }
  lampOn(floor: number): boolean { return this.lamp[floor]! > 0.5; }
  fade(): void {
    for (let i = 0; i < 3; i++) {
      const c = (this.lampCur[i]! += (this.lamp[i]! - this.lampCur[i]!) * 0.2), l = this.lights[i], g = this.glows[i] as THREE.MeshBasicMaterial | undefined;
      if (l) l.intensity = c * [12.8, 9.6, 10.4][i]!; if (g) g.color.setScalar(0.2 + 0.8 * c);
    }
  }

  dispose(): void { this.group.traverse((o) => { const m = o as THREE.Mesh; if (m.geometry) m.geometry.dispose(); }); for (const o of this.owned) o.dispose(); for (const l of this.lights) l.dispose(); this.group.removeFromParent(); }
}
