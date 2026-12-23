import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Wings, featherTexture, featherShape, type Kind } from './Wings';

/**
 * The developer as a bird (dev panel only; it takes the place of the person in Body.ts). Each bird has the build of the real one: a breast that swells forward, a neck in an S, a modelled skull with
 * the eyes set into it under their lids, a beak of two halves, scaled legs with claws, and every part covered in small overlapping feathers that follow the body. The wings are those of Wings.ts.
 * The head is always where the eyes of the player are and the rest hangs from it: leaning forward on the ground, lying level in the air with the neck stretched out and the legs drawn back.
 * In the space of the bird +y is towards the head, +z is the back.
 */
export type BirdKind = 'none' | 'phoenix' | 'peacock' | 'crane' | 'eagle' | 'owl' | 'macaw' | 'swan';
type Paint = (t: number, up: number, c: THREE.Color) => void;
interface Look {
  name: string;
  /** body: length, half width, how far it leans from upright, neck (length, width below and above), hip to ground */
  long: number; girth: number; lean: number; reach: number; base: number; thin: number; leg: number; shank: number; trouser: number;
  /** skull: size, then width, height, how far it narrows to the front, how far the face stands out, brow, all in parts of the size */
  skull: number; shape: [number, number, number, number, number]; eyeAt: [number, number, number]; eye: number; pupil: number; iris: [string, string]; lid: number; lids: [number, number];
  bill: number; billWide: number; billHigh: number; hook: number; beak: number; beakTip: number; lower: number; cere?: number; flat?: boolean; knob?: boolean;
  /** colours: the trunk (t 0 tail .. 1 neck), the neck (0 below .. 1 head), and the head, which answers true where the skin is bare; `up` 1 is the back, -1 the belly */
  body: Paint; neck: Paint; face: (d: THREE.Vector3, eye: number, c: THREE.Color) => boolean; mark: Mark; hackle: number;
  legHue: number; claw: number; talon: number; toes: number[]; web?: boolean; booted?: boolean; trousers: number;
  crest: number; crestLong: number; tail: number; tailLong: number; tailWide: number; fan: number; wave: number; glow: number; fire?: boolean; disc?: boolean; display?: boolean;
  wings: Kind; plume: Kind | [string, string, string, string]; tint: (u: number, z: number, c: THREE.Color) => void; tailTint?: (t: number, c: THREE.Color) => void;
}
/** what is drawn on the small feathers: a rim, bars across, a streak along the shaft */
interface Mark { rim?: string; bars?: string; streak?: string; root: string; pale?: boolean }
const PLAIN: Kind = { name: '', root: '#b9b9b9', mid: '#f1f1f1', tip: '#ffffff', edge: '', shaft: '#d9d6cf', eye: false, bars: false, sharp: 0.15, wide: 0.27, span: 1.5, metal: 0, rough: 0.78, glow: 0.1, beat: 0.9, rest: 0.03, pairs: 1, coat: 0.06, film: 0 };
const kind = (o: Partial<Kind>): Kind => ({ ...PLAIN, ...o }), layer = (z: number): number => z > 0.07 ? 3 : z > 0.05 ? 2 : z > 0.02 ? 1 : z < -0.01 ? 4 : 0;      // 0 flight feathers, 1 to 3 the rows over them, 4 the lining
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t, smooth = (t: number): number => { const u = Math.min(1, Math.max(0, t)); return u * u * (3 - 2 * u); };
const other = new THREE.Color(), mix = (c: THREE.Color, a: number, b: number, t: number): THREE.Color => c.set(a).lerp(other.set(b), Math.min(1, Math.max(0, t))), over = (c: THREE.Color, b: number, t: number): THREE.Color => c.lerp(other.set(b), Math.min(1, Math.max(0, t)));
const SONG = [0, 0.62, -0.62, Math.PI], PAIRS = [0.24, -0.3, Math.PI - 0.32, Math.PI + 0.34];
export const BIRDS: Record<Exclude<BirdKind, 'none'>, Look> = {
  phoenix: { name: 'Phoenix', long: 0.76, girth: 0.17, lean: 0.95, reach: 0.44, base: 0.105, thin: 0.056, leg: 0.42, shank: 0.017, trouser: 0.085, skull: 0.08, shape: [0.74, 0.8, 0.5, 0.3, 0.1], eyeAt: [0.8, 0.2, -0.56], eye: 0.19, pupil: 0.4, iris: ['#ffe27a', '#d8630c'], lid: 0x5a1408, lids: [1.05, 0.7],
    bill: 0.066, billWide: 0.28, billHigh: 0.36, hook: 1.15, beak: 0xe0a53a, beakTip: 0x4a2408, lower: 0xc98a2c, cere: 0xf0c050,
    body: (t, up, c) => { mix(c, 0xf08a1e, 0xb01c0c, smooth(0.5 + up * 0.8)); over(c, 0xe8541a, smooth((t - 0.7) / 0.3) * 0.7); over(c, 0x7a0f08, smooth((0.3 - t) / 0.3) * 0.5 * Math.max(0, up)); }, neck: (t, up, c) => { mix(c, 0xe0601a, 0xf2b02a, smooth(t * 1.3)); over(c, 0xc02a0e, up * 0.45); },
    face: (d, e, c) => { mix(c, 0xd8380e, 0xf5bb34, smooth((d.y - 0.2) / 0.5)); over(c, 0xf0a020, smooth((-d.y - 0.1) / 0.5) * 0.8); if (e < 0.34) over(c, 0x6a1408, 0.75); return d.z < -0.8 && e < 0.45; }, mark: { rim: 'rgba(255,214,110,.75)', streak: 'rgba(110,14,0,.35)', root: '#9c8f88' }, hackle: 1.5,
    legHue: 0xc98f2e, claw: 0x2a1a10, talon: 0.85, toes: SONG, trousers: 0xd2521a, crest: 9, crestLong: 0.3, tail: 17, tailLong: 2.5, tailWide: 0.2, fan: 0.42, wave: 0.2, glow: 0.3, fire: true,
    wings: kind({ root: '#8f1208', mid: '#f2560e', tip: '#ffc93e', edge: '#ffdf80', shaft: '#ffce70', span: 1.35, glow: 0.4, sharp: 0.4, coat: 0.25, film: 0.15 }), plume: ['#a81608', '#f06a12', '#ffd052', '#ffe48a'],
    tint: (u, z, c) => { const n = layer(z); c.set(n === 3 ? 0xf0452a : n === 2 ? 0xff8a48 : n === 1 ? 0xffc070 : 0xffffff); if (n === 0) over(c, 0xffc060, u * 0.25); } },
  peacock: { name: 'Peacock', long: 0.78, girth: 0.165, lean: 1.22, reach: 0.44, base: 0.1, thin: 0.045, leg: 0.42, shank: 0.016, trouser: 0.075, skull: 0.06, shape: [0.72, 0.8, 0.5, 0.35, 0], eyeAt: [0.84, 0.18, -0.5], eye: 0.17, pupil: 0.52, iris: ['#6a4022', '#2c170b'], lid: 0x20242a, lids: [0.95, 0.72],
    bill: 0.066, billWide: 0.3, billHigh: 0.32, hook: 0.35, beak: 0xa39a88, beakTip: 0x5c564a, lower: 0x8f8674,
    body: (t, up, c) => { mix(c, 0x123040, 0x3a9448, smooth(0.5 + up)); over(c, 0x8a8a2a, smooth(up) * 0.35 * smooth((0.75 - t) / 0.4)); over(c, 0x0c3fae, smooth((t - 0.62) / 0.3)); }, neck: (t, up, c) => { mix(c, 0x0c44b8, 0x1450d8, t); over(c, 0x0a8a96, 0.25 + up * 0.2); },
    face: (d, e, c) => { c.set(0x1450d0); if (d.z < 0.2 && d.z > -0.95 && Math.abs(d.x) > 0.25 && ((d.y > 0.42 && d.y < 0.62) || (d.y < 0 && d.y > -0.36))) { c.set(0xeeebe2); return true; } if (e < 0.3 || (Math.abs(d.y - 0.18) < 0.12 && d.z < -0.5)) c.set(0x101a30); return false; }, mark: { rim: 'rgba(4,14,10,.62)', streak: 'rgba(210,190,90,.28)', root: '#707a78' }, hackle: 0.8,
    legHue: 0x857a6a, claw: 0x2c2824, talon: 0.6, toes: SONG, trousers: 0x57503f, crest: 21, crestLong: 0.13, tail: 96, tailLong: 1.75, tailWide: 0.15, fan: 0.3, wave: 0.05, glow: 0.1, display: true,
    wings: kind({ root: '#4a4238', mid: '#a5703c', tip: '#c98f55', shaft: '#6e4a2a', span: 0.95, bars: true, glow: 0.1 }), plume: ['#1f5a30', '#4c8a34', '#a8963c', '#c9a63e'],
    tint: (u, z, c) => { const n = layer(z); c.set(n === 3 ? 0x1f5fc0 : n === 2 ? 0x2a8a78 : n === 1 ? 0xb8b094 : 0xffffff); if (n === 0) over(c, 0x8a5a30, u * 0.3); } },
  crane: { name: 'Red-crowned Crane', long: 0.7, girth: 0.155, lean: 1.2, reach: 0.72, base: 0.085, thin: 0.036, leg: 0.72, shank: 0.014, trouser: 0.05, skull: 0.058, shape: [0.7, 0.76, 0.55, 0.45, 0], eyeAt: [0.86, 0.16, -0.46], eye: 0.16, pupil: 0.44, iris: ['#6b4a2c', '#2e1a0e'], lid: 0x17171a, lids: [0.9, 0.7],
    bill: 0.2, billWide: 0.3, billHigh: 0.36, hook: 0.04, beak: 0x8c8762, beakTip: 0x5f5c42, lower: 0x7b7654,
    body: (_t, up, c) => { mix(c, 0xe9e8e4, 0xfaf9f5, 0.5 + up * 0.5); }, neck: (t, up, c) => { c.set(0x17171b); if (t < 0.16) c.set(0xf4f3ef); if (up > 0.1 + (0.8 - t) * 2.4 && t > 0.5) c.set(0xf4f3ef); },
    face: (d, e, c) => { if (d.y > 0.5 && d.z < 0.55) { c.set(0xb8160f); return d.z > -0.9; } c.set(d.z > -0.2 && d.y > -0.35 ? 0xf6f5f1 : 0x17171b); if (e < 0.26) c.set(0x17171b); return false; }, mark: { root: '#dfe1e5', pale: true }, hackle: 0.7,
    legHue: 0x26272b, claw: 0x141416, talon: 0.5, toes: SONG, trousers: 0xecebe7, crest: 0, crestLong: 0, tail: 15, tailLong: 0.42, tailWide: 0.13, fan: 0.55, wave: 0.02, glow: 0.07,
    wings: kind({ root: '#cfd0d2', mid: '#f6f5f1', tip: '#ffffff', shaft: '#dcd9d0', span: 1.55, sharp: 0.2 }), plume: kind({ shaft: '#b4b2ac' }), tint: (u, z, c) => { c.set(layer(z) === 0 && u < 0.63 ? 0x1c1b1f : 0xffffff); }, tailTint: (_t, c) => { c.set(0x232227); } },
  eagle: { name: 'Golden Eagle', long: 0.76, girth: 0.195, lean: 0.72, reach: 0.21, base: 0.15, thin: 0.09, leg: 0.32, shank: 0.03, trouser: 0.105, skull: 0.095, shape: [0.8, 0.76, 0.42, 0.3, 0.2], eyeAt: [0.76, 0.2, -0.6], eye: 0.19, pupil: 0.44, iris: ['#e0a02a', '#8a4a10'], lid: 0x3a2a18, lids: [1.12, 0.66],
    bill: 0.062, billWide: 0.29, billHigh: 0.4, hook: 1.5, beak: 0x59606a, beakTip: 0x121316, lower: 0x4a4e55, cere: 0xe0b02c,
    body: (t, up, c) => { mix(c, 0x3a2617, 0x4c3420, 0.5 + up * 0.5); over(c, 0x8a6234, smooth((t - 0.82) / 0.18) * smooth(0.5 + up * 0.7)); }, neck: (t, up, c) => { mix(c, 0x55381f, 0xb07c3c, smooth(0.35 + up * 0.5 + t * 0.3)); },
    face: (d, e, c) => { mix(c, 0x9a6a34, 0xc08c48, smooth(d.y * 0.6 + d.z * 0.5 + 0.4)); if (d.z < -0.45 && d.y < 0.1) over(c, 0x5a3f24, 0.6); if (e < 0.3) c.set(0x3a2818); return d.z < -0.86 && d.y < 0.3; }, mark: { rim: 'rgba(255,232,196,.4)', streak: 'rgba(30,14,4,.4)', root: '#8c8580' }, hackle: 1.7,
    legHue: 0xd9a92e, claw: 0x121214, talon: 1.7, toes: SONG, booted: true, trousers: 0x5e4229, crest: 0, crestLong: 0, tail: 13, tailLong: 0.56, tailWide: 0.17, fan: 0.55, wave: 0.02, glow: 0.06,
    wings: kind({ root: '#a8977e', mid: '#5f4229', tip: '#21150c', shaft: '#6b5034', span: 1.12, bars: true, glow: 0.07 }), plume: kind({ root: '#b8a78c', mid: '#6b4d30', tip: '#21150c', shaft: '#5a4028', bars: true, glow: 0.07 }),
    tint: (u, z, c) => { const n = layer(z); c.set(n === 3 ? 0xf0c890 : n === 2 ? 0xe6bd8c : n === 1 ? 0xf0d8b8 : 0xffffff); if (n === 0) over(c, 0x9a8a78, u * 0.4); } },
  owl: { name: 'Snowy Owl', long: 0.72, girth: 0.215, lean: 0.5, reach: 0.17, base: 0.185, thin: 0.135, leg: 0.24, shank: 0.032, trouser: 0.1, skull: 0.15, shape: [0.98, 0.9, 0.05, 0, 0.06], eyeAt: [0.4, 0.14, -0.9], eye: 0.2, pupil: 0.46, iris: ['#ffd22e', '#e89a08'], lid: 0x1b1a1a, lids: [1.05, 0.62],
    bill: 0.028, billWide: 0.12, billHigh: 0.16, hook: 1.5, beak: 0x2c2c30, beakTip: 0x0f0f11, lower: 0x232326,
    body: (t, up, c) => { mix(c, 0xf7f6f3, 0xf0eeea, 0.5 + up * 0.5); if (t > 0.85) c.set(0xf8f7f5); }, neck: (_t, _up, c) => { c.set(0xf8f7f4); },
    face: (d, e, c) => { c.set(0xf8f7f4); if (d.z < -0.3) over(c, 0xd8d3c9, smooth((e - 0.5) / 0.25) * smooth((0.95 - e) / 0.2) * 0.8); if (e < 0.27) c.set(0x2a2624); if (Math.abs(d.x) < 0.14 && d.z < -0.5 && d.y > -0.2) over(c, 0xffffff, 0.7); return false; }, mark: { bars: 'rgba(58,46,38,.72)', root: '#e4e4e4', pale: true }, hackle: 0.75,
    legHue: 0xefede8, claw: 0x18181a, talon: 1.5, toes: SONG, booted: true, trousers: 0xf6f5f2, crest: 0, crestLong: 0, tail: 12, tailLong: 0.4, tailWide: 0.16, fan: 0.5, wave: 0.02, glow: 0.07, disc: true,
    wings: kind({ root: '#e4e4e4', mid: '#f4f3ef', tip: '#fbfbf9', shaft: '#dedbd2', bars: true, span: 1.05, sharp: 0, wide: 0.32 }), plume: kind({ root: '#ececec', mid: '#f2f1ed', tip: '#ffffff', shaft: '#dedbd2', bars: true, sharp: 0 }), tint: (_u, _z, c) => { c.set(0xffffff); } },
  macaw: { name: 'Scarlet Macaw', long: 0.72, girth: 0.155, lean: 0.62, reach: 0.17, base: 0.125, thin: 0.088, leg: 0.24, shank: 0.022, trouser: 0.07, skull: 0.108, shape: [0.78, 0.92, 0.25, 0.08, 0], eyeAt: [0.88, 0.2, -0.4], eye: 0.125, pupil: 0.42, iris: ['#f7f0c0', '#d8c67a'], lid: 0xd9cdbd, lids: [0.85, 0.72],
    bill: 0.06, billWide: 0.33, billHigh: 0.54, hook: 1.8, beak: 0xe9dcc4, beakTip: 0x1a181a, lower: 0x1c1a1c,
    body: (t, up, c) => { mix(c, 0xc01a14, 0xd0201a, 0.5 + up * 0.5); if (up > -0.2) over(c, 0x2f86d8, smooth((0.3 - t) / 0.16)); }, neck: (_t, up, c) => { mix(c, 0xc41c16, 0xd6241c, 0.5 + up * 0.5); },
    face: (d, e, c) => { c.set(0xd8261c); if (d.z < 0.08 && d.y < 0.46 && d.y > -0.62 && Math.abs(d.x) > 0.2) { c.set(0xf0e6da); if (e > 0.2 && Math.sin(d.y * 34 + d.z * 5) > 0.72) over(c, 0xb83a2c, 0.55); return true; } return false; }, mark: { rim: 'rgba(70,0,0,.35)', streak: 'rgba(80,0,0,.25)', root: '#8d8684' }, hackle: 0.75,
    legHue: 0x4d4848, claw: 0x1a1819, talon: 0.95, toes: PAIRS, trousers: 0xbf1d17, crest: 0, crestLong: 0, tail: 14, tailLong: 1.15, tailWide: 0.12, fan: 0.16, wave: 0.05, glow: 0.09,
    wings: kind({ root: '#a8a8a8', mid: '#f4f4f4', tip: '#ffffff', shaft: '#c8c8c8', span: 0.95, sharp: 0.35, coat: 0.05 }), plume: kind({ sharp: 0.6, coat: 0.05, shaft: '#c0c0c0' }),
    tint: (u, z, c) => { const n = layer(z); c.set(n === 3 ? 0xcc1f18 : n === 2 ? 0xd83a1a : n === 1 ? 0xf0b81a : n === 4 ? 0xc02a1a : 0x1a4cc0); if (n === 0) over(c, 0x1a90c8, u * 0.4); if (n === 1) over(c, 0x2a9a50, smooth(Math.sin(u * 60)) * 0.3); }, tailTint: (t, c) => { c.set(Math.abs(t) > 0.6 ? 0x2a78d8 : 0xc4201a); } },
  swan: { name: 'White Swan', long: 0.98, girth: 0.235, lean: 1.4, reach: 0.86, base: 0.115, thin: 0.046, leg: 0.27, shank: 0.022, trouser: 0.085, skull: 0.066, shape: [0.72, 0.78, 0.45, 0.6, 0], eyeAt: [0.86, 0.24, -0.45], eye: 0.13, pupil: 0.6, iris: ['#3a2415', '#1c100a'], lid: 0x141315, lids: [0.92, 0.75],
    bill: 0.13, billWide: 0.42, billHigh: 0.44, hook: 0.16, beak: 0xe0701c, beakTip: 0x141214, lower: 0x1a1719, flat: true, knob: true,
    body: (_t, up, c) => { mix(c, 0xeceef0, 0xfbfaf7, 0.5 + up * 0.5); }, neck: (t, _up, c) => { mix(c, 0xfaf9f6, 0xf6efe0, t); },
    face: (d, e, c) => { mix(c, 0xf8f4ea, 0xf3e8d2, smooth(d.y)); if ((d.z < -0.52 && Math.abs(d.y - 0.14) < 0.16 + (-d.z - 0.52) * 0.7) || e < 0.17) { c.set(0x121113); return d.z < -0.6; } return false; }, mark: { root: '#e2e6ea', pale: true }, hackle: 0.7,
    legHue: 0x26262a, claw: 0x101012, talon: 0.5, toes: SONG, web: true, trousers: 0xf0f0ee, crest: 0, crestLong: 0, tail: 13, tailLong: 0.3, tailWide: 0.15, fan: 0.5, wave: 0.02, glow: 0.07,
    wings: kind({ root: '#dfe2e8', mid: '#f8f8f6', tip: '#ffffff', shaft: '#e2dfd6', span: 1.45, wide: 0.3, sharp: 0.05 }), plume: kind({ sharp: 0, shaft: '#dedbd4' }), tint: (_u, _z, c) => { c.set(0xffffff); } },
};
export interface Flight { flying: boolean; air: boolean; up: number; along: number; k: number; eyes: boolean; prone: number; tilt: number; stride: number; phase: number; low: number; feet: THREE.Vector3[]; at: THREE.Vector3; yaw: number; seen: boolean; camera: THREE.Camera }
interface Leg { side: number; thigh: THREE.Mesh; shin: THREE.Mesh; foot: THREE.Group }
interface Ember { x: number; y: number; z: number; vx: number; vy: number; vz: number; r: number; age: number; life: number }
const FLAMES = 220, ROUND = 18, SEG = 20, RINGS = 26, UP = new THREE.Vector3(0, 1, 0), jig = (n: number): number => { const v = Math.sin(n * 78.233 + 3.1) * 43758.5453; return v - Math.floor(v); };

