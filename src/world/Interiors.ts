import * as THREE from 'three';
import { GeoBuilder, lathe } from '../core/Geo';
import { mulberry32 } from '../core/noise';
import type { Mats } from '../materials/Materials';
import { patchEraOnly, sharedUniforms } from '../materials/Weathering';
import { chunked, fernGeometry, grassGeometry, mossGeometry, type Item } from './Undergrowth';
import { vineGeometry } from './Overgrowth';
import { ease, type Motion } from './GateRuins';
import { buildKitsune } from './Props';
import type { EraProp } from './EraProps';
import type { World } from './World';

/**
 * Enterable shrine halls. Every Honden-type building (main hall, Okusha hall, summit shrine) gets walls with a front
 * doorway, a polished floor, ceiling beams, an altar and offering table, a small kitsune pair and era-specific lamps.
 * The interior is era-masked like everything else, so it changes (even while the player stands inside it) through the
 * same time-space timelapse: in the Reclaimed Future the roof caves in (a ragged hole that grows with the collapse),
 * ceiling beams fall / hang / sag with the gate-ruin easing, boards rot, vines and moss grow in and light shafts fall
 * through the opening. Poses are driven by one 0..1 "ruin amount" per hall, so the animated pose at 1 is exactly the
 * static 2126 pose.
 */

// ---------- roof holes (shared by the roof and ceiling materials) ----------
const HOLE_SLOTS = 6;
export const holeUniforms = { uHoles: { value: Array.from({ length: HOLE_SLOTS }, () => new THREE.Vector4(0, 0, 0, 1e9)) } };

