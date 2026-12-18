import * as THREE from 'three';
import { GeoBuilder, lathe, type V3 } from '../core/Geo';
import type { CluePack, PackId, PuzzlePack } from '../packs/schema';
import { packAt, eraSlot } from '../packs/registry';
import { BOARD, INK, Inscriptions, PAPER, SERIF, vertical } from './Inscriptions';
import { PlayerName } from './PlayerName';

/**
 * Builders for the things a stage is made of: the stands that hold clues and the four kinds of machine. Local space: standing on y = 0,
 * facing +z. Fixed parts are merged per material; everything that moves is a small group of its own turning about its hook or axle.
 */
export type PropMats = Record<string, THREE.Material>;

export interface ClueProp { root: THREE.Group; /** where the eye goes */ aim: THREE.Vector3; /** the part that swings or floats */ mover: THREE.Object3D; kind: CluePack['prop'] }

const add = (parent: THREE.Object3D, b: GeoBuilder, mats: PropMats, shadows = true): void => { const g = b.toGroup(mats, shadows); b.dispose(); while (g.children.length) parent.add(g.children[0]); };
const pivot = (parent: THREE.Object3D, at: V3, fill: (b: GeoBuilder) => void, mats: PropMats): THREE.Group => { const o = new THREE.Group(); o.position.set(...at); const b = new GeoBuilder(); fill(b); add(o, b, mats, false); parent.add(o); return o; };

/** house-shaped votive plaque */
function emaShape(w: number, h: number): THREE.ExtrudeGeometry {
  const s = new THREE.Shape(); s.moveTo(-w / 2, -h / 2); s.lineTo(w / 2, -h / 2); s.lineTo(w / 2, h / 2); s.lineTo(0, h / 2 + w * 0.2); s.lineTo(-w / 2, h / 2); s.closePath();
  return new THREE.ExtrudeGeometry(s, { depth: 0.014, bevelEnabled: false });
}

/** the sacred jewel: an onion drop */
export function relicPiece(b: GeoBuilder, kind: string, at: V3 = [0, 0, 0]): void {
  const [x, y, z] = at;
  if (kind === '玉') b.add('jewel', lathe([[0, -0.1], [0.06, -0.085], [0.1, -0.03], [0.095, 0.025], [0.055, 0.075], [0.02, 0.115], [0, 0.15]], 28), at);
  else if (kind === '鍵') {
    b.add('bronze', new THREE.TorusGeometry(0.05, 0.014, 10, 28), [x, y + 0.12, z]); b.add('bronze', new THREE.CylinderGeometry(0.012, 0.012, 0.2, 12), [x, y - 0.02, z]);
    b.box('bronze', 0.07, 0.02, 0.02, [x + 0.035, y - 0.11, z], [0, 0, 0], 0.004); b.box('bronze', 0.02, 0.05, 0.02, [x + 0.06, y - 0.09, z], [0, 0, 0], 0.004); b.box('bronze', 0.045, 0.018, 0.018, [x + 0.022, y - 0.065, z], [0, 0, 0], 0.004);
  } else {
    b.add('paper', new THREE.CylinderGeometry(0.042, 0.042, 0.2, 24), at, [0, 0, 1.25]); b.add('cloth', new THREE.CylinderGeometry(0.0445, 0.0445, 0.05, 24), at, [0, 0, 1.25]);
    b.add('black', new THREE.CylinderGeometry(0.018, 0.018, 0.27, 14), at, [0, 0, 1.25]);
  }
}

/** the relics float above the ferns */
export const RELIC_Y = 1.48;
const RELIC_BY_MARK = (mark: string): string => [...'玉鍵巻'].find((c) => mark.includes(c)) ?? '玉';