/** a small body feather, root on the left: grey down at the root, a round vane of single barbs that fray at the rim; white, so that every feather can take its own colour */
function coatTexture(m: Mark): THREE.CanvasTexture {
  const W = 512, H = 256, C = H / 2, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d')!, half = (t: number): number => (C - 12) * smooth(t / 0.42 + 0.12) * Math.sqrt(Math.max(0, 1 - Math.max(0, (t - 0.5) / 0.5) ** 2.4));
  const base = g.createLinearGradient(0, 0, W, 0); base.addColorStop(0, m.root); base.addColorStop(0.3, m.root); base.addColorStop(0.62, '#f3f3f3'); base.addColorStop(1, '#ffffff');
  g.fillStyle = base; g.beginPath(); for (let i = 0; i <= 80; i++) g.lineTo(i / 80 * (W - 16), C - half(i / 80) * 0.9); for (let i = 80; i >= 0; i--) g.lineTo(i / 80 * (W - 16), C + half(i / 80) * 0.9); g.fill();
  g.lineCap = 'round'; for (const s of [-1, 1]) for (let i = 0; i < 210; i++) { const t = i / 210, x = t * (W - 30), end = Math.min(0.985, t + 0.1 + 0.05 * Math.random()), l = half(end) * (0.9 + 0.12 * Math.random()), v = Math.random(); g.strokeStyle = base; g.lineWidth = 2.6; g.beginPath(); g.moveTo(x, C); g.quadraticCurveTo(x + (end - t) * W * 0.4, C + s * l * 0.62, end * (W - 16), C + s * l); g.stroke(); g.strokeStyle = v < 0.5 ? `rgba(0,0,0,${0.05 + 0.24 * v})` : `rgba(255,255,255,${0.3 * (v - 0.4)})`; g.lineWidth = 1.5; g.stroke(); }
  g.globalCompositeOperation = 'source-atop';
  if (m.bars) for (const [x, w] of [[268, 17], [352, 20], [436, 19]] as const) { g.strokeStyle = m.bars; g.lineWidth = w; g.beginPath(); g.moveTo(x - 34, 12); g.quadraticCurveTo(x + 40, C, x - 34, H - 12); g.stroke(); }
  if (m.streak) { const h = g.createLinearGradient(120, 0, W - 40, 0); h.addColorStop(0, 'rgba(0,0,0,0)'); h.addColorStop(0.4, m.streak); h.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = h; g.beginPath(); g.ellipse(300, C, 190, 26, 0, 0, 7); g.fill(); }
  if (m.rim) for (let n = 0; n < 5; n++) { g.strokeStyle = m.rim; g.globalAlpha = 0.34; g.lineWidth = 10 + n * 9; g.beginPath(); for (let i = 40; i <= 80; i++) g.lineTo(i / 80 * (W - 16), C - half(i / 80) * 0.95); for (let i = 80; i >= 40; i--) g.lineTo(i / 80 * (W - 16), C + half(i / 80) * 0.95); g.stroke(); } g.globalAlpha = 1;
  const under = g.createLinearGradient(0, 0, W, 0); under.addColorStop(0, `rgba(0,0,0,${m.pale ? 0.2 : 0.42})`); under.addColorStop(0.4, `rgba(0,0,0,${m.pale ? 0.12 : 0.28})`); under.addColorStop(0.72, 'rgba(0,0,0,0)'); g.fillStyle = under; g.fillRect(0, 0, W, H);      // in the shade of the row above
  g.globalCompositeOperation = 'source-over'; g.strokeStyle = 'rgba(120,112,100,.4)'; g.lineWidth = 2.4; g.beginPath(); g.moveTo(0, C); g.lineTo(W * 0.84, C); g.stroke();
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
/** a feather of a long train: loose barbs apart from each other on a pale shaft, and a round eye near the end; `crest`: a bare shaft with a small fan at the end */
function trainTexture([root, mid, tip, rim]: [string, string, string, string], crest = false): THREE.CanvasTexture {
  const W = crest ? 256 : 1024, H = crest ? 128 : 256, C = H / 2, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d')!, a = new THREE.Color(root), b = new THREE.Color(mid), d = new THREE.Color(tip), X = W * 0.86; g.lineCap = 'round';
  const barb = (x: number, s: number, l: number, on: number): void => { const t = x / W, c = a.clone().lerp(b, smooth(t * 2)).lerp(d, smooth((t - 0.5) * 2)).multiplyScalar(0.7 + 0.5 * Math.random()); g.strokeStyle = `#${c.getHexString()}`; g.lineWidth = 1.8 + 1.8 * Math.random(); g.beginPath(); g.moveTo(x, C); g.quadraticCurveTo(x + on * 0.35, C + s * l * 0.7, x + on, C + s * l); g.stroke(); };
  if (crest) { for (let n = 0; n < 130; n++) barb(W * (0.72 + 0.12 * Math.random()), Math.random() < 0.5 ? -1 : 1, 50 * Math.random(), 20 + 30 * Math.random()); }
  else { for (let n = 0; n < 1000; n++) { const t = 0.03 + 0.8 * Math.random(); barb(t * W, n % 2 ? 1 : -1, (C - 14) * (0.34 + 0.42 * Math.random() + 0.2 * smooth((t - 0.5) * 3)), 60 + 40 * Math.random()); }
    for (let n = 0; n < 700; n++) { const w = Math.random() * 6.2832, r = 0.8 + 0.24 * Math.random(), c = b.clone().lerp(d, Math.random()).multiplyScalar(0.8 + 0.4 * Math.random()); g.strokeStyle = `#${c.getHexString()}`; g.lineWidth = 2; g.beginPath(); g.moveTo(X, C); g.lineTo(X + Math.cos(w) * 128 * r, C + Math.sin(w) * 112 * r); g.stroke(); }
    const ring = (dx: number, rx: number, ry: number, c: string): void => { g.fillStyle = c; g.beginPath(); g.ellipse(X + dx, C, rx, ry, 0, 0, 7); g.fill(); }; ring(0, 100, 84, rim); ring(0, 90, 74, '#5f8a34'); ring(-2, 80, 65, '#8f5a22'); ring(-2, 64, 53, '#1fa0a8'); ring(-10, 42, 38, '#141c66'); g.fillStyle = '#1fa0a8'; g.beginPath(); g.moveTo(X + 40, C - 12); g.lineTo(X + 14, C); g.lineTo(X + 40, C + 12); g.fill();
    g.globalCompositeOperation = 'source-atop'; for (let n = 0; n < 260; n++) { const w = Math.random() * 6.2832; g.strokeStyle = n % 2 ? 'rgba(0,0,0,.16)' : 'rgba(255,255,255,.13)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(X + Math.cos(w) * 20, C + Math.sin(w) * 18); g.lineTo(X + Math.cos(w) * 112, C + Math.sin(w) * 98); g.stroke(); } g.globalCompositeOperation = 'source-over'; }
  g.strokeStyle = crest ? '#4a6a50' : '#e4dcc0'; g.lineWidth = crest ? 8 : 6; g.beginPath(); g.moveTo(0, C); g.lineTo(W * 0.8, C); g.stroke(); const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
/** the ball of an eye from its middle (top) backwards: pupil, streaked iris with a dark rim, then dark */
function eyeTexture(L: Look): THREE.CanvasTexture {
  const W = 512, H = 256, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d')!, y = (a: number): number => a / Math.PI * H, h = g.createLinearGradient(0, y(L.pupil), 0, y(1.02)); h.addColorStop(0, L.iris[1]); h.addColorStop(0.3, L.iris[0]); h.addColorStop(0.75, L.iris[0]); h.addColorStop(1, L.iris[1]);
  g.fillStyle = '#0b0908'; g.fillRect(0, 0, W, H); g.fillStyle = h; g.fillRect(0, y(L.pupil), W, y(1.02) - y(L.pupil)); for (let n = 0; n < 420; n++) { const x = Math.random() * W, a = lerp(L.pupil, 0.85, Math.random() ** 2); g.strokeStyle = n % 2 ? 'rgba(40,14,0,.22)' : 'rgba(255,250,220,.16)'; g.lineWidth = 1.4; g.beginPath(); g.moveTo(x, y(a)); g.lineTo(x + 5 * (Math.random() - 0.5), y(a + 0.12 + 0.2 * Math.random())); g.stroke(); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; return t;
}
/** the skin of a leg: broad plates down the front, small round scales behind */
function scaleTexture(): THREE.CanvasTexture {
  const W = 256, H = 256, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d')!; g.fillStyle = '#8a8a8a'; g.fillRect(0, 0, W, H);
  for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++) { g.fillStyle = `rgb(${200 + 50 * jig(x + y * 16)},${200 + 50 * jig(x + y * 16)},${196 + 50 * jig(x + y * 16)})`; g.beginPath(); g.ellipse((x + (y % 2) * 0.5) * 16 + 8, y * 16 + 8, 7, 7, 0, 0, 7); g.fill(); }
  for (let y = 0; y < 8; y++) { g.fillStyle = '#707070'; g.fillRect(W * 0.28, y * 32, W * 0.44, 32); g.fillStyle = `rgb(${220 + 30 * jig(y)},${220 + 30 * jig(y)},${214 + 30 * jig(y)})`; g.beginPath(); g.roundRect(W * 0.29, y * 32 + 2, W * 0.42, 27, 8); g.fill(); }
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t;
}
/** a skin drawn over rings along a path; `at` gives the point for a place along the path and around it (both 0 .. 1) */
function skin(rows: number, around: number, at: (t: number, a: number, out: THREE.Vector3) => void, tile = 1, paint?: (t: number, a: number, c: THREE.Color) => void): THREE.BufferGeometry {
  const P: number[] = [], U: number[] = [], C: number[] = [], I: number[] = [], p = new THREE.Vector3(), c = new THREE.Color(1, 1, 1);
  for (let r = 0; r <= rows; r++) for (let i = 0; i <= around; i++) { at(r / rows, i / around, p); P.push(p.x, p.y, p.z); U.push(i / around, r / rows * tile); paint?.(r / rows, i / around, c); C.push(c.r, c.g, c.b); if (r < rows && i < around) { const n = r * (around + 1) + i; I.push(n, n + around + 1, n + 1, n + 1, n + around + 1, n + around + 2); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals();
  const N = g.attributes.normal!; for (let r = 0; r <= rows; r++) { const a = r * (around + 1), b = a + around; p.set(N.getX(a) + N.getX(b), N.getY(a) + N.getY(b), N.getZ(a) + N.getZ(b)).normalize(); N.setXYZ(a, p.x, p.y, p.z); N.setXYZ(b, p.x, p.y, p.z); } return g;      // no seam
}

export class Bird {
  readonly group = new THREE.Group(); kind: BirdKind = 'none'; readonly wings: Wings;
  private look: Look | null = null; private big = 1; private trunk = new THREE.Group(); private skull = new THREE.Group(); private legs: Leg[] = []; private parts: THREE.Object3D[] = []; private trash: { dispose: () => void }[] = [];
  private neckSkin: THREE.Mesh | null = null; private neckCoat: THREE.InstancedMesh | null = null; private rows = 0; private tail: THREE.InstancedMesh | null = null; private flames: THREE.InstancedMesh; private embers: Ember[] = []; private next = 0;
  private time = 0; private show = 0; private due = 6; private blink = 3; private lids: THREE.Object3D[] = []; private wave = { uTime: { value: 0 }, uWave: { value: 0 }, uDroop: { value: 0 } }; private glowing: { m: THREE.MeshStandardMaterial; glow: number }[] = [];
  private m = new THREE.Matrix4(); private q = new THREE.Quaternion(); private p = new THREE.Vector3(); private s = new THREE.Vector3(); private a = new THREE.Vector3(); private b = new THREE.Vector3(); private n = new THREE.Vector3(); private bx = new THREE.Vector3(); private by = new THREE.Vector3(); private bz = new THREE.Vector3(); private curve = new THREE.CubicBezierCurve3(); private col = new THREE.Color(); private none = new THREE.Matrix4().makeScale(0, 0, 0);

  constructor(scene: THREE.Scene) {
    this.wings = new Wings(scene, true); this.group.add(this.trunk); this.trunk.add(this.skull, this.wings.group); this.group.visible = false;
    // flames: soft tongues that always face the camera
    const cv = document.createElement('canvas'); cv.width = cv.height = 64; const g = cv.getContext('2d')!, r = g.createRadialGradient(32, 40, 2, 32, 36, 30); r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.35, 'rgba(255,255,255,.55)'); r.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = r; g.beginPath(); g.moveTo(32, 0); g.bezierCurveTo(44, 20, 58, 34, 54, 46); g.bezierCurveTo(50, 62, 14, 62, 10, 46); g.bezierCurveTo(6, 34, 20, 20, 32, 0); g.fill();
    this.flames = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1.5), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, fog: false, toneMapped: false, side: THREE.DoubleSide }), FLAMES);
    this.flames.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.flames.frustumCulled = false; this.flames.layers.disable(1); this.flames.visible = false; this.flames.name = 'dev-bird-fire'; for (let i = 0; i < FLAMES; i++) { this.flames.setMatrixAt(i, this.none); this.flames.setColorAt(i, this.col.set(0xffffff)); this.embers.push({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, r: 0, age: 9, life: 1 }); } scene.add(this.flames);
  }

  /** a feather lying on a surface: root at `at`, pointing along `way`, its face along `out`; the answer is used up at once */
  private lay(at: THREE.Vector3, way: THREE.Vector3, out: THREE.Vector3, long: number, wide: number): THREE.Matrix4 { const x = this.bx.copy(way).normalize(), y = this.by.crossVectors(out, x).normalize(), z = this.bz.crossVectors(x, y); return this.m.makeBasis(x, y, z).scale(this.s.set(long, wide, long * 0.8)).setPosition(at); }
  /** how thick the body is at `t` (0 tail .. 1 where the neck begins) */
  private girth(t: number): number { const L = this.look!; return t < 0.505 ? L.girth * Math.max(0.16, Math.sin(Math.PI * (0.06 + 0.92 * t ** 1.08)) ** 0.7) : lerp(L.girth, L.base * 0.96, smooth(((t - 0.505) / 0.495) ** 1.25)); }
  /** a point of the body: round at the back, with the breast swelling forward */
  private body(t: number, w: number, out: THREE.Vector3): THREE.Vector3 { const L = this.look!, R = this.girth(t), up = Math.sin(w); return out.set(Math.cos(w) * R, (t - 0.5) * L.long, up * R * (up > 0 ? 0.86 : 1.02) - L.girth * 0.2 * Math.exp(-(((t - 0.7) / 0.2) ** 2))); }
  private neckWide(s: number): number { const L = this.look!; return lerp(L.base, L.thin, smooth(s * 1.45)) + (L.skull * 0.66 - L.thin) * smooth((s - 0.76) / 0.24); }
  /** a point of the skull in the direction `d`; it looks along -z */
  private head(d: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    const L = this.look!, [wide, high, narrow, snout, brow] = L.shape, f = smooth(-d.z * 1.05), side = Math.sign(d.x) || 1, e = L.eyeAt, near = Math.exp(-((Math.abs(d.x) - e[0]) ** 2 + (d.y - e[1] - 0.3) ** 2 + (d.z - e[2]) ** 2) / 0.07) * brow;
    out.set(d.x * wide * (1 - f * narrow) + side * near * 0.7, d.y * high * (d.y > 0 ? 0.92 : 1) * (1 - f * narrow * 0.75) - f * 0.06 + near * 0.15, d.z * (d.z < 0 ? 1 + snout : 1.12) - near * 0.5);
    if (L.disc && out.z < -0.62) { const c = Math.exp(-((Math.abs(d.x) - e[0]) ** 2 + (d.y - e[1]) ** 2) / 0.09); out.z = -0.62 + (out.z + 0.62) * 0.5 + c * 0.09; }      // the flat face of an owl, hollow round the eyes
    return out.multiplyScalar(L.skull);
  }
  /** which way the skull faces there */
  private facing(d: THREE.Vector3): THREE.Vector3 { const u = new THREE.Vector3().crossVectors(d, Math.abs(d.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : UP).normalize(), v = new THREE.Vector3().crossVectors(d, u), P = (a: THREE.Vector3, k: number): THREE.Vector3 => this.head(d.clone().addScaledVector(a, k).normalize(), new THREE.Vector3()), n = P(u, 0.04).sub(P(u, -0.04)).cross(P(v, 0.04).sub(P(v, -0.04))).normalize(); return n.dot(d) < 0 ? n.negate() : n; }

  set(kindOf: BirdKind): void {
    this.kind = kindOf; for (const o of this.parts) o.removeFromParent(); for (const d of this.trash) d.dispose(); this.parts = []; this.trash = []; this.legs = []; this.glowing = []; this.lids = []; this.neckSkin = this.neckCoat = this.tail = null; this.look = null; this.flames.visible = false; for (const f of this.embers) f.age = 9;
    if (kindOf === 'none') { this.wings.bird(null); return; }
    const L = this.look = BIRDS[kindOf], c = this.col, keep = <T extends { dispose: () => void }>(o: T): T => { this.trash.push(o); return o; };
    this.big = 1.68 / (L.long * 0.55 * Math.cos(L.lean) + L.reach * 0.84 + L.leg);      // so that its eyes are as high as a person's
    const add = (to: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh => { const o = new THREE.Mesh(keep(g), m); o.position.set(x, y, z); o.receiveShadow = true; o.frustumCulled = false; o.layers.disable(1); to.add(o); this.parts.push(o); return o; };
    const mat = (hex: number, rough = 0.6, coat = 0): THREE.MeshPhysicalMaterial => keep(new THREE.MeshPhysicalMaterial({ color: hex, roughness: rough, clearcoat: coat, clearcoatRoughness: 0.25, emissive: hex, emissiveIntensity: L.glow * 0.7 })), painted = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide }));
    const vane = featherShape(), leaf = featherShape(true), coatMap = keep(coatTexture(L.mark)), plainMap = L.mark.bars ? keep(coatTexture({ root: L.mark.root, pale: true })) : coatMap, legMap = keep(coatTexture({ root: '#e2e2e2', pale: true })), tailMap = keep(Array.isArray(L.plume) ? trainTexture(L.plume) : featherTexture(L.plume)); this.trash.push(vane, leaf);
    const lit = (h: { fragmentShader: string }): void => { h.fragmentShader = h.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#if defined(USE_COLOR) || defined(USE_INSTANCING_COLOR)\n totalEmissiveRadiance *= vColor.rgb;\n#endif'); };
    const lamp = L.fire ? 1 : 2.4;      // a little light of its own, so that it can be made out against the sun
    const quill = (map: THREE.Texture, glow: number, coat: number, film: number): THREE.MeshPhysicalMaterial => { const o = keep(new THREE.MeshPhysicalMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: glow * lamp, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.78, clearcoat: coat, clearcoatRoughness: 0.45, iridescence: film, iridescenceIOR: 1.6 })); o.onBeforeCompile = lit; o.customProgramCacheKey = () => 'dev-bird-down'; this.glowing.push({ m: o, glow: glow * lamp }); return o; };
    const sheen = L.display ? 0.55 : L.fire ? 0.25 : 0.04, soft = quill(coatMap, L.glow, sheen, L.display ? 0.75 : 0), plain = plainMap === coatMap ? soft : quill(plainMap, L.glow, sheen, 0), fluffy = quill(legMap, L.glow, 0, 0);
    const many = (to: THREE.Object3D, n: number, m: THREE.Material, g: THREE.BufferGeometry = leaf): THREE.InstancedMesh => { const o = new THREE.InstancedMesh(g, m, n); o.receiveShadow = true; o.frustumCulled = false; o.layers.disable(1); for (let i = 0; i < n; i++) o.setMatrixAt(i, this.none); this.parts.push(o); this.trash.push(o); to.add(o); return o; };
    const at = new THREE.Vector3(), to = new THREE.Vector3(), way = new THREE.Vector3(), out = new THREE.Vector3(), shade = (n: number): number => 0.88 + 0.2 * jig(n);

    // the trunk and what covers it, from the tail forwards, every row over the one behind it
    add(this.trunk, skin(36, 36, (t, a, o) => { this.body(t, -a * 6.2832, o); o.x *= 0.95; o.z *= 0.95; }, 1, (t, a, k) => { L.body(t, Math.sin(-a * 6.2832), k); k.multiplyScalar(0.75); }), painted);
    const rows = 28, around = 36, coat = many(this.trunk, rows * around, soft); let k = 0;
    for (let r = 0; r < rows; r++) for (let i = 0; i < around; i++) {
      const t = 0.03 + 0.97 * r / (rows - 1), w = (i + (r % 2) * 0.5 + 0.3 * (jig(k) - 0.5)) / around * 6.2832, long = lerp(0.2, 0.105, smooth(t * 1.1)) * (0.85 + 0.3 * jig(k + 7)) * (0.7 + L.long * 0.4); this.body(t, w, at); this.body(Math.max(0, t - 0.05), w, to); way.copy(to).sub(at).normalize(); this.body(t, w + 0.05, to).sub(at); out.crossVectors(way, to).normalize(); if (out.x * Math.cos(w) + out.z * Math.sin(w) < 0) out.negate();
      way.addScaledVector(out, 0.1 + 0.07 * jig(k + 2)).addScaledVector(to.normalize(), 0.24 * (jig(k + 9) - 0.5)); at.addScaledVector(out, -0.004); at.y += long * 0.3 + (jig(k + 13) - 0.5) * 0.02; coat.setMatrixAt(k, this.lay(at, way, out, long, long * 0.6)); L.body(t, Math.sin(w), c); coat.setColorAt(k, c.multiplyScalar(shade(k + 3))); k++;
    }

    // the neck: placed anew every frame
    this.rows = Math.round(Math.min(26, Math.max(9, L.reach / 0.028))); this.neckCoat = many(this.trunk, this.rows * ROUND, plain); this.neckCoat.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.neckSkin = add(this.trunk, skin(RINGS, SEG, (t, a, o) => { o.set(Math.cos(a * 6.2832) * 0.05, t, Math.sin(a * 6.2832) * 0.05); }, 1, (t, a, h) => { L.neck(t, Math.sin(a * 6.2832), h); h.multiplyScalar(0.8); }), painted); (this.neckSkin.geometry.attributes.position as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
    for (let r = 0; r < this.rows; r++) for (let i = 0; i < ROUND; i++) { L.neck((r + 0.7) / this.rows, Math.sin((i + (r % 2) * 0.5) / ROUND * 6.2832), c); this.neckCoat.setColorAt(r * ROUND + i, c.multiplyScalar(shade(r * 31 + i))); }

    // the skull, its skin painted where it is bare, and small feathers that run back from the beak
    const S = L.skull, H = this.skull, d = new THREE.Vector3(), eyeDir = new THREE.Vector3(...L.eyeAt).normalize(), eyeFar = (v: THREE.Vector3): number => Math.hypot(Math.abs(v.x) - eyeDir.x, v.y - eyeDir.y, v.z - eyeDir.z), ball = (t: number, a: number): THREE.Vector3 => { const p = t * Math.PI, w = a * 6.2832; return d.set(Math.sin(p) * Math.cos(w), Math.sin(p) * Math.sin(w), -Math.cos(p)); };
    add(H, skin(64, 72, (t, a, o) => { this.head(ball(t, 1 - a), o).multiplyScalar(0.985); }, 1, (t, a, h) => { ball(t, 1 - a); if (!L.face(d, eyeFar(d), h)) h.multiplyScalar(0.7); }), keep(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.7, clearcoat: 0.1, side: THREE.DoubleSide })));
    const F = L.disc ? 1300 : 760, crown = many(H, F, plain); let f = 0; for (let n = 0; n < F; n++) {
      const z = -1 + 2 * (n + 0.5) / F, w = n * 2.39996, r = Math.sqrt(1 - z * z); d.set(r * Math.cos(w), r * Math.sin(w), z); const e = eyeFar(d), bare = L.face(d, e, c); if (e < (L.disc ? 0.3 : L.eye * 1.15) || z < -0.95) continue; if (bare && (kindOf !== 'macaw' || jig(n) < 0.6 || e < 0.3)) continue;
      this.head(d, at); out.copy(this.facing(d)); way.set(0, 0, 1); if (L.disc && z < -0.25) way.set(d.x - Math.sign(d.x) * eyeDir.x, d.y - eyeDir.y, 0.15); else if (z < -0.7) way.set(d.x, d.y, 0.5); else way.y -= 0.35 * smooth(z); way.addScaledVector(out, -way.dot(out)).normalize().addScaledVector(out, 0.1 + 0.06 * jig(n + 5));
      const long = S * (bare ? 0.075 : lerp(0.24, 0.46 * L.hackle ** 0.8, smooth(z * 0.7 + 0.5))) * (0.85 + 0.3 * jig(n + 2)) * (L.disc ? 0.62 : 1); if (bare) c.set(0xb02a20); crown.setMatrixAt(f, this.lay(at, way, out, long, long * (L.hackle > 1.2 ? 0.44 : 0.56))); crown.setColorAt(f++, c.multiplyScalar(shade(n)));
    } crown.count = f;

    // the beak: two halves drawn along a bent line, nostrils, and the soft skin at its root
    const root = this.head(d.set(0, -0.14, -1).normalize(), new THREE.Vector3()), horn = keep(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.42, clearcoat: 0.55, clearcoatRoughness: 0.3, side: THREE.DoubleSide }));
    const spine = (upper: boolean): { p: THREE.Vector3; a: number }[] => { const N = 28, long = L.bill * (upper ? 1 : L.hook > 0.8 ? 0.5 : 0.94), o = [{ p: new THREE.Vector3(0, root.y + (upper ? 0 : -S * L.billHigh * 0.06), root.z + S * 0.24), a: 0 }]; for (let i = 1; i <= N; i++) { const t = i / N, a = upper ? L.hook * (0.75 * t + 0.5 * t ** 3) : L.hook * 0.3 * t, q = o[i - 1]!.p.clone(); q.y -= Math.sin(a) * (long + S * 0.24) / N; q.z -= Math.cos(a) * (long + S * 0.24) / N; o.push({ p: q, a }); } return o; };
    for (const upper of [true, false]) {
      const line = spine(upper), W = L.billWide * S, T = L.billHigh * S, near = new THREE.Color(upper ? L.beak : L.lower), far = new THREE.Color(upper || !L.cere ? L.beakTip : L.lower);
      add(H, skin(28, 24, (t, a, o) => {
        const { p, a: turn } = line[Math.round(t * 28)]!, w = a * 6.2832, x = Math.cos(w), y = Math.sin(w), wide = W * (L.flat ? (1 - 0.18 * Math.sin(t * 3)) * Math.sqrt(Math.max(0, 1 - t ** 7)) : (1 - t) ** (L.hook > 0.7 ? 0.62 : 0.8)), high = T * (L.flat ? (1 - 0.7 * smooth(t * 1.25)) * Math.sqrt(Math.max(0, 1 - t ** 9)) : (1 - t) ** (L.hook > 0.7 ? 0.58 : 0.8)), v = upper ? (y > 0 ? y ** 0.85 * high : y * high * 0.16) : (y < 0 ? y * high * 0.5 : y * high * 0.04);
        o.set(x * wide * (upper ? 1 : 0.86) * (1 - 0.18 * Math.max(0, y) ** 2), p.y + v * Math.cos(turn), p.z - v * Math.sin(turn));
      }, 1, (t, a, h) => { h.copy(near).lerp(far, smooth((t - (L.flat ? 0.86 : L.hook > 1.3 ? 0.62 : 0.45)) / (L.flat ? 0.05 : 0.4))); if (L.flat && upper && Math.abs(Math.sin(a * 6.2832)) < 0.16) h.set(0x141214); if (kindOf === 'macaw' && upper && Math.sin(a * 6.2832) < 0.2) h.lerp(other.set(0x1a181a), smooth((t - 0.12) / 0.2)); if (L.cere && upper && t < 0.36) h.set(L.cere); h.multiplyScalar(0.93 + 0.1 * jig(Math.round(t * 28))); }), horn);
      if (upper) for (const side of [-1, 1]) { const q = line[L.cere ? 8 : 10]!.p, o = add(H, new THREE.SphereGeometry(1, 12, 8), mat(0x120e0c, 0.8), side * W * (L.cere ? 0.7 : 0.62), q.y + T * 0.42, q.z); o.scale.set(S * 0.035, S * 0.035, S * 0.08); }
    }
    if (L.knob) { const o = add(H, new THREE.SphereGeometry(1, 24, 16), mat(0x131214, 0.5, 0.4), 0, root.y + S * 0.34, root.z + S * 0.06); o.scale.set(S * 0.2, S * 0.2, S * 0.3); }

    // the eyes, set into the skull, with a lid above and below; the upper one blinks
    const glass = keep(new THREE.MeshPhysicalMaterial({ map: keep(eyeTexture(L)), roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.03, emissive: 0xffffff, emissiveIntensity: L.fire ? 0.25 : 0.12 })); glass.emissiveMap = glass.map; const lidMat = mat(L.lid, 0.75), spark = keep(new THREE.MeshBasicMaterial({ color: 0xffffff }));
    for (const side of [-1, 1]) {
      const dir = eyeDir.clone(); dir.x *= side; const n = this.facing(dir), r = S * L.eye, eye = new THREE.Group(); this.head(dir, eye.position).addScaledVector(n, -r * 0.5); const x = new THREE.Vector3().crossVectors(UP, n).normalize(), y = new THREE.Vector3().crossVectors(n, x); eye.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, n)); H.add(eye); this.parts.push(eye);
      add(eye, new THREE.SphereGeometry(r, 32, 40).rotateX(Math.PI / 2), glass); add(eye, new THREE.TorusGeometry(r * 0.93, r * 0.13, 10, 36), lidMat, 0, 0, r * 0.4);
      const cap = (size: number, open: number, turn: number): THREE.Object3D => { const o = new THREE.Group(); o.rotation.x = turn; eye.add(o); this.parts.push(o); add(o, new THREE.SphereGeometry(r * size, 28, 14, 0, 6.2832, 0, open), lidMat); return o; }; this.lids.push(cap(1.07, L.lids[0], 0)); cap(1.05, L.lids[1], Math.PI);
      add(eye, new THREE.SphereGeometry(r * 0.09, 8, 6), spark, -side * r * 0.2, r * 0.32, r * 0.93);
    }

    // the crest
    if (L.crest) {
      const g = quill(L.display ? keep(trainTexture(['#2a4a40', '#1d7a8a', '#1a58c8', '#1a58c8'], true)) : tailMap, L.glow, 0.2, 0), o = many(H, L.crest, g, vane);
      for (let i = 0; i < L.crest; i++) { const t = i / (L.crest - 1) * 2 - 1, j = jig(i); if (L.display) { way.set(0.1 * (j - 0.5), 1 - 0.3 * Math.abs(t), t * 0.62 + 0.18); out.set(1, 0, 0.1 * (j - 0.5)); at.set((j - 0.5) * S * 0.12, S * 0.66, S * (0.12 + t * 0.16)); } else { way.set(t * 0.42, 0.7 - 0.25 * Math.abs(t), 0.95); out.set(0, 1, -0.6); at.set(t * S * 0.3, S * 0.6, S * (0.2 + 0.3 * j)); } o.setMatrixAt(i, this.lay(at, way, out, L.crestLong * (1 - 0.35 * Math.abs(t) + 0.1 * j), L.crestLong * (L.display ? 0.4 : 0.17))); o.setColorAt(i, c.set(0xffffff)); }
    }

    // the tail; long feathers bend in the wind (in the shader)
    const P = Array.isArray(L.plume) ? null : L.plume, train = quill(tailMap, P ? P.glow : L.fire ? 0.42 : 0.12, P ? P.coat : 0.3, L.display ? 0.55 : 0); train.onBeforeCompile = (h) => { lit(h); Object.assign(h.uniforms, this.wave); h.vertexShader = h.vertexShader.replace('#include <common>', '#include <common>\n uniform float uTime, uWave, uDroop;').replace('#include <begin_vertex>', '#include <begin_vertex>\n#ifdef USE_INSTANCING\n { float ph = float(gl_InstanceID) * 1.7, x = position.x; transformed.z += uWave * x * x * sin(uTime * 2.6 - x * 4.5 + ph) - uDroop * x * x; transformed.y += uWave * 1.6 * x * x * sin(uTime * 1.9 - x * 3.4 + ph * 1.3); }\n#endif'); }; train.customProgramCacheKey = () => 'dev-bird-train';
    const ribbon = new THREE.PlaneGeometry(1, 1, 14, 2).translate(0.5, 0, 0); this.trash.push(ribbon); this.tail = many(this.trunk, L.tail, train, P ? vane : ribbon); this.tail.instanceMatrix.setUsage(THREE.DynamicDrawUsage); for (let i = 0; i < L.tail; i++) { const t = i / (L.tail - 1) * 2 - 1; c.set(0xffffff); L.tailTint?.(t, c); this.tail.setColorAt(i, c.multiplyScalar(0.88 + 0.2 * jig(i))); }

    // the legs: a feathered thigh, a scaled shank with thick joints, four toes that end in curved claws
    const scales = keep(scaleTexture()), scaly = mat(L.legHue, 0.6, 0.15); scaly.map = scales; scaly.bumpMap = scales; scaly.bumpScale = 1.5; const claw = mat(L.claw, 0.32, 0.5), fur = mat(L.trousers, 0.95), sh = L.shank, tube = (rows2: number, line: (t: number, o: THREE.Vector3) => number, tile: number): THREE.BufferGeometry => { const p = new THREE.Vector3(), q = new THREE.Vector3(), x = new THREE.Vector3(1, 0, 0), y = new THREE.Vector3(); return skin(rows2, 12, (t, a, o) => { const r = line(t, p); line(Math.min(1, t + 0.02), q); line(Math.max(0, t - 0.02), o); q.sub(o).normalize(); y.crossVectors(q, x).normalize(); o.copy(p).addScaledVector(x, Math.cos(a * 6.2832) * r).addScaledVector(y, Math.sin(a * 6.2832) * r); }, tile); };
    for (const side of [-1, 1]) {
      const thigh = add(this.group, new THREE.CylinderGeometry(L.trouser * 0.92, L.booted ? sh * 1.3 : sh * 1.5, 1, 18).translate(0, -0.5, 0), fur), shin = add(this.group, tube(20, (t, o) => { o.set(0, -t, 0); return sh * (1 + 0.45 * Math.exp(-((t / 0.08) ** 2)) + 0.4 * Math.exp(-(((t - 1) / 0.09) ** 2))); }, 5), L.booted ? fur : scaly), foot = new THREE.Group(); this.group.add(foot); this.parts.push(foot);
      const clothe = (on: THREE.Object3D, n: number, top: number, low: number, hue: number, long: number): void => { const o = many(on, n * 16, fluffy); for (let r = 0; r < n; r++) for (let i = 0; i < 16; i++) { const t = 1 - r / (n - 1), w = (i + (r % 2) * 0.5) / 16 * 6.2832, R = lerp(top, low, t); out.set(Math.cos(w), 0, Math.sin(w)); at.set(out.x * R * 0.95, -t * (L.booted ? 0.9 : 0.74), out.z * R * 0.95); way.set(out.x * 0.12, -1, out.z * 0.12); o.setMatrixAt(r * 16 + i, this.lay(at, way, out, long, L.booted ? 0.055 : lerp(0.05, 0.024, t))); o.setColorAt(r * 16 + i, c.set(hue).multiplyScalar(shade(r * 16 + i))); } };
      clothe(thigh, 9, L.trouser, sh * 1.5, L.trousers, L.booted ? 0.46 : 0.32); if (L.booted) clothe(shin, 8, sh * 1.35, sh * 1.1, L.trousers, 0.3);
      const toes: THREE.BufferGeometry[] = [], nails: THREE.BufferGeometry[] = [], front = L.web ? 0.15 : L.booted ? 0.125 : L.talon > 0.9 ? 0.12 : 0.13, fat = sh * (L.booted ? 0.72 : 0.82);
      L.toes.forEach((turn, n) => { const back = Math.abs(turn) > 2 && L.toes === SONG, long = front * (n === 0 ? 1.12 : back ? 0.5 : 0.95), spin = turn * -1, k2 = L.talon * 0.045; toes.push(tube(18, (t, o) => { o.set(0, fat * (0.8 + 0.9 * (1 - t) ** 2 + 0.35 * Math.sin(t * Math.PI)), -t * long); return fat * lerp(1.05, 0.62, t) * (1 + 0.13 * Math.cos(t * 3 * 6.2832)); }, 4).rotateY(spin)); nails.push(tube(12, (t, o) => { const a = t * 1.5; o.set(0, fat * 0.95 + k2 * (0.75 * Math.sin(a * 1.15) - 1.05 * t * t), -long + fat * 0.3 - Math.sin(a) * k2 * 1.1); return fat * 0.62 * (1 - t) ** 0.75 + 0.0004; }, 1).rotateY(spin)); });
      if (L.web) toes.push(skin(6, 16, (t, a, o) => { const w = lerp(0.62, -0.62, a), r = front * (1 - 0.2 * Math.sin(Math.abs(a - 0.5) * 6.2832) ** 2) * t; o.set(-Math.sin(w) * r, fat * (0.35 + 0.4 * (1 - t)), -Math.cos(w) * r); }, 2));
      const skinOf = L.booted && L.disc ? fur : scaly; for (const [gs, m] of [[toes, skinOf], [nails, claw]] as const) { add(foot, mergeGeometries(gs)!, m === scaly ? Object.assign(keep(scaly.clone()), { side: THREE.DoubleSide }) : m); for (const g of gs) g.dispose(); }
      this.legs.push({ side, thigh, shin, foot });
    }
    this.wings.bird({ kind: L.wings, tint: L.tint, x: L.girth * 0.66, y: L.long * 0.24, z: L.girth * 0.56, shut: L.long * 0.92 }); this.due = this.time + 2;
  }

  hide(): void { this.flames.visible = false; this.wings.hide(); }

  update(dt: number, w: Flight): void {
    const L = this.look; if (!L) return; this.time += dt; const t = this.time, air = w.flying ? 1 : 0, P = w.prone, stand = 1 - P, big = this.big;
    // now and then on the ground: the peacock opens its train, the others stretch
    if (w.air || w.along > 0.3) { this.due = Math.max(this.due, t + 4); } const since = t - this.due, lasts = L.display ? 8 : 0, want = L.display && since > 0 && since < lasts ? 1 : 0; if (since > lasts) this.due = t + 7; this.show += (want - this.show) * (1 - Math.exp(-2.4 * dt));
    if (t > this.blink + 0.16) this.blink = t + 1.5 + 4 * Math.random(); const shut = Math.max(0, 1 - Math.abs(t - this.blink - 0.08) / 0.08); for (const o of this.lids) o.rotation.x = shut * 1.15;
    const lean = lerp(L.lean - 0.16 * this.show, 0.08, P) * (1 - 0.25 * w.low), up = this.a.set(0, Math.cos(lean), Math.sin(lean)).clone(), ahead = this.b.set(0, Math.sin(lean), -Math.cos(lean)).clone(), N = L.reach, nod = 0.02 * Math.sin(t * 1.7) + 0.05 * w.stride * Math.sin(w.phase * 2), breath = 1 + 0.008 * Math.sin(t * 2.1);
    const root = new THREE.Vector3(0, L.long * 0.47, -L.girth * 0.04), far = root.clone().add(new THREE.Vector3(0, N * 0.98, 0.02)), high = root.clone().addScaledVector(up, N * 0.84 * (1 - 0.35 * w.low)).addScaledVector(ahead, N * (0.2 + nod)), head = high.lerp(far, smooth(P));
    this.curve.v0.copy(root); this.curve.v1.copy(root).add(this.p.set(0, N * 0.42, 0)); this.curve.v2.copy(head).addScaledVector(up, -N * 0.46 * stand).addScaledVector(ahead, -N * 0.16 * stand).add(this.p.set(0, -N * 0.4 * P, 0)); this.curve.v3.copy(head);
    // the eyes of the player are the eyes of the bird
    this.trunk.rotation.set(-lean, 0, 0); this.trunk.scale.set(big * breath, big, big * breath); const place = this.p.copy(head).multiplyScalar(big).applyEuler(this.trunk.rotation); this.trunk.position.set(-place.x, 1.68 - place.y, -place.z); this.skull.position.copy(head); this.skull.rotation.set(lean + w.tilt * 0.96, 0, 0); if (stand > 0.5 && !w.eyes) { this.skull.rotation.y = 0.35 * smooth(Math.sin(t * 0.7) * 3 - 1.4) - 0.35 * smooth(-Math.sin(t * 0.7) * 3 - 1.4); this.skull.rotation.order = 'XYZ'; } this.skull.visible = !w.eyes; const from = w.eyes ? 0.45 : 1.01;
    // neck
    const at = this.a, T = this.b, B = new THREE.Vector3(), skinAt = this.neckSkin!.geometry.attributes.position as THREE.BufferAttribute, norm = this.neckSkin!.geometry.attributes.normal as THREE.BufferAttribute, way = new THREE.Vector3(), side = new THREE.Vector3(1, 0, 0), frame = (s: number): number => { this.curve.getPoint(s, at); this.curve.getTangent(s, T); B.set(0, -T.z, T.y); return this.neckWide(s); };
    for (let r = 0; r <= RINGS; r++) { const s = r / RINGS, R = frame(s) * (s > from ? 0 : 0.94); for (let i = 0; i <= SEG; i++) { const v = i / SEG * 6.2832; this.n.copy(side).multiplyScalar(Math.cos(v)).addScaledVector(B, Math.sin(v)); norm.setXYZ(r * (SEG + 1) + i, -this.n.x, -this.n.y, -this.n.z); this.n.multiplyScalar(R).add(at); skinAt.setXYZ(r * (SEG + 1) + i, this.n.x, this.n.y, this.n.z); } }
    skinAt.needsUpdate = norm.needsUpdate = true; const step = N / this.rows, long = Math.max(step * 3.2, L.thin * 1.1 + 0.03) * L.hackle ** 0.5;
    for (let r = 0; r < this.rows; r++) { const s = (r + 0.9) / this.rows, R = frame(s) * 0.97, off = s > from; for (let i = 0; i < ROUND; i++) { const n = r * ROUND + i, slip = (jig(n + 11) - 0.5) * step * 0.9; if (off) { this.neckCoat!.setMatrixAt(n, this.none); continue; } const v = (i + (r % 2) * 0.5) / ROUND * 6.2832; this.n.copy(side).multiplyScalar(Math.cos(v)).addScaledVector(B, Math.sin(v)); way.copy(T).negate().addScaledVector(this.n, 0.12 + 0.08 * jig(n)).addScaledVector(side, 0.12 * (jig(n + 4) - 0.5)); this.p.copy(at).addScaledVector(this.n, R).addScaledVector(T, slip); this.neckCoat!.setMatrixAt(n, this.lay(this.p, way, this.n, long * (0.9 + 0.25 * jig(n + 1)), Math.max(0.026, R * 0.72))); } }
    this.neckCoat!.instanceMatrix.needsUpdate = true;
    // tail: closed on the ground and held off it, spread a little in the air; the open train of the peacock stands up behind
    const o = this.show, trail = L.tailLong > 1, lift = lerp(trail ? 0.5 : 0.12, 0.02, P), fan = lerp(L.fan * (0.35 + 0.65 * Math.max(P, air * 0.6)), 1.75, o); this.wave.uTime.value = t; this.wave.uWave.value = L.wave * (0.35 + 0.65 * Math.max(P, air * 0.5)) * (1 - o); this.wave.uDroop.value = trail ? 0.1 * stand * (1 - o) : 0;
    for (let i = 0; i < L.tail; i++) { const f = i / (L.tail - 1) * 2 - 1, spot = (i * 0.618034) % 1, row = L.display ? spot * 3 : i % 2, len = L.tailLong * (L.display ? 1 - 0.55 * spot : trail ? 1 - 0.45 * Math.abs(f) : 1 - 0.12 * Math.abs(f)), turn = f * fan, rise = lift + o * (2.12 - L.lean + 0.95) - row * 0.03; this.n.set(Math.sin(turn), -Math.cos(turn) * Math.cos(rise), Math.cos(turn) * Math.sin(rise)); this.p.set(f * 0.045, -L.long * 0.45 + 0.02, L.girth * 0.12 + row * 0.012); this.tail!.setMatrixAt(i, this.lay(this.p, this.n, this.a.set(0, Math.sin(rise), Math.cos(rise)), len, L.tailWide * (0.9 + 0.1 * Math.cos(f)))); }
    this.tail!.instanceMatrix.needsUpdate = true;
    // legs: from the hips to the feet of the walk on the ground, drawn back under the tail in the air
    for (const g of this.legs) {
      const hip = new THREE.Vector3(g.side * L.girth * 0.45, -L.long * 0.08, -L.girth * 0.35).multiplyScalar(big).applyEuler(this.trunk.rotation).add(this.trunk.position), walk = w.feet[g.side > 0 ? 1 : 0]!, down = new THREE.Vector3(g.side * L.girth * 0.5 * big, Math.max(0.01, walk.y - 0.085), hip.z + walk.z * 0.95 - 0.08 * big), back = new THREE.Vector3(g.side * L.girth * 0.35, -L.long * 0.08 - L.leg * 0.95, -L.girth * 0.7).multiplyScalar(big).applyEuler(this.trunk.rotation).add(this.trunk.position), tuck = smooth(Math.max(P, air * 0.75)), reach = hip.distanceTo(down), end = down.lerp(back, tuck);
      const A = reach * (L.leg > 0.5 ? 0.47 : 0.56) + 0.02, D = Math.min(hip.distanceTo(end), 2.4), S2 = Math.max(D * 0.56, D - A * 0.97), cosA = Math.min(1, Math.max(-1, (A * A + D * D - S2 * S2) / (2 * A * D))), dir = end.clone().sub(hip).normalize(), bend = new THREE.Vector3(0, -dir.z, dir.y).multiplyScalar(-1); if (bend.z < 0) bend.negate(); const knee = hip.clone().addScaledVector(dir, A * cosA).addScaledVector(bend, A * Math.sqrt(1 - cosA * cosA));
      const span = (o2: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3): void => { const d = b.clone().sub(a), l = d.length() || 1; o2.position.copy(a); o2.quaternion.setFromUnitVectors(this.n.set(0, -1, 0), d.divideScalar(l)); o2.scale.set(big, l, big); }; span(g.thigh, hip, knee); span(g.shin, knee, end); g.foot.position.copy(end); g.foot.rotation.set(lerp(0, -1.5, Math.max(P, air * 0.6)), -g.side * 0.14, 0); g.foot.scale.setScalar(big);
    }
    this.wings.update(dt, w.flying, w.air, w.up, w.along, w.k, w.eyes, w.at, w.seen, P);
    if (L.fire) this.burn(dt, w); else this.flames.visible = false;
  }

  /** the Phoenix: tongues of fire off the wings, the tail and the crest, and the whole plumage flickering */
  private burn(dt: number, w: Flight): void {
    const flick = 1 + 0.16 * Math.sin(this.time * 11) * Math.sin(this.time * 7.3) + 0.1 * Math.sin(this.time * 23), k = w.k; for (const g of this.glowing) g.m.emissiveIntensity = g.glow * flick; this.flames.visible = w.seen; if (!w.seen) return;
    this.trunk.updateWorldMatrix(true, false); const spawn = Math.min(6, Math.floor(dt * 150 + Math.random()));
    for (let n = 0; n < spawn; n++) {
      const r = Math.random(), e = this.embers[this.next]!; this.next = (this.next + 1) % FLAMES;
      if (r < 0.62) { if (!this.wings.edge(Math.random() < 0.5 ? -1 : 1, Math.random(), this.p)) continue; } else if (r < 0.92) { const q = Math.random(); this.p.set((Math.random() - 0.5) * 0.7 * q, -0.35 - 2.3 * q, 0.1); } else this.p.set((Math.random() - 0.5) * 0.2, 0.1 - 0.4 * Math.random(), 0.2);
      this.p.applyMatrix4(this.trunk.matrixWorld); Object.assign(e, { x: this.p.x, y: this.p.y, z: this.p.z, vx: (Math.random() - 0.5) * 0.5 * k, vy: (0.35 + 0.7 * Math.random()) * k, vz: (Math.random() - 0.5) * 0.5 * k, r: (0.05 + 0.12 * Math.random() ** 2) * k * Math.min(2, this.wings.choice.size), age: 0, life: 0.45 + 0.6 * Math.random() });
    }
    this.embers.forEach((e, i) => { if (e.age >= e.life) { this.flames.setMatrixAt(i, this.none); return; } e.age += dt; const u = Math.min(1, e.age / e.life); e.x += e.vx * dt; e.y += e.vy * dt * (1 + u); e.z += e.vz * dt; const r = e.r * (0.5 + 0.9 * Math.sin(Math.min(1, u * 1.15) * Math.PI)); this.flames.setMatrixAt(i, this.m.compose(this.p.set(e.x, e.y, e.z), this.q.copy(w.camera.quaternion), this.s.set(r * (1 - 0.35 * u), r * (1 + 0.6 * u), r))); this.col.setRGB(1 - 0.35 * u ** 3, 0.66 * (1 - u) ** 1.3 + 0.05, 0.2 * (1 - u) ** 4 + 0.005); this.flames.setColorAt(i, this.col); });
    this.flames.instanceMatrix.needsUpdate = true; this.flames.instanceColor!.needsUpdate = true;
  }
}