/** Adds world-space ragged holes (centre xz, radius, minimum y) to a material; used for the roof and the ceiling box. */
export function patchHoles(mat: THREE.Material): void {
  const prev = mat.onBeforeCompile, prevKey = mat.customProgramCacheKey.bind(mat);
  mat.customProgramCacheKey = () => prevKey() + '|holes';
  mat.onBeforeCompile = (sh, r) => {
    prev.call(mat, sh, r);
    sh.uniforms.uHoles = holeUniforms.uHoles;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vHoleW;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvHoleW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vHoleW;\nuniform vec4 uHoles[${HOLE_SLOTS}];`)
      .replace('void main() {', `void main() {
  for (int hi = 0; hi < ${HOLE_SLOTS}; hi++) {
    vec4 hh = uHoles[hi];
    if (hh.z > 0.01 && vHoleW.y > hh.w) {
      vec2 hd = vHoleW.xz - hh.xy; float ha = atan(hd.y, hd.x);
      float hr = hh.z * (0.8 + 0.2 * sin(ha * 3.0 + hh.x) + 0.11 * sin(ha * 7.0 + hh.y * 1.3) + 0.06 * sin(ha * 13.0));
      if (length(hd) < hr) discard;
    }
  }`);
  };
  mat.needsUpdate = true;
}

// ---------- helpers ----------
type V3 = [number, number, number];
const loader = new THREE.TextureLoader();
const texCache = new Map<string, THREE.Texture>();
function tex(name: string, rx: number, ry: number, srgb: boolean): THREE.Texture {
  const key = `${name}|${rx}|${ry}`;
  let t = texCache.get(key);
  if (!t) {
    t = loader.load(`${import.meta.env.BASE_URL}textures/${name}.png`);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rx, ry); t.anisotropy = 8;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    texCache.set(key, t);
  }
  return t;
}

/** Interior geometry in hall-local metres (origin = building origin, deck top y = 0.75, hall z -0.1..3.2, x -4.1..4.1). */
const Y0 = 0.75, ZC = 1.55, X1 = 4.1, Z0 = -0.1, Z1 = 3.2, CEIL = 3.62;
const BEAM_Z = [0.1, 0.85, 1.6, 2.35, 3.0];
const BEAM_LEN = 8.2;

interface BeamPart {
  mesh: THREE.Mesh; motion: Motion; delay: number;
  p0: THREE.Vector3; pivot: THREE.Vector3; axis: THREE.Vector3; angle: number; move: THREE.Vector3; prevT: number; size: number;
}
interface Hall {
  ig: THREE.Group; g: THREE.Group; sc: number; yaw: number; ox: number; oy: number; oz: number;
  center: THREE.Vector3; amt: number; idx: number; beams: BeamPart[]; roofMeshes: THREE.Mesh[];
  shafts: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial }[]; motes: THREE.Points; moteMat: THREE.ShaderMaterial;
  holeX: number; holeZ: number; holeR: number;
}
export interface HallSpec { g: THREE.Group; sc: number; seed: number }
/** a building whose roof simply caves in during the Reclaimed Future (no enterable interior): the Rōmon gate and the Temizuya pavilion */
export interface RoofRuinSpec { g: THREE.Group; sc: number; radius: number; yMin: number }
interface RoofRuin { spec: RoofRuinSpec; idx: number; center: THREE.Vector3; amt: number; meshes: THREE.Mesh[] }

/** world position of a hall-local point */
const toWorld = (h: { ox: number; oy: number; oz: number; sc: number; yaw: number }, lx: number, ly: number, lz: number, out: THREE.Vector3): THREE.Vector3 => {
  const c = Math.cos(h.yaw), s = Math.sin(h.yaw);
  return out.set(h.ox + (lx * c + lz * s) * h.sc, h.oy + ly * h.sc, h.oz + (-lx * s + lz * c) * h.sc);
};

export class Interiors {
  readonly halls: Hall[] = [];
  private roofRuins: RoofRuin[] = [];
  readonly props: EraProp[] = [];
  /** called when a fallen ceiling beam hits the floor: world x, y, z, size */
  onImpact?: (x: number, y: number, z: number, size: number) => void;
  /** 0..1: how ruined the hall the player is nearest to is (drives the sun leaking in while inside) */
  nearestRuin = 0;
  private owned: THREE.Material[] = [];
  private light = new THREE.PointLight(0xffb468, 0, 12, 2);
  private lampLit = 0;
  private tmp = new THREE.Vector3(); private tmp2 = new THREE.Vector3(); private qa = new THREE.Quaternion(); private up = new THREE.Vector3(0, 1, 0);
  private sunDir = new THREE.Vector3(0.3, 0.5, 0.8).normalize();
  private shaftSun = new THREE.Vector3(1e9, 0, 0);
  private time = 0;

  constructor(private world: World, specs: HallSpec[], mats: Mats, private matMap: Record<string, THREE.Material>, roofs: RoofRuinSpec[] = []) {
    patchHoles(mats.roof); patchHoles(mats.black);
    roofs.forEach((spec, i) => {
      const meshes: THREE.Mesh[] = []; spec.g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && (m.name === 'roof' || m.name === 'black')) meshes.push(m); });
      this.roofRuins.push({ spec, idx: specs.length + i, center: spec.g.position.clone(), amt: 0, meshes });
    });
    world.group.add(this.light);
    const items = { moss: [] as Item[], grass: [] as Item[], fern: [] as Item[], vine: [] as Item[] };
    specs.forEach((sp, i) => this.build(sp, i, items));
    const og = new THREE.Group(); og.name = 'interior-overgrowth';
    og.add(chunked(mossGeometry(), mats.mossG, items.moss, 'int-moss'), chunked(grassGeometry(), mats.grassG, items.grass, 'int-grass'),
      chunked(fernGeometry(), mats.fernG, items.fern, 'int-fern'), chunked(vineGeometry(mulberry32(77)), mats.vine, items.vine, 'int-vine'));
    og.traverse((o) => { o.castShadow = false; });
    world.group.add(og);
    this.props.push({ obj: og, mask: 1 << 3 });   // ruin growth only exists (and is only drawn) in the Reclaimed Future
  }

  // ---------- materials ----------
  private mk(mask: number, p: THREE.MeshPhysicalMaterialParameters): THREE.MeshPhysicalMaterial {
    const m = new THREE.MeshPhysicalMaterial(p); patchEraOnly(m, mask); this.owned.push(m); return m;
  }
  private set(mask: number, ruin: boolean): Record<string, THREE.Material> {
    const k = (p: THREE.MeshPhysicalMaterialParameters) => this.mk(mask, p);
    if (!ruin) return {
      floor: k({ color: 0xb98a58, map: tex('wood_color', 5, 2, true), roughnessMap: tex('wood_rough', 5, 2, false), normalMap: tex('wood_normal', 5, 2, false), normalScale: new THREE.Vector2(0.25, 0.25), roughness: 0.55, clearcoat: 0.7, clearcoatRoughness: 0.18 }),
      wood: k({ color: 0x8a6240, map: tex('wood_color', 2, 1, true), normalMap: tex('wood_normal', 2, 1, false), normalScale: new THREE.Vector2(0.2, 0.2), roughness: 0.5, clearcoat: 0.45, clearcoatRoughness: 0.25 }),
      woodDark: k({ color: 0x4a3322, map: tex('wood_color', 2, 1, true), roughness: 0.42, clearcoat: 0.6, clearcoatRoughness: 0.2 }),
      plaster: k({ color: 0xe6dcc6, roughness: 0.92 }),
      paper: k({ color: 0xf3ecd9, emissive: 0x6a4a22, emissiveIntensity: 0.35, roughness: 0.85, side: THREE.DoubleSide }),
      bronze: k({ color: 0xb58a3c, metalness: 0.9, roughness: 0.3 }),
      sake: k({ color: 0x3d5a45, roughness: 0.08, clearcoat: 1, transparent: true, opacity: 0.85 }),
      white: k({ color: 0xf4f0e6, roughness: 0.7 }),
      sakaki: k({ color: 0x2f5a2c, roughness: 0.55, sheen: 0.5, sheenColor: new THREE.Color(0x9acc70) }),
      fruit: k({ color: 0xe8872a, roughness: 0.5 }),
      cloth: k({ color: 0xb02a1a, map: tex('cloth_red_color', 2, 2, true), normalMap: tex('cloth_red_normal', 2, 2, false), roughness: 0.95, side: THREE.DoubleSide }),
      candle: k({ color: 0xf1e8cf, emissive: 0xffaa50, emissiveIntensity: 0.9, roughness: 0.6 }),
    };
    return {
      floor: k({ color: 0x6b6046, map: tex('wood_color', 5, 2, true), roughnessMap: tex('wood_rough', 5, 2, false), normalMap: tex('wood_normal', 5, 2, false), normalScale: new THREE.Vector2(0.6, 0.6), roughness: 1 }),
      wood: k({ color: 0x4b4636, map: tex('wood_color', 2, 1, true), normalMap: tex('wood_normal', 2, 1, false), normalScale: new THREE.Vector2(0.7, 0.7), roughness: 0.98 }),
      woodDark: k({ color: 0x2c2a20, map: tex('wood_color', 2, 1, true), roughness: 0.98 }),
      plaster: k({ color: 0x8b8f72, map: tex('moss_color', 3, 2, true), roughness: 1 }),
      paper: k({ color: 0xa79e84, roughness: 1, side: THREE.DoubleSide, transparent: true, opacity: 0.8 }),
      bronze: k({ color: 0x5f6a4a, metalness: 0.5, roughness: 0.7 }),
      rust: k({ color: 0xa8643a, map: tex('rust_color', 1, 1, true), roughnessMap: tex('rust_rough', 1, 1, false), normalMap: tex('rust_normal', 1, 1, false), metalness: 0.45, roughness: 0.8 }),
      glass: k({ color: 0xcfe3de, roughness: 0.05, transparent: true, opacity: 0.4, side: THREE.DoubleSide }),
      dead: k({ color: 0x4a3a22, roughness: 1 }),
      paperTorn: k({ color: 0xb9ae90, roughness: 1, side: THREE.DoubleSide, transparent: true, opacity: 0.75 }),
      cloth: k({ color: 0x7a4a40, map: tex('cloth_red_color', 2, 2, true), roughness: 1, side: THREE.DoubleSide }),
    };
  }

  // ---------- one hall ----------
  private build(sp: HallSpec, idx: number, items: { moss: Item[]; grass: Item[]; fern: Item[]; vine: Item[] }): void {
    const { g, sc } = sp, rand = mulberry32(sp.seed);
    const yaw = g.rotation.y, c = Math.cos(yaw), s = Math.sin(yaw);
    const ig = new THREE.Group(); ig.position.copy(g.position); ig.rotation.y = yaw; ig.scale.copy(g.scale); ig.name = `hall-${idx}`;
    this.world.group.add(ig);
    const h: Hall = { ig, g, sc, yaw, ox: g.position.x, oy: g.position.y, oz: g.position.z, center: new THREE.Vector3(), amt: 0, idx, beams: [], roofMeshes: [], shafts: [], motes: null as unknown as THREE.Points, moteMat: null as unknown as THREE.ShaderMaterial, holeX: 0, holeZ: 0, holeR: 0 };
    toWorld(h, 0, Y0 + 1.4, ZC, h.center);
    // the building's own roof and ceiling stop casting sun shadows once they have caved in
    g.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh && (m.name === 'roof' || m.name === 'black')) h.roofMeshes.push(m); });
    const add = (obj: THREE.Object3D, mask: number) => { ig.add(obj); this.props.push({ obj, mask }); };

    // --- floors and room: walkable deck and the three kizahashi steps, hall zone for the enter/exit dimming ---
    const wp = (lx: number, lz: number): [number, number] => [h.ox + (lx * c + lz * s) * sc, h.oz + (-lx * s + lz * c) * sc];
    { const [cx, cz] = wp(0, 0.4); this.world.addFloor(cx, cz, 4.4 * sc, 4.15 * sc, yaw, h.oy + Y0 * sc); }
    for (let j = 0; j < 3; j++) { const [cx, cz] = wp(0, 4.76 + j * 0.42); this.world.addFloor(cx, cz, 1.2 * sc, 0.21 * sc, yaw, h.oy + (0.5625 - 0.1875 * j) * sc); }
    { const [cx, cz] = wp(0, ZC); this.world.addRoom(cx, cz, X1 * sc, (Z1 - Z0) / 2 * sc, yaw); }

    const intact = this.set(7, false), ruin = this.set(8, true);

    // ================= common (Edo, Meiji, Modern) =================
    {
      const gb = new GeoBuilder();
      const fl = new THREE.PlaneGeometry(8.2, 3.3).rotateX(-Math.PI / 2);
      gb.add('floor', fl, [0, Y0 + 0.015, ZC]);
      for (const sg of [-1, 1]) { gb.box('woodDark', 0.1, 0.12, 3.3, [sg * 4.1, Y0 + 0.06, ZC], [0, 0, 0], 0.01); }
      // walls: bays of ~1.05 m between the pillars, door gap in the middle of the front
      const bay = (cx: number, cz: number, len: number, alongZ: boolean) => {
        const dx = alongZ ? 0.14 : len, dz = alongZ ? len : 0.14, p = (y: number): V3 => [cx, y, cz];
        gb.box('wood', dx, 0.7, dz, p(Y0 + 0.35), [0, 0, 0], 0.012);
        gb.box('paper', alongZ ? 0.04 : len - 0.08, 1.5, alongZ ? len - 0.08 : 0.04, p(Y0 + 0.7 + 0.75), [0, 0, 0], 0.004);
        for (const e of [-1, 1]) gb.box('woodDark', alongZ ? 0.1 : 0.06, 1.55, alongZ ? 0.06 : 0.1, [cx + (alongZ ? 0 : e * (len / 2 - 0.03)), Y0 + 1.5, cz + (alongZ ? e * (len / 2 - 0.03) : 0)], [0, 0, 0], 0.005);
        for (const y of [Y0 + 1.1, Y0 + 1.8]) gb.box('woodDark', dx * (alongZ ? 0.8 : 1), 0.04, dz * (alongZ ? 1 : 0.8), p(y), [0, 0, 0], 0.004);
        gb.box('plaster', alongZ ? 0.12 : len, 0.82, alongZ ? len : 0.12, p(Y0 + 2.2 + 0.41 + 0.2), [0, 0, 0], 0.01);
      };
      for (let i = 0; i < 3; i++) bay(-4.15, Z0 + 0.55 + i * 1.1, 1.1, true), bay(4.15, Z0 + 0.55 + i * 1.1, 1.1, true);
      for (const sg of [-1, 1]) for (let i = 0; i < 3; i++) bay(sg * (1.65 + i * 0.95 + 0.35), 3.2, 0.95, false);
      // ceiling beams
      for (const z of BEAM_Z) gb.box('woodDark', BEAM_LEN, 0.22, 0.26, [0, CEIL - 0.11, z], [0, 0, 0], 0.02);
      // altar (saidan) with a kamidana shrine, mirror, sake, rice, sakaki and candles
      gb.box('woodDark', 3.0, 0.3, 1.0, [0, Y0 + 0.15, 0.55], [0, 0, 0], 0.02);
      gb.box('wood', 2.8, 0.06, 0.9, [0, Y0 + 0.33, 0.55], [0, 0, 0], 0.01);
      gb.box('wood', 0.9, 0.5, 0.5, [0, Y0 + 0.61, 0.45], [0, 0, 0], 0.02);
      gb.box('woodDark', 1.1, 0.08, 0.7, [0, Y0 + 0.9, 0.45], [0, 0, 0.0], 0.02);
      gb.add('bronze', new THREE.CylinderGeometry(0.16, 0.16, 0.025, 28), [0, Y0 + 0.62, 0.73], [Math.PI / 2, 0, 0]);
      for (const sg of [-1, 1]) {
        gb.add('sake', lathe([[0, 0], [0.055, 0], [0.06, 0.12], [0.04, 0.2], [0.018, 0.26], [0.02, 0.3], [0, 0.3]], 14), [sg * 0.95, Y0 + 0.36, 0.5]);
        gb.add('white', lathe([[0, 0], [0.12, 0], [0.1, 0.07], [0.05, 0.14], [0, 0.17]], 16), [sg * 1.2, Y0 + 0.36, 0.5]);
        gb.add('bronze', lathe([[0, 0], [0.05, 0], [0.045, 0.14], [0.06, 0.2], [0, 0.2]], 12), [sg * 1.4, Y0 + 0.36, 0.45]);
        for (let i = 0; i < 6; i++) gb.add('sakaki', new THREE.SphereGeometry(0.09, 10, 8), [sg * 1.4 + (rand() - 0.5) * 0.18, Y0 + 0.62 + i * 0.07, 0.45 + (rand() - 0.5) * 0.1], [0, 0, 0], [1.2, 0.5, 1]);
        gb.add('candle', new THREE.CylinderGeometry(0.02, 0.02, 0.2, 8), [sg * 0.6, Y0 + 0.46, 0.8]);
      }
      // offering table (sanbō) with fruit, salt and a bowl of rice
      gb.box('woodDark', 1.5, 0.4, 0.7, [0, Y0 + 0.2, 1.75], [0, 0, 0], 0.02);
      gb.box('wood', 1.56, 0.05, 0.76, [0, Y0 + 0.42, 1.75], [0, 0, 0], 0.01);
      for (let i = 0; i < 4; i++) gb.add('fruit', new THREE.SphereGeometry(0.075, 12, 10), [-0.5 + i * 0.12 + (i % 2) * 0.03, Y0 + 0.52, 1.7 + (i % 2) * 0.08]);
      gb.add('white', new THREE.ConeGeometry(0.07, 0.1, 14), [0.45, Y0 + 0.5, 1.7]);
      gb.add('white', lathe([[0, 0], [0.07, 0], [0.09, 0.08], [0.06, 0.09], [0, 0.07]], 14), [0.7, Y0 + 0.45, 1.8]);
      const grp = gb.toGroup(intact, false);
      grp.children.forEach((m) => { m.castShadow = m.name === 'woodDark' || m.name === 'plaster'; });
      add(grp, 7);
    }
    // ================= per-era lamps and furnishing =================
    const lampSpots: V3[] = [[-2.4, 0, 1.0], [2.4, 0, 1.0], [-2.4, 0, 2.5], [2.4, 0, 2.5]];
    {  // Modern: electric pendant globes + red runner
      const m = { glass: this.mk(1, { color: 0x1c1f22, emissive: 0xdfeaff, emissiveIntensity: 1.25, roughness: 0.25, clearcoat: 1 }), steel: this.mk(1, { color: 0xa9b2b8, metalness: 0.9, roughness: 0.35 }), cloth: this.mk(1, { color: 0xb02a1a, map: tex('cloth_red_color', 1, 3, true), roughness: 0.95 }) };
      const gb = new GeoBuilder();
      for (const [x, , z] of lampSpots) { gb.add('steel', new THREE.CylinderGeometry(0.008, 0.008, 0.3, 6), [x, CEIL - 0.26 - 0.01, z]); gb.add('glass', new THREE.SphereGeometry(0.2, 18, 14), [x, CEIL - 0.56, z]); gb.add('steel', new THREE.CylinderGeometry(0.06, 0.06, 0.06, 12), [x, CEIL - 0.35, z]); }
      gb.add('cloth', new THREE.PlaneGeometry(1.3, 2.9).rotateX(-Math.PI / 2), [0, Y0 + 0.025, 2.0]);
      add(gb.toGroup(m, false), 1);
    }
    {  // Edo: paper chōchin + straw tatami
      const m = { paper: this.mk(2, { color: 0xf1dcae, emissive: 0xffa24a, emissiveIntensity: 1.1, roughness: 0.8, side: THREE.DoubleSide }), band: this.mk(2, { color: 0x1a120c, roughness: 0.6 }), tatami: this.mk(2, { color: 0x9a9462, roughness: 1, map: tex('wood_color', 4, 1, true) }), edge: this.mk(2, { color: 0x1c2a22, roughness: 0.9 }) };
      const gb = new GeoBuilder();
      for (const [x, , z] of lampSpots) {
        gb.add('paper', lathe([[0, 0], [0.12, 0.02], [0.19, 0.12], [0.2, 0.22], [0.17, 0.33], [0.1, 0.4], [0, 0.42]], 18), [x, CEIL - 0.9, z]);
        gb.add('band', new THREE.CylinderGeometry(0.1, 0.1, 0.03, 12), [x, CEIL - 0.47, z]); gb.add('band', new THREE.CylinderGeometry(0.1, 0.12, 0.03, 12), [x, CEIL - 0.9, z]);
        gb.add('band', new THREE.CylinderGeometry(0.006, 0.006, 0.4, 5), [x, CEIL - 0.28, z]);
      }
      for (const sx of [-1, 1]) for (let i = 0; i < 2; i++) { gb.box('tatami', 1.7, 0.05, 1.2, [sx * 2.2, Y0 + 0.055, 0.95 + i * 1.3], [0, 0, 0], 0.01); gb.box('edge', 1.72, 0.052, 0.04, [sx * 2.2, Y0 + 0.057, 0.95 + i * 1.3 + 0.6], [0, 0, 0], 0.005); }
      add(gb.toGroup(m, false), 2);
    }
    {  // Meiji: brass gas lamps + benches + carpet
      const m = { brass: this.mk(4, { color: 0xb08a40, metalness: 0.9, roughness: 0.35 }), glass: this.mk(4, { color: 0x2a2410, emissive: 0xffe29a, emissiveIntensity: 1.1, roughness: 0.1, clearcoat: 1, transparent: true, opacity: 0.9 }), wood: this.mk(4, { color: 0x5a3b24, roughness: 0.5, clearcoat: 0.4 }), carpet: this.mk(4, { color: 0x6a1f24, map: tex('cloth_red_color', 1, 3, true), roughness: 1 }) };
      const gb = new GeoBuilder();
      for (const [x, , z] of lampSpots) { gb.add('brass', new THREE.CylinderGeometry(0.01, 0.01, 0.34, 6), [x, CEIL - 0.3, z]); gb.add('brass', new THREE.CylinderGeometry(0.07, 0.04, 0.12, 12), [x, CEIL - 0.52, z]); gb.add('glass', new THREE.CylinderGeometry(0.1, 0.07, 0.3, 14, 1, true), [x, CEIL - 0.7, z]); gb.add('brass', new THREE.ConeGeometry(0.05, 0.1, 10), [x, CEIL - 0.9, z], [Math.PI, 0, 0]); }
      for (const sx of [-1, 1]) { gb.box('wood', 0.5, 0.06, 1.8, [sx * 3.4, Y0 + 0.45, 2.3], [0, 0, 0], 0.01); for (const dz of [-0.7, 0.7]) gb.box('wood', 0.46, 0.45, 0.06, [sx * 3.4, Y0 + 0.22, 2.3 + dz], [0, 0, 0], 0.01); gb.box('wood', 0.06, 0.45, 1.8, [sx * 3.62, Y0 + 0.72, 2.3], [0, 0, 0], 0.01); }
      gb.add('carpet', new THREE.PlaneGeometry(1.4, 2.9).rotateX(-Math.PI / 2), [0, Y0 + 0.025, 2.0]);
      add(gb.toGroup(m, false), 4);
    }

    // ================= small kitsune pair at the altar =================
    for (const sg of [-1, 1]) {
      const fx = buildKitsune(sg < 0 ? 'jewel' : 'key', 1 + idx, sg > 0).toGroup(this.matMap as Record<string, THREE.Material>, false);
      fx.position.set(sg * 2.45, Y0, 1.35); fx.scale.setScalar(0.55); fx.rotation.y = -sg * 0.18;
      add(fx, 15);
      const [cx, cz] = wp(sg * 2.45, 1.35); this.world.colliders.addObb(cx, cz, 0.38 * sc, 0.42 * sc, yaw, 15, h.oy + (Y0 + 0.9) * sc);
    }

    // ================= Reclaimed Future (mask 8): ruin =================
    {
      const gb = new GeoBuilder();
      // rotted floor boards: some missing, some warped
      const nb = 24, bw = 8.2 / nb;
      for (let i = 0; i < nb; i++) {
        const x = -4.1 + (i + 0.5) * bw;
        if (rand() < 0.14) continue;
        const len = rand() < 0.2 ? 1.2 + rand() * 1.5 : 3.3, z = rand() < 0.2 ? Z0 + 0.2 + rand() * 2.4 : ZC;
        gb.box('floor', bw - 0.012, 0.045, len, [x, Y0 + 0.02 + (rand() - 0.5) * 0.015, z], [(rand() - 0.5) * 0.05, 0, (rand() - 0.5) * 0.04], 0.006);
      }
      gb.box('wood', 8.4, 0.05, 3.5, [0, Y0 + 0.002, ZC], [0, 0, 0], 0.005); // sub-floor so gaps show dark timber, not sky
      // broken walls: random wainscot heights, leaning frames, torn paper, patchy plaster
      const bay = (cx: number, cz: number, len: number, alongZ: boolean) => {
        const dx = alongZ ? 0.14 : len, dz = alongZ ? len : 0.14, hgt = 0.15 + rand() * 0.55, lean = (rand() - 0.5) * 0.12;
        gb.box('wood', dx, hgt, dz, [cx, Y0 + hgt / 2, cz], [0, 0, 0], 0.012);
        for (const e of [-1, 1]) if (rand() < 0.7) { const fh = 0.6 + rand() * 1.6; gb.box('woodDark', alongZ ? 0.1 : 0.06, fh, alongZ ? 0.06 : 0.1, [cx + (alongZ ? 0 : e * (len / 2 - 0.03)), Y0 + fh / 2 + 0.3, cz + (alongZ ? e * (len / 2 - 0.03) : 0)], alongZ ? [lean, 0, 0] : [0, 0, lean], 0.005); }
        if (rand() < 0.3) gb.box('paper', alongZ ? 0.04 : len * 0.6, 0.7, alongZ ? len * 0.6 : 0.04, [cx, Y0 + 1.1, cz], [0, 0, 0], 0.004);
        if (rand() < 0.6) { const ph = 0.3 + rand() * 0.6; gb.box('plaster', alongZ ? 0.12 : len * (0.5 + rand() * 0.5), ph, alongZ ? len * (0.5 + rand() * 0.5) : 0.12, [cx, CEIL - 0.1 - ph / 2, cz], [0, 0, (rand() - 0.5) * 0.1], 0.01); }
      };
      for (let i = 0; i < 3; i++) bay(-4.15, Z0 + 0.55 + i * 1.1, 1.1, true), bay(4.15, Z0 + 0.55 + i * 1.1, 1.1, true);
      for (const sg of [-1, 1]) for (let i = 0; i < 3; i++) bay(sg * (1.65 + i * 0.95 + 0.35), 3.2, 0.95, false);
      // altar: collapsed side, dead sakaki, fallen cracked mirror, rotten offering table
      gb.box('woodDark', 3.0, 0.3, 1.0, [0, Y0 + 0.14, 0.55], [0, 0, 0.07], 0.02);
      gb.box('wood', 0.9, 0.5, 0.5, [-0.2, Y0 + 0.55, 0.5], [0, 0.2, 0.18], 0.02);
      gb.box('woodDark', 1.1, 0.08, 0.7, [-0.1, Y0 + 0.82, 0.5], [0, 0.2, 0.2], 0.02);
      gb.add('bronze', new THREE.CylinderGeometry(0.16, 0.16, 0.02, 24), [0.5, Y0 + 0.04, 1.1], [0.15, 0, 0.1]);
      for (const sg of [-1, 1]) for (let i = 0; i < 5; i++) gb.add('dead', new THREE.SphereGeometry(0.07, 8, 6), [sg * 1.4 + (rand() - 0.5) * 0.3, Y0 + 0.4 + rand() * 0.2, 0.45 + (rand() - 0.5) * 0.2], [0, 0, 0], [1.2, 0.4, 1]);
      gb.box('woodDark', 1.5, 0.4, 0.7, [0.3, Y0 + 0.17, 1.9], [0.0, 0.35, -0.12], 0.02);
      // fallen lanterns: a rusted lamp housing on its side, a split chōchin, glass shards
      gb.add('rust', new THREE.CylinderGeometry(0.16, 0.2, 0.34, 14), [-1.7, Y0 + 0.17, 1.6], [0.0, 0.0, Math.PI / 2 - 0.2]);
      gb.add('rust', new THREE.CylinderGeometry(0.012, 0.012, 1.2, 5), [-1.0, Y0 + 0.02, 1.5], [Math.PI / 2, 0.4, 0]);
      gb.add('paperTorn', lathe([[0.18, 0], [0.2, 0.12], [0.18, 0.24]], 12, ), [1.9, Y0 + 0.2, 2.4], [0, 0, 1.3]);
      for (let i = 0; i < 14; i++) gb.add('glass', new THREE.TetrahedronGeometry(0.03 + rand() * 0.04), [-2.4 + rand() * 4.8, Y0 + 0.03, 0.4 + rand() * 2.6], [rand() * 3, rand() * 3, rand() * 3], [1, 0.25, 1]);
      // one lamp still hanging by a rusted chain, tilted
      gb.add('rust', new THREE.CylinderGeometry(0.01, 0.01, 0.5, 5), [2.4, CEIL - 0.25, 1.0], [0, 0, 0.35]);
      gb.add('rust', new THREE.CylinderGeometry(0.1, 0.14, 0.2, 12), [2.5, CEIL - 0.55, 1.0], [0, 0, 0.35]);
      // debris from the roof: tile and plank pieces on the floor, a heap under the hole
      for (let i = 0; i < 22; i++) { const a = rand() * 6.283, r = Math.sqrt(rand()) * 1.2; gb.box('woodDark', 0.12 + rand() * 0.5, 0.05 + rand() * 0.06, 0.08 + rand() * 0.12, [-0.9 + Math.cos(a) * r, Y0 + 0.05 + rand() * 0.08, 1.7 + Math.sin(a) * r], [rand() * 0.5, rand() * 3, rand() * 0.5], 0.006); }
      const grp = gb.toGroup(ruin, false);
      grp.children.forEach((m) => { m.castShadow = false; });
      add(grp, 8);
    }
    // ruined ceiling beams (animated parts); the intact ones are merged into the common group above
    {
      const half = new THREE.BoxGeometry(BEAM_LEN / 2 - 0.05, 0.22, 0.26), whole = new THREE.BoxGeometry(BEAM_LEN, 0.22, 0.26);
      const rg = new THREE.Group(); rg.name = 'ruin-beams';
      const part = (geo: THREE.BufferGeometry, x: number, z: number, motion: Motion, delay: number, pivot: V3, axis: V3, angle: number, move: V3): void => {
        const mesh = new THREE.Mesh(geo, ruin.wood); mesh.castShadow = false; mesh.receiveShadow = true;
        const p0 = new THREE.Vector3(x, CEIL - 0.11, z);
        mesh.position.copy(p0); rg.add(mesh);
        h.beams.push({ mesh, motion, delay, p0, pivot: new THREE.Vector3(...pivot), axis: new THREE.Vector3(...axis).normalize(), angle, move: new THREE.Vector3(...move), prevT: 0, size: motion === 'fall' ? 1.1 : 0.5 });
      };
      const zb = BEAM_Z;
      part(whole, 0, zb[0], 'creak', 0.00, [X1, CEIL, zb[0]], [0, 0, 1], 0.07, [0, 0, 0]);
      part(whole, 0, zb[1], 'fall', 0.06, [0, CEIL - 0.11, zb[1]], [0.05, 1, 0.03], 0.16, [0, -(CEIL - 0.11 - (Y0 + 0.12)), 0.1]);
      part(whole, 0, zb[2], 'swing', 0.14, [-X1, CEIL, zb[2]], [0, 0, 1], -0.34, [0, 0, 0]);
      part(half, -BEAM_LEN / 4 - 0.05, zb[3], 'fall', 0.22, [-BEAM_LEN / 4, CEIL - 0.11, zb[3]], [0.02, 1, 0.1], -0.22, [0.35, -(CEIL - 0.11 - (Y0 + 0.12)), 0.0]);
      part(half, BEAM_LEN / 4 + 0.05, zb[3], 'swing', 0.26, [X1, CEIL, zb[3]], [0, 0, 1], 0.22, [0, 0, 0]);
      part(whole, 0, zb[4], 'creak', 0.3, [-X1, CEIL, zb[4]], [0, 0, 1], -0.05, [0, 0, 0]);
      add(rg, 8);
      // the fully fallen beam blocks the floor at low height (jump over it)
      const fb = h.beams[1], [cx, cz] = wp(fb.move.x, zb[1] + fb.move.z);
      this.world.colliders.addObb(cx, cz, BEAM_LEN / 2 * sc, 0.16 * sc, yaw + fb.angle, 8, h.oy + (Y0 + 0.4) * sc);
    }
    // overgrowth instances (grow materials: scale 0 outside the Reclaimed Future, so they build up with the timelapse)
    {
      const tone = (r: number, g2: number, b: number) => new THREE.Color(r * (0.8 + rand() * 0.4), g2 * (0.8 + rand() * 0.4), b * (0.8 + rand() * 0.4));
      const P = new THREE.Vector3(), put = (list: Item[], lx: number, ly: number, lz: number, sx: number, sy: number, col: THREE.Color, tilt?: THREE.Vector3) => {
        toWorld(h, lx, ly, lz, P); list.push({ x: P.x, y: P.y, z: P.z, yaw: rand() * 6.283, sx: sx * sc, sy: sy * sc, sz: sx * sc, tilt, c: col });
      };
      for (let i = 0; i < 42; i++) put(items.moss, -3.9 + rand() * 7.8, Y0 + 0.03, Z0 + 0.1 + rand() * 3.1, 0.7 + rand() * 1.1, 0.6 + rand() * 0.5, tone(0.5, 0.66, 0.45));
      for (let i = 0; i < 38; i++) put(items.grass, -3.9 + rand() * 7.8, Y0, Z0 + 0.1 + rand() * 3.1, 0.8 + rand() * 0.8, 0.8 + rand() * 0.8, tone(0.9, 1.0, 0.6));
      for (let i = 0; i < 20; i++) put(items.fern, -3.8 + rand() * 7.6, Y0, Z0 + 0.2 + rand() * 3.0, 0.8 + rand() * 0.7, 0.8 + rand() * 0.6, tone(0.85, 1.0, 0.75));
      // vines pushing through the walls and hanging from the beams and the hole's edge
      for (let i = 0; i < 16; i++) { const sg = rand() < 0.5 ? -1 : 1, z = Z0 + 0.3 + rand() * 2.9; put(items.vine, sg * 4.12, Y0, z, 0.9, 1.4 + rand() * 1.6, tone(0.85, 1.0, 0.7), new THREE.Vector3(-sg * 0.25, 1, 0).normalize()); }
      for (let i = 0; i < 10; i++) put(items.vine, -3.5 + rand() * 7, CEIL - 0.1, BEAM_Z[Math.floor(rand() * 5)], 0.8, 0.7 + rand() * 1.6, tone(0.85, 1.0, 0.7), new THREE.Vector3(0, -1, 0));
      for (let i = 0; i < 6; i++) put(items.vine, -0.9 + (rand() - 0.5) * 1.8, Y0 + 0.3, 0.45, 0.8, 0.6 + rand() * 0.8, tone(0.85, 1.0, 0.7));   // up over the altar
      for (let i = 0; i < 3; i++) put(items.moss, -0.2 + (rand() - 0.5) * 2, Y0 + 0.34, 0.5 + (rand() - 0.5) * 0.6, 0.5, 0.8, tone(0.5, 0.66, 0.45));
    }

    // ---------- roof hole + light shafts + dust ----------
    h.holeX = -0.9; h.holeZ = 1.9; h.holeR = 1.7;
    for (const [dx, dz, r] of [[-0.9, 1.9, 1.5], [1.9, 0.7, 0.55]] as const) {
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
        uniforms: { uAmt: { value: 0 }, uTime: sharedUniforms.uTime, uSeed: { value: dx * 3.1 + dz } },
        vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
        fragmentShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; uniform float uAmt; uniform float uTime; uniform float uSeed;'
          + 'void main(){ float edge = pow(abs(dot(normalize(vN), normalize(vV))), 1.6); float fall = smoothstep(0.0, 0.25, vUv.y) * (0.45 + 0.55 * vUv.y);'
          + ' float n = 0.75 + 0.25 * sin(vUv.x * 18.0 + uTime * 0.4 + uSeed) * sin(vUv.y * 5.0 - uTime * 0.25);'
          + ' gl_FragColor = vec4(vec3(1.0, 0.92, 0.7) * uAmt * edge * fall * n * 0.34, 1.0); }',
      });
      const mesh = new THREE.Mesh(new THREE.CylinderGeometry(r * sc, r * sc * 1.08, 1, 22, 1, true), mat);
      mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 5; mesh.userData = { dx, dz, r };
      this.world.group.add(mesh); h.shafts.push({ mesh, mat });
    }
    {  // drifting dust motes / pollen inside the hall (all eras; denser, greener in the ruin)
      const n = 80, pos = new Float32Array(n * 3), ph = new Float32Array(n);
      for (let i = 0; i < n; i++) { toWorld(h, (rand() * 2 - 1) * 3.9, Y0 + 0.3 + rand() * 2.8, Z0 + 0.1 + rand() * 3.1, this.tmp); pos.set([this.tmp.x, this.tmp.y, this.tmp.z], i * 3); ph[i] = rand() * 6.283; }
      const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('aPh', new THREE.BufferAttribute(ph, 1));
      const mat = new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
        uniforms: { uTime: sharedUniforms.uTime, uAmt: { value: 0 }, uScale: { value: 1 } },
        vertexShader: 'attribute float aPh; uniform float uTime; uniform float uScale; varying float vA; void main(){ vec3 p = position + vec3(sin(uTime*0.3+aPh*2.0), cos(uTime*0.22+aPh*3.0)*0.5, cos(uTime*0.27+aPh)) * 0.25; vec4 mv = modelViewMatrix * vec4(p,1.0); gl_Position = projectionMatrix * mv; gl_PointSize = clamp(uScale * (3.0 + 2.0*sin(aPh*5.0)) * 90.0 / -mv.z, 1.0, 6.0); vA = 0.5 + 0.5*sin(uTime*0.6+aPh*4.0); }',
        fragmentShader: 'uniform float uAmt; varying float vA; void main(){ float d = length(gl_PointCoord - 0.5); float a = smoothstep(0.5, 0.0, d); gl_FragColor = vec4(vec3(1.0,0.92,0.7) * a * vA * (0.25 + 0.5 * uAmt), 1.0); }',
      });
      h.motes = new THREE.Points(geo, mat); h.moteMat = mat; h.motes.frustumCulled = false; h.motes.visible = false;
      this.world.group.add(h.motes);
    }
    this.halls.push(h);
    this.apply(h, 0, false);
  }

  // ---------- animation ----------
  /** hole + beams + shafts for a hall at ruin amount `a` (0 intact .. 1 ruined) */
  private apply(h: Hall, a: number, impacts: boolean): void {
    h.amt = a;
    const hl = holeUniforms.uHoles.value[h.idx];
    const e = 1 - Math.pow(1 - Math.min(1, a * 1.15), 3);
    toWorld(h, h.holeX, 0, h.holeZ, this.tmp);
    hl.set(this.tmp.x, this.tmp.z, h.holeR * h.sc * e, h.oy + (CEIL + 0.1) * h.sc);
    const cast = a < 0.3;
    for (const m of h.roofMeshes) m.castShadow = cast;
    for (const b of h.beams) {
      const t = THREE.MathUtils.clamp((a - b.delay) / (1 - b.delay), 0, 1), k = ease(b.motion, t);
      this.qa.setFromAxisAngle(b.axis, b.angle * k);
      this.tmp.copy(b.p0).sub(b.pivot).applyQuaternion(this.qa).add(b.pivot).addScaledVector(b.move, k);
      b.mesh.position.copy(this.tmp); b.mesh.quaternion.copy(this.qa);
      if (impacts && b.motion === 'fall' && b.prevT < 0.66 && t >= 0.66 && this.onImpact) {
        toWorld(h, b.p0.x + b.move.x, Y0, b.p0.z + b.move.z, this.tmp2); this.onImpact(this.tmp2.x, this.tmp2.y, this.tmp2.z, b.size * h.sc * 2);
      }
      b.prevT = t;
    }
    for (const s of h.shafts) s.mat.uniforms.uAmt.value = a > 0.4 ? Math.min(1, (a - 0.4) / 0.5) : 0;
    h.moteMat.uniforms.uAmt.value = a;
  }

  private applyRoof(r: RoofRuin, a: number): void {
    r.amt = a;
    const g = r.spec.g, hl = holeUniforms.uHoles.value[r.idx], e = 1 - Math.pow(1 - Math.min(1, a * 1.15), 3);
    hl.set(g.position.x, g.position.z, r.spec.radius * r.spec.sc * e, g.position.y + r.spec.yMin * r.spec.sc);
    for (const m of r.meshes) m.castShadow = a < 0.3;
  }

  /** commit an era: static pose (the ruin at 1 equals the end of the animation) */
  settle(era: number): void { for (const h of this.halls) this.apply(h, era === 3 ? 1 : 0, false); for (const r of this.roofRuins) this.applyRoof(r, era === 3 ? 1 : 0); }

  /** timelapse step: the hall's own distance from the origin sets when its collapse starts / finishes (matches the shader blend) */
  animate(a: number, b: number, mix: number, origin: THREE.Vector3, reach: number): void {
    for (const h of this.halls) {
      const sH = Math.min(1, h.center.distanceTo(origin) / reach) * 0.5;
      let amt = h.amt;
      if (b === 3 && a !== 3) amt = THREE.MathUtils.clamp((mix - sH - 0.2) / 0.5, 0, 1);              // forward: falls after the room switches
      else if (a === 3 && b !== 3) amt = 1 - THREE.MathUtils.clamp(mix / (sH + 0.22), 0, 1);          // backward: rewinds before the intact room reappears
      else amt = 0;
      if (amt !== h.amt) this.apply(h, amt, b === 3);
    }
    for (const r of this.roofRuins) {
      const sH = Math.min(1, r.center.distanceTo(origin) / reach) * 0.5;
      let amt = 0;
      if (b === 3 && a !== 3) amt = THREE.MathUtils.clamp((mix - sH - 0.2) / 0.5, 0, 1);
      else if (a === 3 && b !== 3) amt = 1 - THREE.MathUtils.clamp(mix / (sH + 0.22), 0, 1);
      if (amt !== r.amt) this.applyRoof(r, amt);
    }
  }

  /** per frame: pooled hall light, shaft orientation, dust visibility; returns how far inside a hall the player is (for dimming) */
  update(dt: number, cam: THREE.Vector3, sunDir: THREE.Vector3, lampColor: THREE.Color, eraLit: number): void {
    this.time += dt; this.sunDir.copy(sunDir);
    let best: Hall | null = null, bd = 1e9;
    for (const h of this.halls) {
      const d = h.center.distanceTo(cam), near = d < 30 * Math.max(1, h.sc);
      h.motes.visible = near; h.moteMat.uniforms.uScale.value = h.sc;
      if (d < bd) { bd = d; best = h; }
      for (const s of h.shafts) {
        s.mesh.visible = near && h.amt > 0.4;
        if (!s.mesh.visible) continue;
        if (this.shaftSun.distanceToSquared(sunDir) > 1e-6 || s.mesh.userData.h !== h) {
          s.mesh.userData.h = h;
          const top = toWorld(h, s.mesh.userData.dx, CEIL + 0.1, s.mesh.userData.dz, this.tmp), floorY = h.oy + Y0 * h.sc, L = Math.max(0.5, (top.y - floorY) / Math.max(0.15, sunDir.y));
          s.mesh.scale.set(1, L, 1);
          s.mesh.quaternion.setFromUnitVectors(this.up, sunDir);
          s.mesh.position.copy(top).addScaledVector(sunDir, -L / 2);
        }
      }
    }
    this.shaftSun.copy(sunDir);
    this.nearestRuin = best ? best.amt : 0;
    // one real light for the hall the player is closest to: warm lamp light (dim and flickering in the ruin)
    if (best && bd < 16 * Math.max(1, best.sc)) {
      toWorld(best, 0, Y0 + 2.2, ZC, this.light.position);
      const prox = 1 - THREE.MathUtils.smoothstep(bd, 7 * best.sc, 16 * best.sc), lit = eraLit * (1 - 0.8 * best.amt) * (1 + 0.12 * Math.sin(this.time * 9 + 2.0 * Math.sin(this.time * 2.3)) * best.amt);
      this.lampLit += (prox * lit - this.lampLit) * Math.min(1, dt * 6);
      this.light.color.copy(lampColor); this.light.intensity = 11 * this.lampLit; this.light.distance = 10 * best.sc;
    } else { this.lampLit *= 0.9; this.light.intensity = 11 * this.lampLit; }
  }

  dispose(): void { for (const m of this.owned) m.dispose(); for (const t of texCache.values()) t.dispose(); texCache.clear(); this.halls.forEach((h) => { h.motes.geometry.dispose(); h.moteMat.dispose(); h.shafts.forEach((s) => { s.mesh.geometry.dispose(); s.mat.dispose(); }); }); }
}