export function buildClue(c: CluePack, ins: Inscriptions, mats: PropMats): ClueProp {
  const root = new THREE.Group(), b = new GeoBuilder();
  let mover: THREE.Object3D, aim: THREE.Vector3;
  if (c.prop === 'ema') {
    for (const x of [-0.46, 0.46]) b.box('verm', 0.075, 1.75, 0.075, [x, 0.58, 0], [0, 0, 0], 0.01);
    b.box('verm', 1.12, 0.06, 0.05, [0, 1.24, 0], [0, 0, 0], 0.01); b.box('verm', 0.9, 0.05, 0.045, [0, 0.62, 0], [0, 0, 0], 0.01);
    for (const s of [-1, 1]) { b.box('roof', 1.34, 0.035, 0.28, [0, 1.49, s * 0.115], [s * 0.5, 0, 0], 0.01); b.box('black', 0.05, 0.05, 0.05, [s * 0.585, 1.24, 0], [0, 0, 0], 0.008); }
    b.box('black', 1.38, 0.05, 0.06, [0, 1.56, 0], [0, 0, 0], 0.012);
    for (const [x, r] of [[-0.3, 0.03], [0.31, -0.04]] as const) { b.add('board', emaShape(0.2, 0.12), [x, 1.04, 0.035], [0, 0, r]); b.box('cloth', 0.008, 0.11, 0.008, [x, 1.17, 0.042], [0, 0, 0], 0.002); }
    mover = pivot(root, [0, 1.215, 0.05], (m) => {
      m.add('board', emaShape(0.36, 0.23), [0, -0.27, -0.016]); m.box('cloth', 0.01, 0.1, 0.01, [0, -0.06, 0], [0, 0, 0], 0.002);
      m.add('ink', ins.plate(c.id, 0.34, 0.21, 270, 168, (g) => {
        g.fillStyle = BOARD; g.fillRect(0, 0, 270, 168);
        for (let i = 0; i < 14; i++) { g.fillStyle = `rgba(120,80,40,${0.05 + (i % 3) * 0.03})`; g.fillRect(0, i * 12 + (i % 2) * 3, 270, 2); }
        // a running white fox, and the sign it carries
        g.fillStyle = '#f3ede0'; g.strokeStyle = INK; g.lineWidth = 2.5;
        g.beginPath(); g.moveTo(44, 112); g.quadraticCurveTo(22, 66, 56, 40); g.quadraticCurveTo(52, 78, 78, 86); g.quadraticCurveTo(112, 70, 138, 78); g.lineTo(146, 54); g.lineTo(158, 68); g.lineTo(168, 54); g.lineTo(172, 78); g.lineTo(194, 92); g.lineTo(168, 102); g.quadraticCurveTo(160, 118, 154, 140); g.lineTo(144, 140); g.lineTo(140, 116); g.quadraticCurveTo(112, 122, 92, 116); g.lineTo(84, 140); g.lineTo(74, 140); g.lineTo(72, 112); g.closePath(); g.fill(); g.stroke();
        g.fillStyle = INK; g.beginPath(); g.arc(172, 86, 2.6, 0, 7); g.fill();
        g.fillStyle = '#b3301c'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 62px ${SERIF}`; g.fillText([...c.mark].pop()!, 228, 78);
        g.fillStyle = INK; g.font = `600 17px ${SERIF}`; g.fillText('奉納', 228, 138);
      }), [0, -0.27, 0.003]);
    }, mats);
    aim = new THREE.Vector3(0, 0.95, 0.06);
  } else if (c.prop === 'scroll') {
    b.add('wood', new THREE.CylinderGeometry(0.045, 0.055, 2.5, 16), [-0.24, 0.85, 0]); b.box('wood', 0.62, 0.05, 0.05, [0, 1.92, 0], [0, 0, 0], 0.01);
    for (const s of [-1, 1]) b.box('roof', 0.8, 0.04, 0.26, [0, 2.1, s * 0.1], [s * 0.6, 0, 0], 0.01);
    mover = pivot(root, [0.06, 1.89, 0.02], (m) => {
      m.add('black', new THREE.CylinderGeometry(0.013, 0.013, 0.4, 12), [0, -0.04, 0], [0, 0, Math.PI / 2]); m.add('black', new THREE.CylinderGeometry(0.018, 0.018, 0.4, 12), [0, -0.96, 0], [0, 0, Math.PI / 2]);
      m.add('ink', ins.plate(c.id, 0.34, 0.9, 140, 370, (g) => {
        g.fillStyle = '#5c6b58'; g.fillRect(0, 0, 140, 370); g.fillStyle = PAPER; g.fillRect(12, 30, 116, 310);
        vertical(g, c.text.ja.replace(/[「」。]/g, ''), 100, 62, 25, 10);
        g.fillStyle = '#b3301c'; g.fillRect(24, 300, 22, 22);
      }), [0, -0.5, 0.004]);
    }, mats);
    aim = new THREE.Vector3(0.06, 1.42, 0.04);
  } else if (c.prop === 'letter') {
    b.add('iron', new THREE.CylinderGeometry(0.028, 0.036, 1.5, 16), [0, 0.35, 0]); b.add('iron', new THREE.CylinderGeometry(0.17, 0.2, 0.06, 24), [0, 0.02, 0]); b.add('bronze', new THREE.SphereGeometry(0.045, 18, 12), [0, 1.12, 0]);
    mover = new THREE.Group(); mover.position.set(0, 1.22, 0.03); mover.rotation.x = -0.75;
    const m = new GeoBuilder();
    m.add('ink', ins.plate(c.id, 0.44, 0.3, 270, 184, (g) => {
      g.fillStyle = PAPER; g.fillRect(0, 0, 270, 184); g.strokeStyle = '#8d2f20'; g.lineWidth = 3; g.strokeRect(8, 8, 254, 168);
      g.fillStyle = '#8d2f20'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 24px ${SERIF}`; g.fillText(c.title.ja, 135, 34);
      g.fillStyle = INK; g.font = `700 58px ${SERIF}`; g.fillText(c.mark, 135, 96); g.font = `500 14px ${SERIF}`; g.fillText('京都 ― 稲荷', 135, 150);
    }), [0, 0, 0.012]);
    m.box('wood', 0.54, 0.4, 0.022, [0, 0, 0], [0, 0, 0], 0.006); m.box('bronze', 0.5, 0.018, 0.035, [0, -0.185, 0.014], [0, 0, 0], 0.004);
    add(mover, m, mats); root.add(mover);
    aim = new THREE.Vector3(0, 1.22, 0.05);
  } else {
    b.box('stone', 0.66, 0.5, 0.6, [0, 0, 0], [0.04, 0.2, -0.05], 0.05); b.box('stone', 0.36, 1.0, 0.34, [0.01, 0.6, 0], [0.02, 0.3, -0.035], 0.04); b.box('stone', 0.5, 0.11, 0.46, [0.03, 1.12, 0], [0.04, 0.3, -0.04], 0.03);
    mover = pivot(root, [0.03, RELIC_Y, 0], (m) => relicPiece(m, RELIC_BY_MARK(c.mark)), mats);
    mover.scale.setScalar(1.35);
    aim = new THREE.Vector3(0.03, RELIC_Y, 0);
  }
  add(root, b, mats);
  return { root, aim, mover, kind: c.prop };
}

// ====================== machines ======================
export interface Machine {
  root: THREE.Group;
  /** local points to look at, one per part that can be used */
  aims: THREE.Vector3[];
  /** half extents of what stands in the way of the player */
  foot: [number, number];
  /** height of the foxfire above it */
  top: number;
  /** moves towards `state` (see StageLogic.state); `run` 0..1 while the machine works after it has been solved */
  update(dt: number, state: readonly number[], run: number): void;
  /** one part was used */
  poke(part: number): void;
  reset(): void;
  /** the machine makes a sound of its own (the telegraph): a long one or a short one */
  onSound?: (long: boolean) => void;
  /** textures and materials the machine made itself */
  dispose?(): void;
}

/** round clock face with two hands, for the top of a cabinet */
function clockFace(root: THREE.Object3D, b: GeoBuilder, mats: PropMats, y: number, z: number, r: number): [THREE.Group, THREE.Group] {
  b.add('bronze', new THREE.TorusGeometry(r, 0.028, 12, 48), [0, y, z]); b.add('paper', new THREE.CylinderGeometry(r, r, 0.03, 48), [0, y, z - 0.012], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; b.box('black', 0.014, i % 3 ? 0.035 : 0.06, 0.008, [Math.sin(a) * r * 0.84, y + Math.cos(a) * r * 0.84, z + 0.008], [0, 0, -a], 0.002); }
  const hand = (len: number, w: number, dz: number): THREE.Group => pivot(root, [0, y, z + dz], (m) => { m.box('black', w, len, 0.008, [0, len * 0.4, 0], [0, 0, 0], 0.002); m.add('bronze', new THREE.CylinderGeometry(0.022, 0.022, 0.014, 18), [0, 0, 0.004], [Math.PI / 2, 0, 0]); }, mats);
  return [hand(r * 0.52, 0.024, 0.018), hand(r * 0.78, 0.015, 0.03)];
}

function buildDials(p: Extract<PuzzlePack, { kind: 'dials' }>, iron: boolean, ins: Inscriptions, mats: PropMats): Machine {
  const root = new THREE.Group(), b = new GeoBuilder(), n = p.options.length, D = p.answer.length, pre = [...p.prefix], slots = D + pre.length;
  const W = 0.2, gap = 0.035, faceH = n <= 5 ? 0.2 : 0.125, ap = faceH / (2 * Math.tan(Math.PI / n)), R = ap / Math.cos(Math.PI / n), cy = 1.18, zf = 0.23, total = slots * W + (slots - 1) * gap, hw = Math.max(0.52, total / 2 + 0.16);
  const body = iron ? 'iron' : 'wood', trim = iron ? 'bronze' : 'verm', x0 = -total / 2 + W / 2;
  b.box('stone', hw * 2 + 0.3, 0.7, 0.82, [0, -0.05, 0], [0, 0, 0], 0.04); b.box('stone', hw * 2 + 0.12, 0.16, 0.64, [0, 0.36, 0], [0, 0, 0], 0.03);
  // cabinet with an open window; the drums turn behind it
  b.box(body, hw * 2, 0.5, 0.48, [0, 0.68, 0], [0, 0, 0], 0.015); b.box(body, hw * 2, 0.16, 0.48, [0, 1.5, 0], [0, 0, 0], 0.015); b.box(body, hw * 2, 0.6, 0.06, [0, 1.17, -0.21], [0, 0, 0], 0.01);
  const side = hw - (total / 2 + 0.02); for (const s of [-1, 1]) b.box(body, side, 0.62, 0.48, [s * (hw - side / 2), 1.17, 0], [0, 0, 0], 0.01);
  for (const s of [-1, 1]) { b.box(trim, total + 0.1, 0.045, 0.04, [0, cy + s * (faceH / 2 + 0.075), zf + 0.015], [0, 0, 0], 0.008); b.box(trim, 0.045, faceH + 0.2, 0.04, [s * (total / 2 + 0.035), cy, zf + 0.015], [0, 0, 0], 0.008); }
  for (const s of [-1, 1]) b.box('black', total + 0.04, 0.22 - faceH / 2, 0.02, [0, cy + s * (0.2 + (0.1 - faceH / 2) / 2 + 0.01), zf - 0.03], [0, 0, 0], 0.004);
  let hands: THREE.Group[], top: number;
  if (iron) {
    b.add('iron', new THREE.CylinderGeometry(0.4, 0.4, 0.26, 48), [0, 1.94, 0], [Math.PI / 2, 0, 0]); for (const s of [-1, 1]) b.add('bronze', new THREE.SphereGeometry(0.05, 20, 14), [s * (hw - 0.08), 1.62, 0.1]);
    b.add('iron', new THREE.CylinderGeometry(0.012, 0.012, 0.7, 10), [0, 2.64, 0]); for (const y of [2.6, 2.78]) b.box('iron', 0.5, 0.025, 0.025, [0, y, 0], [0, 0, 0], 0.005);
    for (const y of [2.6, 2.78]) for (const x of [-0.22, 0.22]) b.add('paper', new THREE.CylinderGeometry(0.022, 0.03, 0.06, 12), [x, y + 0.04, 0]);                  // telegraph insulators
    hands = clockFace(root, b, mats, 1.94, 0.145, 0.34); top = 3.2;
  } else {
    for (const s of [-1, 1]) { b.box('roof', hw * 2 + 0.5, 0.07, 0.66, [0, 2.2, s * 0.26], [s * 0.62, 0, 0], 0.02); b.box('verm', 0.07, 0.62, 0.07, [s * (hw - 0.06), 1.84, 0.16], [0, 0, 0], 0.01); b.box('verm', 0.07, 0.62, 0.07, [s * (hw - 0.06), 1.84, -0.16], [0, 0, 0], 0.01); b.box('black', 0.05, 0.56, 0.05, [s * (hw + 0.2), 2.5, 0], [0, 0, s * 0.5], 0.01); }
    b.box('black', hw * 2 + 0.56, 0.09, 0.12, [0, 2.43, 0], [0, 0, 0], 0.02); b.box('verm', hw * 2, 0.06, 0.4, [0, 1.61, 0], [0, 0, 0], 0.01);
    hands = clockFace(root, b, mats, 1.86, 0.17, 0.21); top = 2.95;
  }
  pre.forEach((c, i) => b.add('ink', ins.sign(c, W - 0.01, faceH), [x0 + i * (W + gap), cy, zf - 0.02]));
  const aims: THREE.Vector3[] = [], step = (Math.PI * 2) / n, drums = p.answer.map((_, i) => {
    const x = x0 + (i + pre.length) * (W + gap); aims.push(new THREE.Vector3(x, cy, zf));
    return pivot(root, [x, cy, zf - 0.02 - ap], (m) => {
      m.add(iron ? 'bronze' : 'wood', new THREE.CylinderGeometry(R, R, W, n, 1, false, Math.PI / n).rotateZ(Math.PI / 2), [0, 0, 0], [0, 0, 0]);
      p.options.forEach((o, k) => { const a = k * step; m.add('ink', ins.sign(o, W - 0.012, faceH * 0.96), [0, Math.sin(a) * (ap + 0.004), Math.cos(a) * (ap + 0.004)], [-a, 0, 0]); });
    }, mats);
  });
  add(root, b, mats);
  const turn = p.start.map((v) => v), seen = p.start.map((v) => v); let spin = 0;
  return {
    root, aims, foot: [hw + 0.15, 0.42], top,
    poke: () => { /* the drum turns towards its new face by itself */ },
    reset: () => { p.start.forEach((v, i) => { turn[i] = seen[i] = v; }); spin = 0; },
    update: (dt, state, run) => {
      for (let i = 0; i < D; i++) {
        const want = state[i] ?? seen[i] % n; while (((seen[i] % n) + n) % n !== want) seen[i]++;              // always onward, never back through the faces
        turn[i] += (seen[i] - turn[i]) * Math.min(1, dt * 9);
        drums[i].rotation.x = turn[i] * step;
      }
      spin += dt * (0.02 + run * run * 26);
      hands[0].rotation.z = -spin / 12; hands[1].rotation.z = -spin;
    },
  };
}

/** round suzu bell hanging from y = 0 */
function suzu(m: GeoBuilder, r: number, drop: number): void {
  m.add('cloth', new THREE.CylinderGeometry(0.016, 0.016, drop, 10), [0, -drop / 2, 0]);
  m.add('bronze', new THREE.SphereGeometry(r, 30, 22), [0, -drop - r * 0.9, 0]); m.add('bronze', new THREE.TorusGeometry(r * 1.01, r * 0.09, 10, 34), [0, -drop - r * 0.9, 0], [Math.PI / 2, 0, 0]);
  m.box('black', r * 1.5, r * 0.12, r * 0.3, [0, -drop - r * 1.72, r * 0.28], [0.35, 0, 0], 0.004); m.add('bronze', new THREE.TorusGeometry(r * 0.24, r * 0.07, 8, 20), [0, -drop + r * 0.2, 0]);
}
function frame(b: GeoBuilder, half: number, h: number): void {
  for (const s of [-1, 1]) { b.add('verm', new THREE.CylinderGeometry(0.07, 0.08, h + 0.5, 22), [s * half, h / 2 - 0.25, 0]); b.add('black', new THREE.CylinderGeometry(0.1, 0.11, 0.3, 22), [s * half, 0.1, 0]); }
  b.box('verm', half * 2 + 0.5, 0.09, 0.11, [0, h - 0.24, 0], [0, 0, 0], 0.012); b.box('verm', half * 2 + 0.66, 0.1, 0.14, [0, h, 0], [0, 0, 0], 0.015); b.box('black', half * 2 + 0.84, 0.06, 0.22, [0, h + 0.08, 0], [0, 0, 0], 0.015);
}
const swing = (t: number): number => 0.55 * Math.exp(-1.5 * t) * Math.sin(8.5 * t);

function buildBells(p: Extract<PuzzlePack, { kind: 'sequence' }>, ins: Inscriptions, mats: PropMats): Machine {
  const root = new THREE.Group(), b = new GeoBuilder(), n = p.options.length, gap = 0.52, half = (n * gap) / 2 + 0.12, h = 2.1, aims: THREE.Vector3[] = [], since = p.options.map(() => 99);
  frame(b, half, h); b.box('wood', half * 2 - 0.1, 0.05, 0.16, [0, 0.72, 0.02], [0, 0, 0], 0.01);
  const bells = p.options.map((o, i) => {
    const x = (i - (n - 1) / 2) * gap; aims.push(new THREE.Vector3(x, 1.4, 0));
    b.add('ink', ins.sign(o, 0.2, 0.2, BOARD), [x, 0.86, 0.1], [-0.2, 0, 0]);
    return pivot(root, [x, h - 0.28, 0], (m) => suzu(m, 0.105, 0.3), mats);
  });
  add(root, b, mats);
  return {
    root, aims, foot: [half + 0.1, 0.14], top: h + 0.75, poke: (i) => { since[i] = 0; }, reset: () => { since.fill(99); },
    update: (dt, _state, run) => { for (let i = 0; i < n; i++) { since[i] += dt; if (run > 0 && since[i] > 0.45 + i * 0.07) since[i] = 0; bells[i].rotation.x = swing(since[i]); } },
  };
}

function buildRing(p: Extract<PuzzlePack, { kind: 'parts' }>, mats: PropMats): Machine {
  const root = new THREE.Group(), b = new GeoBuilder(), n = p.options.length, R = 0.78, cy = 1.42, aims: THREE.Vector3[] = [];
  b.box('stone', 1.5, 0.8, 0.8, [0, 0, 0], [0.02, 0.05, 0.03], 0.07); b.box('stone', 0.96, 0.24, 0.54, [0, 0.46, 0], [0, 0.05, 0.02], 0.04);
  add(root, b, mats);
  const ring = pivot(root, [0, cy, 0], (m) => {
    m.add('bronze', new THREE.TorusGeometry(R, 0.055, 16, 90)); m.add('bronze', new THREE.TorusGeometry(R * 0.8, 0.018, 10, 80));
    for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2; m.box('bronze', 0.02, i % 2 ? 0.05 : 0.09, 0.03, [Math.cos(a) * R * 0.9, Math.sin(a) * R * 0.9, 0], [0, 0, a - Math.PI / 2], 0.004); }
    for (let i = 0; i < n; i++) { const a = Math.PI / 2 + (i - (n - 1) / 2) * -0.95; m.add('iron', new THREE.TorusGeometry(0.15, 0.022, 12, 34), [Math.cos(a) * R * 0.46, Math.sin(a) * R * 0.46, 0]); m.box('iron', 0.026, R * 0.62, 0.026, [Math.cos(a) * R * 0.62, Math.sin(a) * R * 0.62, -0.02], [0, 0, a - Math.PI / 2], 0.004); }
  }, mats);
  const pieces = p.options.map((o, i) => {
    const a = Math.PI / 2 + (i - (n - 1) / 2) * -0.95, at: V3 = [Math.cos(a) * R * 0.46, Math.sin(a) * R * 0.46, 0];
    aims.push(new THREE.Vector3(at[0], cy + at[1], 0)); return pivot(ring, at, (m) => relicPiece(m, o), mats);
  });
  let lean = 0.2, spin = 0; const k = pieces.map(() => 0);
  return {
    root, aims, foot: [0.8, 0.42], top: 2.75, poke: () => { /* the piece grows into its socket from the state */ }, reset: () => { k.fill(0); lean = 0.2; spin = 0; },
    update: (dt, state, run) => {
      for (let i = 0; i < n; i++) { k[i] += ((state[i] ? 1 : 0) - k[i]) * Math.min(1, dt * 6); pieces[i].visible = k[i] > 0.01; pieces[i].scale.setScalar(k[i]); }
      lean += ((run > 0 ? 0 : 0.2) - lean) * Math.min(1, dt * 3); spin += dt * run * run * 5;
      ring.rotation.set(0, spin, lean);
    },
  };
}

function buildPull(mats: PropMats): Machine {
  const root = new THREE.Group(), b = new GeoBuilder(); frame(b, 0.62, 2.5); add(root, b, mats);
  const bell = pivot(root, [0, 2.22, 0], (m) => {
    suzu(m, 0.17, 0.08);
    for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; m.add(i === 0 ? 'cloth' : 'paper', new THREE.CylinderGeometry(0.02, 0.024, 1.15, 10), [Math.cos(a) * 0.02, -1.0, Math.sin(a) * 0.02 + 0.16]); }
    m.add('cloth', new THREE.CylinderGeometry(0.05, 0.035, 0.12, 16), [0, -1.6, 0.16]);
  }, mats);
  let t = 99;
  return { root, aims: [new THREE.Vector3(0, 1.3, 0.16)], foot: [0.72, 0.14], top: 3.2, poke: () => { t = 0; }, reset: () => { t = 99; }, update: (dt, _s, run) => { t += dt; if (run > 0 && t > 1.1) t = 0; bell.rotation.x = swing(t) * 0.5; } };
}

