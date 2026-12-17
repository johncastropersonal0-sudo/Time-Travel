import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GeoBuilder, lathe, taperedTube } from '../core/Geo';
import { smooth, mulberry32 } from '../core/noise';
import type { Mats } from '../materials/Materials';
import { ERA_STONE } from '../materials/Materials';
import { patchEraOnly, patchWeathering } from '../materials/Weathering';
import { patchFlicker, patchSway, pivots } from '../materials/Flame';
import type { World } from './World';
import { eraBits } from '../packs/registry';

export interface EraProp { obj: THREE.Object3D; mask: number }
// Which era slots show which prop family, taken from each era's Data Pack (`props`): Modern and the Reclaimed Future
// share the modern family (steel rails, lamp posts, skyline), the future keeping them as unlit ruin.
const M = eraBits((p) => p.props.family === 'modern');
const ED = eraBits((p) => p.props.family === 'edo');
const ME = eraBits((p) => p.props.family === 'meiji');
const LAMP_M = eraBits((p) => p.props.family === 'modern' && p.props.lamps === 'lit');   // electric glow only while the lamps work
const SIGN_M = eraBits((p) => p.props.family === 'modern' && p.props.signs);             // bilingual trail markers
const SIGN_ED = eraBits((p) => p.props.family === 'edo' && p.props.signs);               // kōsatsu boards
const RAIL_STEEL = eraBits((p) => p.props.rails === 'steel'), RAIL_WOOD = eraBits((p) => p.props.rails === 'wood'), RAIL_IRON = eraBits((p) => p.props.rails === 'iron');
const VAL_CITY = eraBits((p) => p.props.valley === 'city'), VAL_OLD = eraBits((p) => p.props.valley !== 'ruins'),   // the ruined city is RuinedCity.ts
  VAL_RURAL = eraBits((p) => p.props.valley === 'rural'), VAL_RAIL = eraBits((p) => p.props.valley === 'rail');
const KEEP_STONE = ED | ME | (1 << 3);   // Edo stone monuments stand through Meiji and into the ruined future

const std = (p: THREE.MeshPhysicalMaterialParameters, mask: number): THREE.MeshPhysicalMaterial => {
  const m = new THREE.MeshPhysicalMaterial(p);
  patchEraOnly(m, mask);
  return m;
};

export function textTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 16;
  return t;
}
export const FONT_JP = '"Hiragino Mincho ProN","Yu Mincho","Noto Serif JP","MS Mincho",serif';
export const FONT_EN = '"Helvetica Neue",Arial,sans-serif';

interface Spot { x: number; y: number; z: number; yaw: number; s: number; lat: number }