// ---- the fox in the shadow ----
type Pt = [number, number, number?];
/** a fox looking left with its tail held high, in a box 3 wide and 1 high (y down); the pieces are its three thirds. A third number marks a sharp point (the tips of the ears) */
const FOX: Pt[] = [[0.03, 0.5], [0.16, 0.43], [0.31, 0.37], [0.37, 0.27], [0.42, 0.02, 1], [0.6, 0.21], [0.8, 0.01, 1], [0.86, 0.3], [1.0, 0.37], [1.4, 0.41], [1.9, 0.37], [2.2, 0.37], [2.36, 0.2], [2.62, 0.06], [2.88, 0.04], [2.99, 0.14],
  [2.93, 0.3], [2.72, 0.38], [2.52, 0.48], [2.42, 0.62], [2.42, 0.8], [2.43, 0.98], [2.18, 0.99], [2.17, 0.9], [2.12, 0.66], [1.7, 0.6], [1.32, 0.62], [1.3, 0.97], [1.08, 0.99], [1.1, 0.9], [1.1, 0.7], [0.96, 0.66], [0.7, 0.6], [0.45, 0.58], [0.2, 0.56]];
function foxPath(g: CanvasRenderingContext2D): void {
  const n = FOX.length, mid = (a: Pt, b: Pt): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], s = mid(FOX[n - 1], FOX[0]);
  g.beginPath(); g.moveTo(s[0], s[1]);
  for (let i = 0; i < n; i++) { const a = FOX[i], m = mid(a, FOX[(i + 1) % n]); if (a[2]) { g.lineTo(a[0], a[1]); g.lineTo(m[0], m[1]); } else g.quadraticCurveTo(a[0], a[1], m[0], m[1]); }
  g.closePath();
}
/** the i-th third of the fox, centred on the origin of `g`, `size` pixels wide */
function foxChunk(g: CanvasRenderingContext2D, i: number, size: number, fill: string, eye: string, edge = ''): void {
  g.save(); g.beginPath(); g.rect(-size / 2, -size / 2, size, size); g.clip(); g.scale(size, size); g.translate(-(i + 0.5), -0.5);
  foxPath(g); g.fillStyle = fill; g.fill();
  if (edge) { g.lineWidth = 0.02; g.strokeStyle = edge; g.stroke(); }
  if (i === 0) { g.beginPath(); g.arc(0.3, 0.45, 0.024, 0, 7); g.fillStyle = eye; g.fill(); }
  g.restore();
}

const TILE = 0.42, LIGHT_Z = 0.55, SCREEN_Z = -0.65, PIECE_Z = -0.2, MAG = (LIGHT_Z - SCREEN_Z) / (LIGHT_Z - PIECE_Z);   // the lantern stands in front: its light throws each piece, 1.6 times as large, on the paper
function buildTiles(p: Extract<PuzzlePack, { kind: 'tiles' }>, mats: PropMats): Machine {
  const root = new THREE.Group(), b = new GeoBuilder(), n = p.answer.length, aims: THREE.Vector3[] = [], PY = 1.2, SY = 1.62;
  // stone floor, the paper screen in its frame, the table with the three pieces, and the lantern in front
  b.box('stone', 2.5, 0.1, 1.7, [0, 0.05, 0], [0, 0, 0], 0.03);
  for (const s of [-1, 1]) { b.box('verm', 0.09, 2.2, 0.11, [s * 1.24, 1.2, SCREEN_Z], [0, 0, 0], 0.012); b.box('stone', 0.34, 0.07, 0.56, [s * 1.24, 0.135, SCREEN_Z], [0, 0, 0], 0.015); }
  b.box('black', 2.84, 0.08, 0.15, [0, 2.3, SCREEN_Z], [0, 0, 0], 0.015); b.box('verm', 2.5, 0.07, 0.1, [0, 2.2, SCREEN_Z], [0, 0, 0], 0.01); b.box('verm', 2.5, 0.07, 0.1, [0, 0.98, SCREEN_Z], [0, 0, 0], 0.01);
  b.box('wood', 1.5, 0.08, 0.2, [0, 0.79, PIECE_Z], [0, 0, 0], 0.012); for (const s of [-1, 1]) b.box('wood', 0.08, 0.65, 0.12, [s * 0.68, 0.43, PIECE_Z], [0, 0, 0], 0.01);
  b.box('stone', 0.32, 0.12, 0.32, [0, 0.16, LIGHT_Z], [0, 0, 0], 0.02); b.box('glow', 0.26, 0.3, 0.26, [0, 0.5, LIGHT_Z], [0, 0, 0], 0.02);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { b.box('black', 0.035, 0.34, 0.035, [sx * 0.14, 0.5, LIGHT_Z + sz * 0.14], [0, 0, 0], 0.005); b.box('wood', 0.04, 0.2, 0.04, [sx * 0.11, 0.32, LIGHT_Z + sz * 0.11], [0, 0, 0], 0.005); }
  b.box('black', 0.4, 0.05, 0.4, [0, 0.7, LIGHT_Z], [0, 0, 0], 0.01); b.box('roof', 0.26, 0.06, 0.26, [0, 0.76, LIGHT_Z], [0, 0, 0], 0.01);
  // the wooden pieces: flat cut-outs on an axle, each in the picture of its third of the fox
  const T = 192, atlas = document.createElement('canvas'); atlas.width = T * n; atlas.height = T;
  const ag = atlas.getContext('2d')!, wood = new THREE.CanvasTexture(atlas); wood.colorSpace = THREE.SRGBColorSpace; wood.anisotropy = 4;
  for (let i = 0; i < n; i++) {
    ag.save(); ag.translate(T * (i + 0.5), T / 2); foxChunk(ag, i, T * 0.99, '#b98a52', '#2a1a10', '#4a2f19');
    ag.globalCompositeOperation = 'source-atop'; ag.strokeStyle = 'rgba(90,55,25,0.28)'; ag.lineWidth = 1.5;
    for (let k = -T / 2; k < T / 2; k += 7 + (k & 3)) { ag.beginPath(); ag.moveTo(-T / 2, k); ag.bezierCurveTo(-T / 4, k + 4, T / 4, k - 4, T / 2, k + 2); ag.stroke(); }
    ag.restore();
  }
  const pieceMat = new THREE.MeshStandardMaterial({ map: wood, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85 });
  const xs = Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * TILE);
  const pieces = xs.map((x, i) => {
    const z = PIECE_Z + (i % 2) * 0.03;                                                                 // neighbours turn past each other, so they stand a little apart
    b.add('bronze', new THREE.CylinderGeometry(0.012, 0.012, 0.4, 10), [x, 1.0, z - 0.02]); b.add('bronze', new THREE.CylinderGeometry(0.032, 0.032, 0.014, 16), [x, PY, z + 0.012], [Math.PI / 2, 0, 0]);
    aims.push(new THREE.Vector3(x, PY, z));
    const g = new THREE.Group(), geo = new THREE.PlaneGeometry(TILE, TILE), uv = geo.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setX(k, (i + uv.getX(k)) / n);
    g.add(new THREE.Mesh(geo, pieceMat)); g.position.set(x, PY, z); root.add(g); return g;
  });
  add(root, b, mats);
  // the paper: the shadows are painted on it again whenever a piece is turning
  const W = 768, H = 384, sc = document.createElement('canvas'); sc.width = W; sc.height = H;
  const sg = sc.getContext('2d')!, paper = new THREE.CanvasTexture(sc); paper.colorSpace = THREE.SRGBColorSpace; paper.anisotropy = 4;
  const screen = new THREE.MeshStandardMaterial({ map: paper, emissiveMap: paper, emissive: 0xffffff, emissiveIntensity: 0.45, roughness: 0.95, side: THREE.DoubleSide });
  const sheet = new THREE.Mesh(new THREE.PlaneGeometry(2.4, 1.2), screen); sheet.position.set(0, SY, SCREEN_Z - 0.005); root.add(sheet);
  const turn = p.start.map((v) => v), seen = p.start.map((v) => v), px = (W / 2.4) * TILE * MAG;               // pixels of one shadow
  const paint = (): void => {
    const lamp = sg.createRadialGradient(W / 2, H * 1.1, 10, W / 2, H * 0.8, W * 0.62); lamp.addColorStop(0, '#fff1cf'); lamp.addColorStop(0.55, '#f0dba8'); lamp.addColorStop(1, '#cdb27f');
    sg.fillStyle = lamp; sg.fillRect(0, 0, W, H); sg.strokeStyle = 'rgba(105,75,45,0.4)'; sg.lineWidth = 3;
    for (let i = 1; i < 8; i++) { sg.beginPath(); sg.moveTo((W * i) / 8, 0); sg.lineTo((W * i) / 8, H); sg.stroke(); }
    for (let i = 1; i < 4; i++) { sg.beginPath(); sg.moveTo(0, (H * i) / 4); sg.lineTo(W, (H * i) / 4); sg.stroke(); }
    sg.shadowColor = 'rgba(40,26,16,0.55)'; sg.shadowBlur = 9;
    for (let i = 0; i < n; i++) { sg.save(); sg.translate(W / 2 + xs[i] * MAG * (W / 2.4), H / 2); sg.rotate((turn[i] - p.answer[i]) * (Math.PI / 2)); foxChunk(sg, i, px, 'rgba(36,24,16,0.93)', '#f4e3b4'); sg.restore(); }
    sg.shadowBlur = 0; paper.needsUpdate = true;
  };
  const place = (): void => pieces.forEach((g, i) => { g.rotation.z = -(turn[i] - p.answer[i]) * (Math.PI / 2); });
  paint(); place();
  return {
    root, aims, foot: [1.3, 0.92], top: 2.95,
    poke: () => { /* the piece turns towards its new place by itself */ },
    reset: () => { p.start.forEach((v, i) => { turn[i] = seen[i] = v; }); paint(); place(); },
    update: (dt, state, run) => {
      let moving = false;
      for (let i = 0; i < n; i++) {
        const want = state[i] ?? seen[i] % p.turns; while (((seen[i] % p.turns) + p.turns) % p.turns !== want) seen[i]++;                // always onward, like the drums
        const d = seen[i] - turn[i]; if (Math.abs(d) > 0.002) { turn[i] += d * Math.min(1, dt * 9); moving = true; } else turn[i] = seen[i];
      }
      if (moving) { paint(); place(); }
      screen.emissiveIntensity = 0.45 + 0.7 * run;
    },
    dispose: () => { wood.dispose(); paper.dispose(); pieceMat.dispose(); screen.dispose(); },
  };
}