/** Era-specific layers over the one persistent world: rails, lamps, signs, skyline. */
export function buildEraProps(world: World, mats: Mats, rand: () => number): { group: THREE.Group; props: EraProp[]; valley: ValleySites; lampSpots: { x: number; y: number; z: number }[] } {
  const P = world.path, group = new THREE.Group(), props: EraProp[] = [];
  const add = (obj: THREE.Object3D, mask: number) => { group.add(obj); props.push({ obj, mask }); };
  const seg = (n: string) => P.segs.find((x) => x.name === n)!;
  const mesh = (g: THREE.BufferGeometry, m: THREE.Material, shadow = true) => { const o = new THREE.Mesh(g, m); o.castShadow = shadow; o.receiveShadow = true; return o; };

  // ---------------- materials ----------------
  const steel = std({ color: 0xa9b2b8, metalness: 0.9, roughness: 0.36 }, M);
  const steelDark = std({ color: 0x30353a, metalness: 0.8, roughness: 0.45 }, M);
  const glowModern = std({ color: 0x101214, emissive: 0xdfeaff, emissiveIntensity: 1.3, roughness: 0.35, clearcoat: 1, clearcoatRoughness: 0.2 }, LAMP_M);
  const cedar = std({ color: 0x8b7556, roughness: 1, normalMap: mats.wood.normalMap, normalScale: new THREE.Vector2(0.8, 0.8) }, ED);
  const paperGlow = std({ color: 0xf1e2c0, emissive: 0xffc77a, emissiveIntensity: 0.8, roughness: 0.75, sheen: 0.6, sheenColor: new THREE.Color(0xffe2b0), side: THREE.DoubleSide }, ED);
  const iron = std({ color: 0x2b2927, metalness: 0.75, roughness: 0.52 }, ME);
  const glowGas = std({ color: 0x1b1608, emissive: 0xffe29a, emissiveIntensity: 1.2, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.15 }, ME);

  for (const m of [glowModern, paperGlow, glowGas]) patchFlicker(m);
  const edoCap = std({ color: 0x15110e, roughness: 0.5 }, ED);
  patchSway(paperGlow, 'pivot'); patchSway(edoCap, 'pivot');            // the paper lanterns swing on their hooks

  // ---------------- handrails ----------------
  const rails = { steel: new GeoBuilder(), wood: new GeoBuilder(), iron: new GeoBuilder() };
  const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
  for (const name of ['approach', 'honden-rise', 'mid-stairs', 'upper-stairs']) {
    const sg = seg(name);
    const lat = name === 'mid-stairs' || name === 'upper-stairs' ? sg.width / 2 + 0.14 : sg.width / 2 - 0.16;
    for (const side of [-1, 1]) {
      const pts: THREE.Vector3[] = [], low: THREE.Vector3[] = [];
      for (let s = sg.s0 + 0.6; s < sg.s1 - 0.4; s += 2.4) {
        const f = world.frame(s, side * lat), top = P.steppedY(s) + 0.95;
        const base = Math.min(P.steppedY(s), world.terrainAt(f.x, f.z)) - 0.05;
        pts.push(v3(f.x, top, f.z)); low.push(v3(f.x, top - 0.4, f.z));
        const h = top - base, cy = base + h / 2;
        rails.steel.add('m', new THREE.CylinderGeometry(0.026, 0.026, h, 20), [f.x, cy, f.z]);
        rails.wood.box('m', 0.1, h, 0.1, [f.x, cy, f.z], [0, Math.atan2(f.tx, f.tz), 0], 0.012);
        rails.iron.add('m', new THREE.CylinderGeometry(0.03, 0.036, h, 20), [f.x, cy, f.z]);
        rails.iron.add('m', new THREE.SphereGeometry(0.062, 24, 16), [f.x, top + 0.03, f.z]);
      }
      // continuous rail collision: one thin box per 2.4 m span (rails exist in every era, so mask = all)
      for (let s = sg.s0 + 0.6; s < sg.s1 - 0.4 - 2.4; s += 2.4) {
        const a = world.frame(s, side * lat), b = world.frame(s + 2.4, side * lat);
        world.colliders.addObb((a.x + b.x) / 2, (a.z + b.z) / 2, 0.06, Math.hypot(b.x - a.x, b.z - a.z) / 2 + 0.06, Math.atan2(b.x - a.x, b.z - a.z));
      }
      if (pts.length < 3) continue;
      const rc = new THREE.CatmullRomCurve3(pts), lc = new THREE.CatmullRomCurve3(low);
      const n = pts.length * 3;
      rails.steel.add('m', taperedTube(rc, n, 8, () => 0.022)); rails.steel.add('m', taperedTube(lc, n, 8, () => 0.016));
      rails.wood.add('m', taperedTube(rc, n, 6, () => 0.042)); rails.wood.add('m', taperedTube(lc, n, 6, () => 0.034));
      rails.iron.add('m', taperedTube(rc, n, 8, () => 0.03)); rails.iron.add('m', taperedTube(lc, n, 8, () => 0.02));
    }
  }
  add(mesh(rails.steel.merge('m')!, steel), RAIL_STEEL);
  add(mesh(rails.wood.merge('m')!, cedar), RAIL_WOOD);
  add(mesh(rails.iron.merge('m')!, iron), RAIL_IRON);

  // ---------------- lamp posts: electric (Modern) / chōchin (Edo) / gas (Meiji) ----------------
  const spots: Spot[] = [], spotsOut: { x: number; y: number; z: number }[] = [];
  const spot = (s: number, lat: number) => {
    const f = world.frame(s, lat), y = world.groundAt(f.x, f.z);
    spots.push({ x: f.x, y, z: f.z, yaw: Math.atan2(-f.tx, -f.tz), s, lat });
  };
  for (const [name, step] of [['plaza', 14], ['courtyard', 13], ['okusha', 12], ['yotsutsuji', 14], ['summit', 12]] as const) {
    const sg = seg(name), hw = sg.width / 2; let k = 0;
    for (let s = sg.s0 + 4; s < sg.s1 - 2; s += step) spot(s, (k++ % 2 ? -1 : 1) * (hw - 0.8));
  }
  for (const name of ['honden-rise', 'approach']) { const sg = seg(name); for (let s = sg.s0 + 6; s < sg.s1 - 3; s += 16) spot(s, sg.width / 2 + 0.9); }
  for (const name of ['senbon', 'mid-stairs', 'upper-stairs']) { const sg = seg(name); let k = 0; for (let s = sg.s0 + 10; s < sg.s1 - 4; s += 26) spot(s, (k++ % 2 ? -1 : 1) * (sg.width / 2 + 0.9)); }
  const mod = new GeoBuilder(), edo = new GeoBuilder(), edoLan = new GeoBuilder(), edoCaps = new GeoBuilder(), hooks: THREE.Vector3[] = [], mei = new GeoBuilder(), meiGl = new GeoBuilder(), modGl = new GeoBuilder();
  for (const sp of spots) {
    const at = (b: GeoBuilder, k: string, g: THREE.BufferGeometry, dx: number, dy: number, dz: number, rot: [number, number, number] = [0, 0, 0]) => {
      const c = Math.cos(sp.yaw), sn = Math.sin(sp.yaw);
      b.add(k, g, [sp.x + dx * c + dz * sn, sp.y + dy, sp.z - dx * sn + dz * c], [rot[0], rot[1] + sp.yaw, rot[2]]);
    };
    // Modern: galvanized pole + downward-angled LED spot head
    at(mod, 'm', new THREE.CylinderGeometry(0.045, 0.06, 3.6, 28), 0, 1.8, 0);
    at(mod, 'm', new THREE.CylinderGeometry(0.03, 0.03, 0.7, 20), 0, 3.55, 0.28, [Math.PI / 2 - 0.2, 0, 0]);
    at(modGl, 'm', new THREE.BoxGeometry(0.42, 0.07, 0.2), 0, 3.5, 0.62, [0.45, 0, 0]);
    // Edo: wooden post with bracket + hanging paper chōchin
    at(edo, 'm', new THREE.BoxGeometry(0.11, 2.7, 0.11), 0, 1.35, 0);
    at(edo, 'm', new THREE.BoxGeometry(0.07, 0.07, 0.75), 0, 2.55, 0.34);
    at(edoLan, 'm', lathe([[0, 0], [0.1, 0], [0.16, 0.05], [0.22, 0.2], [0.24, 0.32], [0.22, 0.44], [0.16, 0.59], [0.1, 0.64], [0, 0.64]], 32), 0, 1.85, 0.62);
    at(edoCaps, 'm', new THREE.CylinderGeometry(0.12, 0.12, 0.05, 28), 0, 2.5, 0.62);
    at(edoCaps, 'm', new THREE.CylinderGeometry(0.1, 0.1, 0.04, 28), 0, 1.83, 0.62);
    hooks.push(v3(sp.x + 0.62 * Math.sin(sp.yaw), sp.y + 2.55, sp.z + 0.62 * Math.cos(sp.yaw)));
    // Meiji: wrought-iron post, scrolled arm, glass-and-iron gas lantern
    at(mei, 'm', new THREE.CylinderGeometry(0.04, 0.075, 3.0, 28), 0, 1.5, 0);
    at(mei, 'm', new THREE.CylinderGeometry(0.1, 0.1, 0.12, 28), 0, 0.12, 0);
    at(mei, 'm', new THREE.BoxGeometry(0.34, 0.05, 0.34), 0, 3.0, 0);
    for (const [px, pz] of [[-0.15, -0.15], [0.15, -0.15], [-0.15, 0.15], [0.15, 0.15]]) at(mei, 'm', new THREE.BoxGeometry(0.03, 0.5, 0.03), px, 3.28, pz);
    at(mei, 'm', new THREE.ConeGeometry(0.28, 0.24, 4).rotateY(Math.PI / 4), 0, 3.66, 0);
    at(mei, 'm', new THREE.SphereGeometry(0.04, 20, 14), 0, 3.82, 0);
    at(meiGl, 'm', new THREE.BoxGeometry(0.26, 0.44, 0.26), 0, 3.28, 0);
    world.lamps.push(new THREE.Vector3(sp.x, sp.y + 3.3, sp.z));
  }
  // intact galvanized poles exist only while the lamps work (Modern); the Reclaimed Future gets its own bent / snapped / leaning rusted ruins
  const steelPole = std({ color: 0x30353a, metalness: 0.8, roughness: 0.45 }, LAMP_M);
  add(mesh(mod.merge('m')!, steelPole), LAMP_M); add(mesh(modGl.merge('m')!, glowModern, false), LAMP_M);
  {
    const FUT = 1 << 3, tl = new THREE.TextureLoader();
    const rt = (n: string, srgb: boolean): THREE.Texture => { const t = tl.load(`/textures/${n}.png`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(1, 3); if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
    const rustM = std({ color: 0xc08a60, map: rt('rust_color', true), normalMap: rt('rust_normal', false), roughnessMap: rt('rust_rough', false), metalness: 0.55, roughness: 0.85 }, FUT);
    const glassM = std({ color: 0xcfe3de, roughness: 0.06, transparent: true, opacity: 0.4, side: THREE.DoubleSide }, FUT);
    const rb = new GeoBuilder(), gb = new GeoBuilder();
    const lr = mulberry32(2126);
    for (const sp of spots) {
      const c = Math.cos(sp.yaw), sn = Math.sin(sp.yaw);
      // local (dx right, dy up, dz forward) -> world, rotation composed with the spot's yaw
      const at = (b: GeoBuilder, g: THREE.BufferGeometry, dx: number, dy: number, dz: number, rot: [number, number, number] = [0, 0, 0]) =>
        b.add('m', g, [sp.x + dx * c + dz * sn, sp.y + dy, sp.z - dx * sn + dz * c], [rot[0], rot[1] + sp.yaw, rot[2]]);
      const v = lr(), t = 0.16 + lr() * 0.16 * (lr() < 0.5 ? -1 : 1);
      if (v < 0.4) { // bent: the pole leans and the head has sagged toward the ground
        const L = 2.9, d = [-Math.sin(t), Math.cos(t)];
        at(rb, new THREE.CylinderGeometry(0.045, 0.06, L, 14, 4), d[0] * L / 2, d[1] * L / 2, 0, [0, 0, t]);
        const tx = d[0] * L, ty = d[1] * L;
        at(rb, new THREE.CylinderGeometry(0.03, 0.035, 0.75, 10), tx, ty - 0.12, 0.3, [Math.PI / 2 + 0.75, 0, 0]);
        at(rb, new THREE.BoxGeometry(0.42, 0.09, 0.22), tx, ty - 0.48, 0.55, [0.95, 0, 0.1]);
        for (let i = 0; i < 9; i++) at(gb, new THREE.TetrahedronGeometry(0.025 + lr() * 0.035), (lr() - 0.5) * 0.9, 0.025, 0.3 + lr() * 1.1, [lr() * 3, lr() * 3, lr() * 3]);
      } else if (v < 0.7) { // snapped: jagged stump, the upper part (with the head) lying across the path edge
        at(rb, new THREE.CylinderGeometry(0.05, 0.06, 1.1, 14), 0, 0.55, 0);
        at(rb, new THREE.ConeGeometry(0.06, 0.22, 7), 0.01, 1.2, 0, [0.2, 0, -0.25]);
        const yaw2 = lr() * 6.283, ca = Math.cos(yaw2), sa = Math.sin(yaw2), dx = 0.9 + lr() * 0.4, dz = 0.6 + lr() * 0.6;
        at(rb, new THREE.CylinderGeometry(0.04, 0.05, 2.4, 12), dx + ca * 1.2, 0.07, dz + sa * 1.2, [0, -yaw2 - sp.yaw * 0, Math.PI / 2]);
        at(rb, new THREE.BoxGeometry(0.42, 0.09, 0.22), dx + ca * 2.45, 0.1, dz + sa * 2.45, [0, -yaw2, 0.2]);
        for (let i = 0; i < 12; i++) at(gb, new THREE.TetrahedronGeometry(0.025 + lr() * 0.035), dx + ca * 2.4 + (lr() - 0.5) * 1.0, 0.025, dz + sa * 2.4 + (lr() - 0.5) * 1.0, [lr() * 3, lr() * 3, lr() * 3]);
      } else { // leaning, bulb shattered, housing cracked open
        const L = 3.5, tt = Math.abs(t) * 1.4, d = [-Math.sin(tt), Math.cos(tt)];
        at(rb, new THREE.CylinderGeometry(0.045, 0.06, L, 14, 4), d[0] * L / 2, d[1] * L / 2, 0, [0, 0, tt]);
        const tx = d[0] * L, ty = d[1] * L;
        at(rb, new THREE.CylinderGeometry(0.03, 0.03, 0.7, 10), tx, ty - 0.05, 0.28, [Math.PI / 2 - 0.2, 0, 0]);
        at(rb, new THREE.BoxGeometry(0.42, 0.07, 0.2), tx, ty - 0.1, 0.62, [0.45, 0, 0]);
        for (let i = 0; i < 7; i++) at(gb, new THREE.TetrahedronGeometry(0.02 + lr() * 0.03), (lr() - 0.5) * 0.8, 0.02, 0.5 + lr() * 0.9, [lr() * 3, lr() * 3, lr() * 3]);
      }
      at(rb, new THREE.CylinderGeometry(0.1, 0.1, 0.12, 14), 0, 0.06, 0);     // base flange
      spotsOut.push({ x: sp.x, y: sp.y, z: sp.z });
    }
    add(mesh(rb.merge('m')!, rustM), FUT); add(mesh(gb.merge('m')!, glassM, false), FUT);
  }
  add(mesh(edo.merge('m')!, cedar), ED); add(mesh(pivots(edoCaps.merge('m')!, hooks), edoCap), ED); add(mesh(pivots(edoLan.merge('m')!, hooks), paperGlow, false), ED);
  add(mesh(mei.merge('m')!, iron), ME); add(mesh(meiGl.merge('m')!, glowGas, false), ME);

  // ---------------- signs & monuments ----------------
  const signFrame = new GeoBuilder(), board: { g: THREE.BufferGeometry; t: THREE.Texture; at: Spot }[] = [];
  const kfr = new GeoBuilder();
  const nameOf: Record<string, string> = { entrance: 'Ōtorii Approach', romon: 'Rōmon Gate', honden: 'Main Shrine', senbon: 'Senbon Torii', okusha: 'Okusha', yotsutsuji: 'Yotsutsuji', summit: 'Ichinomine Summit' };
  const jaOf: Record<string, string> = { entrance: '大鳥居', romon: '楼門', honden: '本殿', senbon: '千本鳥居', okusha: '奥社', yotsutsuji: '四ツ辻', summit: '一ノ峰' };
  for (const lm of world.landmarks) {
    if (lm.aside) continue;                     // the garden trail has its own signposts (GardenTrail.ts)
    const sg = P.segAt(lm.s), side = lm.id === 'honden' ? 1 : -1;
    const f = world.frame(lm.s - 3, side * (sg.width / 2 + 1.0)), y = world.groundAt(f.x, f.z), yaw = Math.atan2(-f.tx, -f.tz);
    const sp: Spot = { x: f.x, y, z: f.z, yaw, s: lm.s, lat: 0 };
    const tex = textTexture(512, 360, (g) => {
      g.fillStyle = '#1e5a3a'; g.fillRect(0, 0, 512, 360);
      g.strokeStyle = '#f2f2ea'; g.lineWidth = 8; g.strokeRect(14, 14, 484, 332);
      g.fillStyle = '#f2f2ea'; g.textAlign = 'center';
      g.font = `700 76px ${FONT_JP}`; g.fillText(jaOf[lm.id], 256, 130);
      g.font = `600 44px ${FONT_EN}`; g.fillText(nameOf[lm.id], 256, 215);
      g.font = `400 28px ${FONT_EN}`; g.fillText('Fushimi Inari Taisha  ·  伏見稲荷大社', 256, 280);
      g.fillText(`↑  ${Math.round(world.groundAt(lm.x, lm.z))} m`, 256, 322);
    });
    const bg = new THREE.PlaneGeometry(1.2, 0.84);
    board.push({ g: bg, t: tex, at: sp });
    for (const dx of [-0.55, 0.55]) signFrame.add('m', new THREE.BoxGeometry(0.07, 1.9, 0.07), [sp.x + Math.cos(yaw) * dx, y + 0.95, sp.z - Math.sin(yaw) * dx]);
  }
  add(mesh(signFrame.merge('m')!, steelDark), SIGN_M);
  for (const b of board) {
    const m = std({ map: b.t, roughness: 0.55, metalness: 0.1 }, M);
    const o = mesh(b.g, m); const sp = b.at;
    o.position.set(sp.x, sp.y + 1.55, sp.z); o.rotation.y = sp.yaw;
    const back = mesh(new THREE.BoxGeometry(1.26, 0.9, 0.05), steelDark);
    back.position.set(0, 0, -0.04); o.add(back);
    // children inherit mask by their own materials: patch the back plate as Modern too
    add(o, SIGN_M);
  }
  // Edo kōsatsu edict boards (fictional wording) on a roofed twin-post stand
  const edict = (s: number, lat: number) => {
    const f = world.frame(s, lat), y = world.groundAt(f.x, f.z), yaw = Math.atan2(-f.tx, -f.tz);
    const tex = textTexture(256, 512, (g) => {
      g.fillStyle = '#cdbb94'; g.fillRect(0, 0, 256, 512);
      for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(80,60,30,${0.03 + rand() * 0.05})`; g.fillRect(0, rand() * 512, 256, 1 + rand() * 2); }
      g.fillStyle = '#17110c'; g.textAlign = 'center'; g.font = `800 64px ${FONT_JP}`; g.fillText('定', 128, 78);
      g.font = `600 34px ${FONT_JP}`;
      ['一　境内にて', '　　火を用ふべからず', '一　樹木を伐るべからず', '一　狼藉を禁ず'].forEach((t, i) => [...t].forEach((c, k) => g.fillText(c, 200 - i * 52, 130 + k * 34)));
    });
    const bm = std({ map: tex, roughness: 1 }, ED);
    const o = new THREE.Group();
    const bd = mesh(new THREE.BoxGeometry(0.78, 1.25, 0.05), bm); bd.position.y = 1.5; o.add(bd);
    for (const dx of [-0.46, 0.46]) { const p = mesh(new THREE.BoxGeometry(0.09, 2.3, 0.09), cedar); p.position.set(dx, 1.15, 0); o.add(p); }
    const cap = mesh(new THREE.BoxGeometry(1.2, 0.07, 0.34), cedar); cap.position.y = 2.22; cap.rotation.x = -0.12; o.add(cap);
    o.position.set(f.x, y, f.z); o.rotation.y = yaw;
    add(o, SIGN_ED);
  };
  edict(seg('plaza').s0 + 10, -4.6); edict(seg('courtyard').s0 + 4, 7.0); edict(seg('senbon').s0 + 3, -2.4); edict(seg('yotsutsuji').s0 + 6, -5.2);
  // Edo-era stone monuments (kenpi) that remain through the Meiji transition (mask Edo|Meiji)
  const mon = new THREE.MeshStandardMaterial({ roughness: 0.9, map: mats.stone.map, normalMap: mats.stone.normalMap, roughnessMap: mats.stone.roughnessMap });
  patchWeathering(mon, { worldUV: 0.5, instanced: false, moss: 0.7, weather: 0.5, contact: true, mask: KEEP_STONE, era: ERA_STONE });
  for (const [s, lat] of [[seg('courtyard').s0 + 26, 7.0], [seg('okusha').s0 + 22, 3.1], [seg('yotsutsuji').s0 + 30, -4.5], [seg('plaza').s0 + 20, 5.2]] as const) {
    const f = world.frame(s, lat), y = world.groundAt(f.x, f.z);
    const g = new GeoBuilder();
    g.box('m', 0.9, 0.3, 0.6, [0, 0.12, 0], [0, 0, 0], 0.03); g.box('m', 0.55, 1.5, 0.2, [0, 1.0, 0], [0, 0, 0], 0.03);
    const o = mesh(g.merge('m')!, mon); o.position.set(f.x, y, f.z); o.rotation.y = Math.atan2(-f.tx, -f.tz) + (rand() - 0.5) * 0.3;
    add(o, KEEP_STONE);
  }
  void kfr;

  // ---------------- valley: ground, far ridge, per-era skyline ----------------
  const valley = buildValley(world, add, rand);
  return { group, props, valley, lampSpots: spotsOut };
}

// ====================== distant valley ======================
const HAZE = new THREE.Color(0xb6c1cb);
/** floor level of the valley */
export const VALLEY_Y = -13.8;
/** colour of the unlit skyline meshes: white by day, deep blue after dark (src/world/ValleyLife.ts) */
export const SKYLINE_TINT = new THREE.Color(1, 1, 1);

/** places in the valley that come alive (src/world/ValleyLife.ts): flat [x, y, z, width, height] per window front, [x, y, z] per chimney mouth or hearth */
export interface ValleySites { fronts: Record<'city' | 'rural' | 'rail', number[]>; hearths: number[]; chimneys: number[]; beacon: THREE.Vector3 }

/** one hazed, vertex-coloured piece of skyline */
export function valleyPart(parts: THREE.BufferGeometry[], g: THREE.BufferGeometry, x: number, y: number, z: number, col: number, rotY = 0, sx = 1, sy = 1, sz = 1, shade = 1): void {
  const geo = (g.index ? g.toNonIndexed() : g.clone());
  for (const k of Object.keys(geo.attributes)) if (k !== 'position') geo.deleteAttribute(k);
  geo.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, 0)), new THREE.Vector3(sx, sy, sz)));
  const p = geo.attributes.position, c = new Float32Array(p.count * 3), base = new THREE.Color(col), cc = new THREE.Color();
  const hazeT = 0.28 + 0.62 * smooth(500, 2800, Math.hypot(x, z));
  for (let i = 0; i < p.count; i++) {
    const h = (p.getY(i) + 14) / 70;
    cc.copy(base).multiplyScalar(shade * (0.72 + 0.28 * Math.min(1, h))).lerp(HAZE, hazeT);
    c.set([cc.r, cc.g, cc.b], i * 3);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3));
  parts.push(geo);
  g.dispose();
}
export function valleyMesh(parts: THREE.BufferGeometry[], mask: number, name: string): THREE.Mesh {
  const m = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
  m.color = SKYLINE_TINT;
  patchEraOnly(m, mask);
  const o = new THREE.Mesh(mergeGeometries(parts, false)!, m); o.name = name; o.frustumCulled = false; o.renderOrder = -1;
  return o;
}

function buildValley(_world: World, add: (o: THREE.Object3D, m: number) => void, rand: () => number): ValleySites {
  const sites: ValleySites = { fronts: { city: [], rural: [], rail: [] }, hearths: [], chimneys: [], beacon: new THREE.Vector3(240, VALLEY_Y + 9 + 136, 720) };
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(9000, 9000).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x6c7656, roughness: 1 }));
  ground.position.set(0, -14, -300); ground.receiveShadow = false; ground.name = 'valley-floor';
  patchEraOnly(ground.material, VAL_OLD);                          // the 2126 terrain has its own ground out to the hills; this plane used to show through its hollows
  add(ground, VAL_OLD);

  const part = valleyPart, finish = (parts: THREE.BufferGeometry[], mask: number, name: string): void => add(valleyMesh(parts, mask, name), mask);
  const box = () => new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  const hip = (r: number, h: number) => new THREE.ConeGeometry(r, h, 4).rotateY(Math.PI / 4).translate(0, h / 2, 0);
  const Y0 = VALLEY_Y;

  // --- common: Higashiyama-like ridge + Tō-ji style five-storey pagoda (every era but the ruined future) ---
  const common: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 90; i++) {
    const x = -3400 + i * 78, h = 170 + 140 * Math.sin(i * 0.31) * Math.sin(i * 0.13 + 1) + rand() * 70;
    part(common, new THREE.ConeGeometry(130 + rand() * 60, h, 6).translate(0, h / 2, 0), x, Y0, 2700 + rand() * 200, 0x56677a, rand() * 3, 1, 1, 1, 0.9);
  }
  const px = -260, pz = 980;
  for (let t = 0; t < 5; t++) {
    const w = 11 - t * 1.4;
    part(common, box(), px, Y0 + t * 9.4, pz, 0x8c3a2a, 0, w, 7.2, w, 1);
    part(common, hip(w * 1.05, 3.2), px, Y0 + t * 9.4 + 7.2, pz, 0x3a3532, 0, 1, 1, 1, 1);
  }
  part(common, new THREE.CylinderGeometry(0.4, 0.7, 12, 6).translate(0, 6, 0), px, Y0 + 48, pz, 0xb89a4a, 0, 1, 1, 1, 1);
  finish(common, VAL_OLD, 'sky-common');

  // --- Modern Kyoto: mid-rise grid, hotels, station block, Kyoto Tower ---
  const mod: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 900; i++) {
    const x = -1100 + rand() * 2100, z = 380 + rand() * 1500;
    const w = 14 + rand() * 40, d = 14 + rand() * 40, h = 14 + Math.pow(rand(), 2.4) * 85;
    part(mod, box(), x, Y0, z, [0xc3c8cc, 0xa9b1b8, 0xd2cfc8, 0x9aa3ab][i & 3], 0, w, h, d, 1);
    sites.fronts.city.push(x, Y0, z - d / 2, w, h);
  }
  part(mod, box(), 120, Y0, 640, 0xcfd3d6, 0, 190, 42, 60, 1);                               // Kyoto Station-scale block
  part(mod, new THREE.CylinderGeometry(3.4, 5.2, 100, 10).translate(0, 50, 0), 240, Y0 + 9, 720, 0xf2f3f4, 0, 1, 1, 1, 1);
  part(mod, new THREE.CylinderGeometry(8.5, 3.4, 12, 12).translate(0, 106, 0), 240, Y0 + 9, 720, 0xe9ebec, 0, 1, 1, 1, 1);
  part(mod, new THREE.CylinderGeometry(0.4, 1, 24, 6).translate(0, 124, 0), 240, Y0 + 9, 720, 0xdfe3e6, 0, 1, 1, 1, 1);
  part(mod, box(), 240, Y0, 720, 0xc8ccd0, 0, 48, 9, 48, 1);
  finish(mod, VAL_CITY, 'sky-modern');

  // --- Edo: thatched farmsteads, rice-field mosaic, temple roofs, tree clumps (no industrial skyline) ---
  const edo: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 360; i++) {
    const x = -1200 + rand() * 2300, z = 420 + rand() * 1500;
    if (rand() < 0.55) {
      const w = 7 + rand() * 8, d = 6 + rand() * 6;
      part(edo, box(), x, Y0, z, 0x6a5a45, rand() * 3, w, 3.4, d, 1);
      part(edo, hip(Math.max(w, d) * 0.78, 4.4), x, Y0 + 3.4, z, 0x8b7a4a, rand() * 3, 1, 1, 1, 1);
      sites.fronts.rural.push(x, Y0, z - Math.max(w, d) * 0.72, w * 0.6, 3); sites.hearths.push(x, Y0 + 6.5, z);
    } else part(edo, new THREE.ConeGeometry(4 + rand() * 4, 12 + rand() * 12, 7).translate(0, 8, 0), x, Y0, z, 0x3f5a35, 0, 1, 1, 1, 1);
  }
  for (let i = 0; i < 160; i++) {
    const x = -1300 + rand() * 2500, z = 400 + rand() * 1600;
    part(edo, box(), x, Y0 + 0.05, z, [0x7d9a52, 0xb3a24f, 0x8aa65a, 0x93883f][i & 3], 0, 40 + rand() * 90, 0.12, 30 + rand() * 70, 1);
  }
  for (let i = 0; i < 5; i++) { const x = -500 + i * 340, z = 820 + rand() * 300; part(edo, box(), x, Y0, z, 0x5b4a3c, 0, 36, 6, 22, 1); part(edo, hip(30, 11), x, Y0 + 6, z, 0x3d3733, 0, 1, 1, 1, 1); }
  finish(edo, VAL_RURAL, 'sky-edo');

  // --- Meiji: dense low timber rows, brick chimneys and brick halls, railway embankment ---
  const mei: THREE.BufferGeometry[] = [];
  for (let i = 0; i < 620; i++) {
    const x = -1000 + rand() * 1900, z = 400 + rand() * 1300, w = 8 + rand() * 10, d = 8 + rand() * 12;
    part(mei, box(), x, Y0, z, [0x5d5044, 0x6a5b4a, 0x4f463d][i % 3], 0, w, 5 + rand() * 5, d, 1);
    sites.fronts.rail.push(x, Y0, z - d / 2, w, 5);
    part(mei, hip(Math.max(w, d) * 0.8, 3), x, Y0 + 7, z, 0x34302d, 0, 1, 1, 1, 1);
  }
  for (let i = 0; i < 16; i++) {
    const x = -700 + rand() * 1400, z = 520 + rand() * 900;
    const h = 36 + rand() * 18;
    part(mei, new THREE.CylinderGeometry(1.5, 2.2, h, 8).translate(0, 22, 0), x, Y0, z, 0x8a4a38, 0, 1, 1, 1, 1);
    sites.chimneys.push(x, Y0 + 22 + h / 2, z);
    part(mei, box(), x + 30, Y0, z + 8, 0x93503c, 0, 44, 15, 24, 1);
  }
  part(mei, box(), 0, Y0 + 0.2, 520, 0x4a4a48, 0, 2600, 3.2, 9, 1);        // rail-era embankment
  part(mei, box(), 140, Y0, 560, 0x9a5a44, 0, 60, 18, 28, 1);              // brick station hall
  finish(mei, VAL_RAIL, 'sky-meiji');
  return sites;
}