// ---- water for the rice ----
/** a thin round rod from a to c */
function rod(b: GeoBuilder, key: string, a: V3, c: V3, r: number): void {
  const dx = c[0] - a[0], dy = c[1] - a[1], dz = c[2] - a[2];
  b.add(key, new THREE.CylinderGeometry(r, r, Math.hypot(dx, dy, dz), 6).rotateX(Math.PI / 2), [(a[0] + c[0]) / 2, (a[1] + c[1]) / 2, (a[2] + c[2]) / 2], [-Math.atan2(dy, Math.hypot(dx, dz)), Math.atan2(dx, dz), 0]);
}
const DRY = new THREE.Color(0x7a6240), WET = new THREE.Color(0x40382a), STRAW = new THREE.Color(0xb9a255), LEAF = new THREE.Color(0x6fae3c);
function buildSluice(p: Extract<PuzzlePack, { kind: 'sluice' }>, ins: Inscriptions, mats: PropMats): Machine {
  const S = 1.45, outer = new THREE.Group(), root = new THREE.Group(); root.scale.setScalar(S); outer.add(root);                       // built small, shown at 1.45 times
  const b = new GeoBuilder(), n = p.start.length, GX = 0.5, xs = Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * GX), TZ = -0.85, GZ = -0.5, LZ = 0.8, wheel = n - 1;
  // the stream and its trunk, always full; a short branch behind every gate
  b.box('stone', n * GX + 0.5, 0.6, 2.2, [0, -0.2, 0], [0, 0, 0], 0.03); b.box('stone', n * GX + 0.36, 0.16, 0.34, [0, 0.18, TZ], [0, 0, 0], 0.02);
  for (let i = 0; i < n; i++) {
    const x = xs[i], end = i === wheel ? 0.15 : -0.35;
    for (const s of [-1, 1]) { b.box('wood', 0.03, 0.1, end + 0.7, [x + s * 0.12, 0.15, (end - 0.7) / 2], [0, 0, 0], 0.005); b.box('wood', 0.05, 0.9, 0.05, [x + s * 0.21, 0.55, GZ], [0, 0, 0], 0.008); }
    b.box('verm', 0.5, 0.05, 0.06, [x, 0.97, GZ], [0, 0, 0], 0.008);
  }
  // levers, and the cords from each of them to every gate it moves
  p.links.forEach((l, i) => {
    const x = xs[i]; b.box('stone', 0.22, 0.3, 0.22, [x, 0.25, LZ], [0, 0, 0], 0.02); b.add('ink', ins.sign(String(i + 1), 0.15, 0.15), [x, 0.27, LZ + 0.113]);
    for (const g of l) rod(b, 'cloth', [x, 0.76, LZ], [xs[g], 0.97, GZ], 0.006);
  });
  const water = new THREE.MeshStandardMaterial({ color: 0x4aa6c9, transparent: true, opacity: 0.85, roughness: 0.12, emissive: 0x0b3a50, emissiveIntensity: 0.6 });
  const rc = document.createElement('canvas'); rc.width = rc.height = 64; const rg = rc.getContext('2d')!; rg.fillStyle = '#fff'; rg.fillRect(0, 0, 64, 64);
  for (let k = 0; k < 6; k++) { rg.strokeStyle = `rgba(150,215,240,${0.5 + (k % 2) * 0.3})`; rg.lineWidth = 3; rg.beginPath(); rg.moveTo(0, k * 11 + 4); rg.bezierCurveTo(20, k * 11, 44, k * 11 + 8, 64, k * 11 + 4); rg.stroke(); }
  const ripple = new THREE.CanvasTexture(rc); ripple.wrapS = ripple.wrapT = THREE.RepeatWrapping; ripple.repeat.set(2, 3); ripple.colorSpace = THREE.SRGBColorSpace; water.map = ripple;
  const flat = (w: number, d: number, at: V3): THREE.Mesh => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), water); m.position.set(...at); root.add(m); return m; };
  const trunk = flat(n * GX + 0.3, 0.22, [0, 0.265, TZ]); trunk.name = 'trunk';
  const owned: THREE.Material[] = [water], parts = xs.map((x, i) => {
    const end = i === wheel ? 0.15 : -0.35, strip = new THREE.Mesh(new THREE.PlaneGeometry(0.2, end + 0.7).rotateX(-Math.PI / 2).translate(0, 0, (end + 0.7) / 2), water);
    strip.position.set(x, 0.16, -0.7); root.add(strip);
    const board = new THREE.Group(); board.position.set(x, 0.26, GZ); { const m = new GeoBuilder(); m.box('board', 0.36, 0.34, 0.03, [0, 0, 0], [0, 0, 0], 0.006); m.add('ink', ins.sign(i === wheel ? '車' : '田', 0.17, 0.17), [0, 0, 0.017]); add(board, m, mats, false); } root.add(board);
    let sheet: THREE.Mesh | null = null, soil: THREE.MeshStandardMaterial | null = null, rice: THREE.MeshStandardMaterial | null = null, plants: THREE.Group | null = null, spin: THREE.Group | null = null;
    if (i === wheel) {                                                                                         // an undershot water wheel
      const f = new GeoBuilder(); for (const s of [-1, 1]) f.box('wood', 0.05, 0.4, 0.06, [x + s * 0.2, 0.3, -0.1], [0, 0, 0], 0.008);
      add(root, f, mats); spin = new THREE.Group(); spin.position.set(x, 0.45, -0.1);
      const w = new GeoBuilder(); w.add('wood', new THREE.CylinderGeometry(0.025, 0.025, 0.46, 10).rotateZ(Math.PI / 2));
      for (const s of [-1, 1]) w.add('wood', new THREE.TorusGeometry(0.3, 0.014, 6, 32).rotateY(Math.PI / 2), [s * 0.14, 0, 0]);
      for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; w.box('wood', 0.3, 0.1, 0.018, [0, Math.sin(a) * 0.3, Math.cos(a) * 0.3], [Math.PI / 2 - a, 0, 0], 0.004); rod(w, 'wood', [0, 0, 0], [0, Math.sin(a) * 0.3, Math.cos(a) * 0.3], 0.008); }
      add(spin, w, mats, false); root.add(spin);
    } else {                                                                                                   // a rice field
      soil = new THREE.MeshStandardMaterial({ color: DRY, roughness: 0.95 }); rice = new THREE.MeshStandardMaterial({ color: STRAW, roughness: 0.8 }); owned.push(soil, rice);
      const f = new GeoBuilder(); for (const s of [-1, 1]) { f.box('wood', 0.03, 0.08, 0.76, [x + s * 0.235, 0.14, 0.02], [0, 0, 0], 0.005); }
      f.box('wood', 0.5, 0.08, 0.03, [x, 0.14, 0.4], [0, 0, 0], 0.005); add(root, f, mats);
      const fm = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.06, 0.74), soil); fm.position.set(x, 0.13, 0.02); root.add(fm);
      sheet = flat(0.42, 0.72, [x, 0.168, 0.02]); sheet.scale.set(0.001, 1, 0.001);
      const r = new GeoBuilder(); for (let a = 0; a < 4; a++) for (let c = 0; c < 6; c++) r.add('rice', new THREE.ConeGeometry(0.016, 0.13, 4), [x - 0.15 + a * 0.1, 0.065, -0.27 + c * 0.12]);
      plants = new THREE.Group(); plants.position.set(0, 0.17, 0); add(plants, r, { rice }, false);
    }
    if (plants) root.add(plants);
    return { strip, board, sheet, soil, rice, plants, spin };
  });
  add(root, b, mats);
  const lever = p.links.map((_, i) => { const g = new THREE.Group(); g.position.set(xs[i], 0.4, LZ); const m = new GeoBuilder(); m.box('wood', 0.045, 0.36, 0.045, [0, 0.18, 0], [0, 0, 0], 0.008); m.add('bronze', new THREE.SphereGeometry(0.04, 12, 10), [0, 0.38, 0]); add(g, m, mats, false); root.add(g); return g; });
  const aims = p.links.map((_, i) => new THREE.Vector3(xs[i], 0.74, LZ)), pulled = p.links.map(() => 0), k = p.start.map((v) => v), spun = p.start.map(() => 0);
  const pose = (dt: number, want: readonly number[], run: number): void => {
    for (let i = 0; i < n; i++) {
      const q = parts[i]; k[i] += ((run > 0 ? 1 : want[i] ?? 0) - k[i]) * Math.min(1, dt * 3); const o = k[i];
      q.board.position.y = 0.26 + 0.36 * o; q.strip.visible = o > 0.01; q.strip.scale.z = Math.max(0.001, o);
      if (q.sheet) { q.sheet.visible = o > 0.05; q.sheet.scale.set(Math.max(0.001, o), 1, Math.max(0.001, o)); q.soil!.color.copy(DRY).lerp(WET, o); q.rice!.color.copy(STRAW).lerp(LEAF, o); q.plants!.scale.y = 0.35 + 0.65 * o; }
      if (q.spin) { spun[i] += dt * o * (2.2 + run * 3); q.spin.rotation.x = spun[i]; }
    }
    for (let i = 0; i < n; i++) { lever[i].rotation.x += ((pulled[i] % 2 ? 0.55 : -0.55) - lever[i].rotation.x) * Math.min(1, dt * 10); }
    ripple.offset.y += dt * 0.5;
  };
  pose(100, p.start, 0);
  return {
    root: outer, aims: aims.map((a) => a.multiplyScalar(S)), foot: [(n * GX / 2 + 0.35) * S, 1.1 * S], top: 1.9 * S,
    poke: (i) => { pulled[i]++; },
    reset: () => { pulled.fill(0); k.forEach((_, i) => { k[i] = p.start[i]; }); pose(100, p.start, 0); },
    update: (dt, state, run) => pose(dt, state, run),
    dispose: () => { ripple.dispose(); for (const m of owned) m.dispose(); },
  };
}

// ---- the telegraph ----
const DOT = 0.2, DASH = 0.62, GAP = 0.34;                                    // seconds of a short and a long tap, and the pause after each
function buildTelegraph(p: Extract<PuzzlePack, { kind: 'telegraph' }>, ins: Inscriptions, mats: PropMats): Machine {
  const S = 1.4, outer = new THREE.Group(), root = new THREE.Group(); root.scale.setScalar(S); outer.add(root);
  const b = new GeoBuilder(), n = p.pattern.length, DY = 0.84;
  b.box('stone', 2.0, 0.6, 1.4, [0, -0.2, 0], [0, 0, 0], 0.03);
  b.box('wood', 1.7, 0.07, 0.8, [0, 0.8, 0], [0, 0, 0], 0.01); for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box('wood', 0.07, 0.7, 0.07, [sx * 0.78, 0.45, sz * 0.33], [0, 0, 0], 0.008);
  // the sounder (left), the lamp (right) and the board that shows the taps entered (back)
  b.box('iron', 0.3, 0.16, 0.2, [-0.5, 0.92, -0.22], [0, 0, 0], 0.01); for (const x of [-0.58, -0.42]) b.add('bronze', new THREE.CylinderGeometry(0.05, 0.05, 0.1, 14), [x, 1.05, -0.22]);
  b.add('bronze', new THREE.CylinderGeometry(0.08, 0.1, 0.07, 16), [0.5, 0.875, -0.22]); b.add('bronze', new THREE.CylinderGeometry(0.014, 0.014, 0.14, 8), [0.5, 0.95, -0.22]);
  b.box('board', 1.12, 0.2, 0.03, [0, 1.06, -0.34], [0, 0, 0], 0.006);
  const xs = Array.from({ length: n }, (_, i) => (i - (n - 1) / 2) * 0.15);
  for (const x of xs) b.box('wood', 0.08, 0.08, 0.012, [x, 1.06, -0.32], [0, 0, 0], 0.004);
  for (const [x, label] of [[-0.38, '短'], [0, '長'], [0.4, '聴']] as const) b.add('ink', ins.sign(label, 0.2, 0.2), [x, DY + 0.003, 0.36], [-Math.PI / 2, 0, 0]);
  add(root, b, mats);
  const bulbMat = new THREE.MeshStandardMaterial({ color: 0xffe6a8, emissive: 0xffa93a, emissiveIntensity: 0.05, roughness: 0.2 });
  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.075, 18, 14), bulbMat); bulb.position.set(0.5, 1.03, -0.22); root.add(bulb);
  const arm = pivot(root, [-0.5, 1.02, -0.22], (m) => { m.box('bronze', 0.27, 0.025, 0.045, [0, 0, 0], [0, 0, 0], 0.004); m.add('bronze', new THREE.SphereGeometry(0.03, 10, 8), [-0.13, 0, 0]); }, mats);
  // the three keys: short, long, listen
  const keys = [-0.38, 0, 0.4].map((x, i) => pivot(root, [x, DY, 0.22], (m) => {
    if (i === 1) m.box('bronze', 0.34, 0.05, 0.09, [0, 0.04, 0], [0, 0, 0], 0.01); else m.add('bronze', new THREE.CylinderGeometry(i === 2 ? 0.075 : 0.06, i === 2 ? 0.085 : 0.07, 0.06, 18), [0, 0.04, 0]);
    m.add('bronze', new THREE.CylinderGeometry(0.012, 0.012, 0.04, 8), [0, 0.0, 0]);
  }, mats));
  // the taps entered, as dots and dashes on the board
  const dots: THREE.Mesh[] = [], dashes: THREE.Mesh[] = [], dotGeo = new THREE.SphereGeometry(0.03, 10, 8), dashGeo = new THREE.BoxGeometry(0.11, 0.032, 0.02);
  xs.forEach((x) => { for (const [list, geo] of [[dots, dotGeo], [dashes, dashGeo]] as const) { const m = new THREE.Mesh(geo, mats.black); m.position.set(x, 1.06, -0.3); m.visible = false; root.add(m); list.push(m); } });
  const times: number[] = []; let end = 0.5; for (const v of p.pattern) { times.push(end); end += (v ? DASH : DOT) + GAP; }
  let clock = -1, said = -1, pressed = [0, 0, 0], tapped = 0, lamp = 0, flick = 0, shown = '';
  const machine: Machine = {
    root: outer, aims: [-0.38, 0, 0.4].map((x) => new THREE.Vector3(x, DY + 0.1, 0.22).multiplyScalar(S)), foot: [1.1 * S, 0.8 * S], top: 1.9 * S,
    poke: (i) => { if (i === 2) { clock = 0; said = -1; } else tapped = i ? 0.45 : 0.16; pressed[i] = 0.14; },
    reset: () => { clock = -1; said = -1; pressed = [0, 0, 0]; tapped = 0; },
    update: (dt, state, run) => {
      let on = tapped > 0 || run > 0 && Math.sin((flick += dt) * 9) > 0;
      tapped = Math.max(0, tapped - dt);
      if (clock >= 0) {
        clock += dt;
        for (let i = 0; i < n; i++) if (clock >= times[i] && clock < times[i] + (p.pattern[i] ? DASH : DOT)) { on = true; if (said < i) { said = i; machine.onSound?.(!!p.pattern[i]); } }
        if (clock > end) clock = -1;
      }
      lamp += ((on ? 1 : 0) - lamp) * Math.min(1, dt * 30); bulbMat.emissiveIntensity = 0.05 + 2.2 * lamp; arm.rotation.z = -0.14 * lamp;
      for (let i = 0; i < 3; i++) { pressed[i] = Math.max(0, pressed[i] - dt); keys[i].position.y = DY - (pressed[i] > 0 ? 0.022 : 0); }
      const key = state.join(''); if (key !== shown) { shown = key; for (let i = 0; i < n; i++) { dots[i].visible = i < state.length && !state[i]; dashes[i].visible = i < state.length && !!state[i]; } }
    },
    dispose: () => { bulbMat.dispose(); },
  };
  return machine;
}

// ---- the gate with your name ----
const GW = 512, GH = 320;
/** the view through the gate: a road of vermilion gates going away into the dusk. `odd` 1..4 adds a thing that does not belong (vending machine, power pole, drone, glowing sign); `name` shows the last gate with its carved name */
function paintGate(c: CanvasRenderingContext2D, odd: number, plaque: { name: string; mark: string } | null): void {
  const cx = GW / 2, cy = GH * 0.5, sky = c.createLinearGradient(0, 0, 0, GH);
  sky.addColorStop(0, '#1d2c3d'); sky.addColorStop(0.55, '#d27a3c'); sky.addColorStop(1, '#2b1b13'); c.fillStyle = sky; c.fillRect(0, 0, GW, GH);
  const road = c.createLinearGradient(0, cy, 0, GH); road.addColorStop(0, '#6e6150'); road.addColorStop(1, '#a8967a'); c.fillStyle = road; c.beginPath(); c.moveTo(cx - 10, cy); c.lineTo(cx + 10, cy); c.lineTo(GW * 0.82, GH); c.lineTo(GW * 0.18, GH); c.fill();
  const gate = (i: number): void => {
    const k = Math.pow(0.74, i), hw = 150 * k, top = cy - 130 * k, base = cy + 125 * k, post = Math.max(2, 17 * k);
    c.fillStyle = `hsl(10, 72%, ${44 - i * 3.2}%)`;
    for (const s of [-1, 1]) c.fillRect(cx + s * hw - post / 2, top, post, base - top);
    c.fillRect(cx - hw - 26 * k, top - 4 * k, 2 * (hw + 26 * k), 15 * k); c.fillRect(cx - hw, top + 34 * k, 2 * hw, 9 * k);
    c.fillStyle = '#17110e'; c.fillRect(cx - hw - 26 * k, top - 8 * k, 2 * (hw + 26 * k), 5 * k);
  };
  for (let i = 9; i >= 1; i--) {
    gate(i);
    if (i === 3) { c.fillStyle = '#e8e2d4'; c.beginPath(); c.ellipse(cx + 118, cy + 78, 15, 10, 0, 0, 7); c.fill(); c.beginPath(); c.moveTo(cx + 128, cy + 70); c.lineTo(cx + 134, cy + 52); c.lineTo(cx + 140, cy + 70); c.lineTo(cx + 146, cy + 56); c.lineTo(cx + 148, cy + 74); c.fill(); }
    if (i === 4) { c.fillStyle = '#ffcf7a'; c.fillRect(cx - 70, cy + 36, 10, 24); c.fillStyle = '#6d655b'; c.fillRect(cx - 74, cy + 60, 18, 20); }
  }
  if (plaque) {                                                                    // the last gate: the player's name carved on the plaque, a small mark beside it, a warm light behind
    const glow = c.createRadialGradient(cx, cy, 10, cx, cy, 230); glow.addColorStop(0, 'rgba(255,224,140,0.85)'); glow.addColorStop(1, 'rgba(255,224,140,0)'); c.fillStyle = glow; c.fillRect(0, 0, GW, GH);
    gate(0); c.fillStyle = '#17110e'; c.fillRect(cx - 62, cy - 112, 124, 78); c.strokeStyle = '#e8c15a'; c.lineWidth = 3; c.strokeRect(cx - 62, cy - 112, 124, 78);
    const SERIF_CARVE = '"Hiragino Mincho ProN","Yu Mincho","Noto Serif JP",serif', room = 104, markW = 26;     // the plaque is 124 px wide: room for the name, markW for the small character
    let size = 46; c.font = `700 ${size}px ${SERIF_CARVE}`; const w = c.measureText(plaque.name).width; if (w > room - markW) size = Math.max(11, Math.floor(size * (room - markW) / w));    // long names shrink to fit
    c.font = `700 ${size}px ${SERIF_CARVE}`; c.textAlign = 'center'; c.textBaseline = 'middle';
    const tw = c.measureText(plaque.name).width, x0 = cx - markW / 2, y0 = cy - 80;
    for (const [dx, dy, col] of [[0.8, 1.2, 'rgba(120,70,20,0.9)'], [-0.6, -0.9, '#fff1b8'], [0, 0, '#f0c75a']] as const) { c.fillStyle = col; c.fillText(plaque.name, x0 + dx, y0 + dy); }   // carved: a shade, a highlight, the gold
    const mk = Math.max(12, Math.round(size * 0.5)); c.font = `700 ${mk}px ${SERIF_CARVE}`; c.fillStyle = '#e8c15a'; c.fillText(plaque.mark, x0 + tw / 2 + markW / 2 + 2, y0 + size * 0.22);
    c.textBaseline = 'alphabetic';
    return;
  }
  c.save(); c.translate(cx, cy); c.scale(1.5, 1.5); c.translate(-cx, -cy);                // the odd thing, a little larger so that it is seen
  if (odd === 1) { const x = cx - 108, y = cy + 78; c.fillStyle = '#2a6fc4'; c.fillRect(x, y - 62, 38, 62); c.fillStyle = '#d8ecff'; c.fillRect(x + 4, y - 56, 30, 22); for (let i = 0; i < 6; i++) { c.fillStyle = ['#e04a3a', '#f0c230', '#3ab05a'][i % 3]; c.fillRect(x + 6 + (i % 3) * 9, y - 28 + Math.floor(i / 3) * 9, 6, 6); } }
  else if (odd === 2) { const x = cx - 96, y = cy + 84; c.fillStyle = '#5b5148'; c.fillRect(x, y - 150, 7, 150); c.fillRect(x - 22, y - 138, 52, 5); c.fillRect(x - 16, y - 120, 40, 4); c.strokeStyle = '#1a1612'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(x - 22, y - 136); c.quadraticCurveTo(x - 80, y - 118, x - 150, y - 136); c.stroke(); }
  else if (odd === 3) { const x = cx + 36, y = cy - 36; c.fillStyle = '#26282b'; c.fillRect(x - 16, y - 5, 32, 10); for (const s of [-1, 1]) { c.fillRect(x + s * 26 - 1, y - 12, 2, 12); c.fillStyle = 'rgba(180,200,220,0.8)'; c.beginPath(); c.ellipse(x + s * 26, y - 13, 17, 3.5, 0, 0, 7); c.fill(); c.fillStyle = '#26282b'; } c.fillStyle = '#ff3a2a'; c.fillRect(x - 3, y + 5, 6, 4); }
  else if (odd === 4) { const x = cx - 22, y = cy - 30; c.fillStyle = 'rgba(70,230,255,0.35)'; c.fillRect(x - 40, y - 24, 80, 48); c.strokeStyle = '#7ff0ff'; c.lineWidth = 2; c.strokeRect(x - 40, y - 24, 80, 48); c.fillStyle = '#c8fbff'; c.font = '20px sans-serif'; c.textAlign = 'center'; c.fillText('広告', x, y + 4); c.fillRect(x - 30, y + 10, 60, 3); }
  c.restore();
}
function buildGate(p: Extract<PuzzlePack, { kind: 'gate' }>, ins: Inscriptions, mats: PropMats): Machine {
  const S = 1.5, outer = new THREE.Group(), root = new THREE.Group(); root.scale.setScalar(S); outer.add(root);
  const n = p.rounds.length, b = new GeoBuilder(), BX = 0.62, BZ = 0.62, BY = 0.66;
  b.box('stone', 2.6, 0.3, 1.5, [0, -0.1, 0.2], [0, 0, 0], 0.03);
  for (const s of [-1, 1]) { b.add('verm', new THREE.CylinderGeometry(0.1, 0.12, 2.2, 14), [s * 1.05, 1.1, 0]); b.box('stone', 0.4, 0.22, 0.4, [s * 1.05, 0.11, 0], [0, 0, 0], 0.02); }
  b.box('verm', 2.8, 0.17, 0.26, [0, 2.2, 0], [0, 0, 0], 0.02); b.box('black', 2.9, 0.07, 0.3, [0, 2.31, 0], [0, 0, 0], 0.01); b.box('verm', 2.3, 0.11, 0.18, [0, 1.92, 0], [0, 0, 0], 0.01);
  b.box('wood', 1.66, 1.1, 0.06, [0, 1.02, -0.02], [0, 0, 0], 0.01);
  for (const x of [-BX, BX]) { b.box('stone', 0.34, BY, 0.34, [x, BY / 2, BZ], [0, 0, 0], 0.02); b.box('stone', 0.4, 0.06, 0.4, [x, BY + 0.03, BZ], [0, 0, 0], 0.01); }
  b.add('ink', ins.sign('進', 0.26, 0.26), [-BX, BY * 0.5, BZ + 0.175]); b.add('ink', ins.sign('戻', 0.26, 0.26), [BX, BY * 0.5, BZ + 0.175]);
  add(root, b, mats);
  // the view: repainted only when the round changes
  const cv = document.createElement('canvas'); cv.width = GW; cv.height = GH; const ctx = cv.getContext('2d')!;
  const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const view = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.5 * GH / GW), new THREE.MeshBasicMaterial({ map: tex })); view.position.set(0, 1.02, 0.015); root.add(view);
  // one lamp per round on the beam: lit for every right choice
  const lampGeo = new THREE.SphereGeometry(0.055, 14, 10), lamps = p.rounds.map((_, i) => { const m = new THREE.MeshStandardMaterial({ color: 0x5a4a3a, emissive: 0xffb347, emissiveIntensity: 0, roughness: 0.3 }), o = new THREE.Mesh(lampGeo, m); o.position.set((i - (n - 1) / 2) * 0.2, 1.92, 0.12); root.add(o); return m; });
  // two buttons of bronze on stone posts: go on (left), turn back (right)
  const knob = [-BX, BX].map((x) => pivot(root, [x, BY + 0.06, BZ], (m) => { m.add('bronze', new THREE.CylinderGeometry(0.11, 0.13, 0.08, 18), [0, 0.04, 0]); }, mats));
  const pressed = [0, 0]; let shown = -1, glow = 0;
  const machine: Machine = {
    root: outer, aims: [-BX, BX].map((x) => new THREE.Vector3(x, BY + 0.12, BZ).multiplyScalar(S)), foot: [1.45 * S, 1.0 * S], top: 2.4 * S,
    poke: (i) => { pressed[i] = 0.16; },
    reset: () => { pressed.fill(0); shown = -1; },
    update: (dt, state, run) => {
      const r = Math.min(state[0] ?? 0, n);
      if (r !== shown) { shown = r; ctx.clearRect(0, 0, GW, GH); paintGate(ctx, r < n ? p.rounds[r] : 0, r >= n ? PlayerName.plaque() : null); tex.needsUpdate = true; }
      glow += ((run > 0 ? 1 : 0) - glow) * Math.min(1, dt * 2);
      lamps.forEach((m, i) => { m.emissiveIntensity += ((i < r ? 1.6 + glow : 0) - m.emissiveIntensity) * Math.min(1, dt * 8); });
      for (let i = 0; i < 2; i++) { pressed[i] = Math.max(0, pressed[i] - dt); knob[i].position.y = BY + 0.06 - (pressed[i] > 0 ? 0.03 : 0); }
    },
    dispose: () => { tex.dispose(); (view.material as THREE.Material).dispose(); view.geometry.dispose(); lampGeo.dispose(); for (const m of lamps) m.dispose(); },
  };
  return machine;
}

// ---- what once stood here ----
/** one of three old stone things, as it stood in 2026: kind 0 a fox, 1 a lantern, 2 a gate. `top` is the piece that broke off, built around `at` */
function ruinPart(b: GeoBuilder, key: string, kind: number, top: boolean, at: V3 = [0, 0, 0]): void {
  const [x, y, z] = at;
  if (kind === 0) {
    if (!top) {
      b.box(key, 0.9, 0.35, 0.9, [0, 0.275, 0], [0, 0, 0], 0.03); b.box(key, 0.46, 0.5, 0.8, [0, 0.8, -0.05], [0, 0, 0], 0.1); b.box(key, 0.18, 0.18, 0.55, [0, 1.0, -0.55], [0.7, 0, 0], 0.06);
      for (const s of [-1, 1]) b.box(key, 0.14, 0.4, 0.14, [s * 0.14, 0.65, 0.3], [0, 0, 0], 0.03); b.box(key, 0.26, 0.5, 0.26, [0, 1.15, 0.28], [0.15, 0, 0], 0.06);
    } else {
      b.add(key, new THREE.SphereGeometry(0.19, 16, 12), [x, y, z]); b.box(key, 0.16, 0.14, 0.26, [x, y - 0.06, z + 0.2], [0, 0, 0], 0.04);
      for (const s of [-1, 1]) b.add(key, new THREE.ConeGeometry(0.07, 0.22, 4), [x + s * 0.1, y + 0.2, z - 0.02]);
    }
  } else if (kind === 1) {
    if (!top) {
      b.box(key, 0.5, 0.2, 0.5, [0, 0.2, 0], [0, 0, 0], 0.02); b.add(key, new THREE.CylinderGeometry(0.09, 0.1, 0.7, 12), [0, 0.65, 0]); b.box(key, 0.4, 0.08, 0.4, [0, 1.04, 0], [0, 0, 0], 0.01); b.box(key, 0.3, 0.3, 0.3, [0, 1.23, 0], [0, 0, 0], 0.02);
    } else { b.box(key, 0.5, 0.05, 0.5, [x, y, z], [0, 0, 0], 0.01); b.add(key, new THREE.ConeGeometry(0.38, 0.22, 4).rotateY(Math.PI / 4), [x, y + 0.14, z]); b.add(key, new THREE.SphereGeometry(0.06, 10, 8), [x, y + 0.3, z]); }
  } else if (!top) {
    for (const s of [-1, 1]) b.add(key, new THREE.CylinderGeometry(0.12, 0.14, 1.9, 12), [s * 0.85, 1.05, 0]); b.box(key, 1.9, 0.12, 0.14, [0, 1.5, 0], [0, 0, 0], 0.01);
  } else { b.box(key, 2.5, 0.2, 0.3, [x, y + 0.08, z], [0, 0, 0], 0.03); b.box(key, 2.1, 0.14, 0.2, [x, y - 0.1, z], [0, 0, 0], 0.02); }
}
const OBJ_X = [-2.0, 0, 2.4], SOCKET_Y = [1.45, 1.41, 1.98], SOCKET_Z = [0.38, 0, 0];                // where the three things stand, and where their pieces belong
const SPOTS: V3[] = [[5.8, 0.42, 3.8], [-5.6, 0.32, 2.6], [2.0, 0.42, -4.8]];                         // where the pieces lie, by piece
function buildRestore(p: Extract<PuzzlePack, { kind: 'restore' }>, mats: PropMats): Machine {
  const root = new THREE.Group(), n = p.pieces.length, owned: THREE.Material[] = [], aims: THREE.Vector3[] = [];
  // the floor of the old landing, with a stone under every piece; the things themselves are built at the origin and moved: the ruin as it is, the ghost as it stood
  const ghosts: THREE.MeshBasicMaterial[] = [], pieces: { g: THREE.Group; mat: THREE.MeshStandardMaterial; k: number }[] = [];
  const slab = new GeoBuilder(); slab.box('graniteRuin', 7.4, 0.6, 2.4, [0, -0.2, 0], [0, 0, 0], 0.04);
  p.answer.forEach((a, i) => slab.box('graniteRuin', a === 2 ? 3.1 : 1.0, 0.6, 1.0, [SPOTS[i][0], -0.2, SPOTS[i][2]], [0, 0, 0], 0.03));
  add(root, slab, mats);
  for (let k = 0; k < n; k++) {
    const r = new GeoBuilder(); ruinPart(r, 'graniteRuin', k, false); const o = new THREE.Group(); o.position.x = OBJ_X[k]; add(o, r, mats); root.add(o);
    const gb = new GeoBuilder(); ruinPart(gb, 'ghost', k, false); ruinPart(gb, 'ghost', k, true, [0, SOCKET_Y[k], SOCKET_Z[k]]);
    const gm = new THREE.MeshBasicMaterial({ color: 0x7fd8ff, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false }); ghosts.push(gm); owned.push(gm);
    const gg = gb.toGroup({ ghost: gm }, false); gb.dispose(); gg.position.x = OBJ_X[k]; gg.scale.setScalar(1.035); root.add(gg);
    aims[n + k] = new THREE.Vector3(OBJ_X[k], SOCKET_Y[k] - (k === 2 ? 0.1 : 0), SOCKET_Z[k]);
  }
  p.pieces.forEach((_, i) => {
    const k = p.answer[i], pb = new GeoBuilder(); ruinPart(pb, 'stone', k, true);
    const mat = new THREE.MeshStandardMaterial({ color: 0x8c9a92, roughness: 0.9, emissive: 0x2a8ac0, emissiveIntensity: 0.7 }); owned.push(mat);
    const g = pb.toGroup({ stone: mat }, true); pb.dispose(); g.position.set(...SPOTS[i]); root.add(g); pieces.push({ g, mat, k: 0 });
    aims[i] = new THREE.Vector3(SPOTS[i][0], SPOTS[i][1] + 0.1, SPOTS[i][2]);
  });
  let time = 0;
  return {
    root, aims, foot: [0.9, 0.9], top: 3.2,
    poke: () => { /* the pieces move by themselves from the state */ },
    reset: () => { pieces.forEach((q) => { q.k = 0; }); },
    update: (dt, state) => {
      time += dt;
      for (let i = 0; i < n; i++) {
        const q = pieces[i], k = p.answer[i], put = state[i] === 2 ? 1 : 0, want = put; q.k += (want - q.k) * Math.min(1, dt * 4); q.g.visible = state[i] !== 1;
        q.g.position.set(SPOTS[i][0] + (OBJ_X[k] - SPOTS[i][0]) * q.k, SPOTS[i][1] + (SOCKET_Y[k] - SPOTS[i][1]) * q.k + Math.sin(q.k * Math.PI) * 0.8 + (q.k > 0.01 ? 0 : Math.sin(time * 1.6 + i) * 0.03), SPOTS[i][2] + (SOCKET_Z[k] - SPOTS[i][2]) * q.k);
        q.g.rotation.set(0, (1 - q.k) * (0.8 + i), (1 - q.k) * 1.15); q.mat.emissiveIntensity = 0.15 + 0.6 * (1 - q.k) * (0.7 + 0.3 * Math.sin(time * 2 + i));
        ghosts[k].opacity = put ? Math.max(0, ghosts[k].opacity - dt * 0.6) : 0.22 + 0.1 * Math.sin(time * 1.5 + k);
      }
    },
    dispose: () => { for (const m of owned) m.dispose(); },
  };
}

export function buildMachine(era: PackId, p: PuzzlePack, ins: Inscriptions, mats: PropMats): Machine {
  if (p.kind === 'dials') return buildDials(p, packAt(eraSlot(era)).props.family === 'meiji', ins, mats);
  if (p.kind === 'sequence') return buildBells(p, ins, mats);
  if (p.kind === 'parts') return buildRing(p, mats);
  if (p.kind === 'tiles') return buildTiles(p, mats);
  if (p.kind === 'sluice') return buildSluice(p, ins, mats);
  if (p.kind === 'telegraph') return buildTelegraph(p, ins, mats);
  if (p.kind === 'restore') return buildRestore(p, mats);
  if (p.kind === 'gate') return buildGate(p, ins, mats);
  return buildPull(mats);
}
