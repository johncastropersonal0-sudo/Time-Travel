import { GATES, Garden, gardenPoint } from './Garden';
import { DECK, GardenTrail } from './GardenTrail';
import * as THREE from 'three';
import { MountainPath, type Nearest } from './MountainPath';
import { Relief, SOUTH, type Terrace } from './Relief';
import type { AssetManager } from '../core/AssetManager';
import { applyPBRSet, ERA_BITS, patchWeathering } from '../materials/Weathering';
import { createMaterials, type Mats } from '../materials/Materials';
import { Colliders } from '../core/Colliders';
import { GeoBuilder } from '../core/Geo';
import { buildKitsuneMeshes } from './Kitsune';
import { mulberry32, smooth, vnoise } from '../core/noise';
import { ToriiGroup, buildOtorii, makeInscriptionAtlas, type ToriiInstance } from './Torii';
import { Interiors } from './Interiors';
import { ContactBlobs, type BlobSpot } from './ContactBlobs';
import { TreeGrowth } from './TreeGrowth';
import { buildOvergrowth } from './Overgrowth';
import { GateRuins, type GateSlot } from './GateRuins';
import { ERA_COUNT, eraBits, packAt } from '../packs/registry';
import { buildRomon, buildHonden, buildTemizuya, type Building } from './Buildings';
import { buildLanterns, buildKitsune, buildOmokaru, buildBoulders, buildLeafLitter, type LanternSpot, type FoxAttribute } from './Props';
import { Forest } from './Forest';
import { Countryside } from './Countryside';
import { FutureEdge } from './FutureEdge';
import { loadLanternModel, type LanternModel } from './LanternModel';
import { buildGrandGate, GRAND_ERAS, loadToriiModel, type ToriiModel } from './ToriiModel';
import { RuinedCity } from './RuinedCity';
import { buildEraProps, type EraProp } from './EraProps';
import { Blossoms } from './Blossoms';
import { Roadside } from './Roadside';
import type { ValleySites } from './FarLand';
import { buildUndergrowth } from './Undergrowth';
import { ERA_GROUND } from '../materials/Materials';

/** `aside`: not on the main path */
export interface Landmark { id: string; en: string; ja: string; x: number; z: number; yaw: number; s: number; aside?: boolean }

export const BOUNDS = { x0: -340, x1: 150, z0: -760, z1: 90 };
/** the walkable margin of open hills beyond BOUNDS. In the Reclaimed Future a natural barrier (bamboo, rock faces, fallen cedars, collapsed walls) stands near FAR - 12. */
export const FAR = 340;
const STEP_HEIGHT = 0.45; // max climbable ledge for the controller
const STAIR_DEPTH = 1.1;  // stone block thickness so no gap shows under treads

/** One persistent mountain: heightfield terrain + stair/landing instancing along the shared path. */
export class World {
  readonly path = new MountainPath();
  private relief!: Relief;
  readonly group = new THREE.Group();
  readonly landmarks: Landmark[] = [];
  readonly pond = new THREE.Vector3();
  /** the side path to the koi garden and the lookout */
  trail!: GardenTrail;
  readonly colliders = new Colliders();
  readonly lanterns: THREE.Vector3[] = [];
  /** per-lantern snuffed flag (1 = unlit), index-aligned with `lanterns` */
  lanternOff!: THREE.InstancedBufferAttribute;
  readonly lamps: THREE.Vector3[] = [];
  /** the water pavilion, the three halls and the middle of the great gate, for what visitors do there (story/Rites.ts) */
  /** every gate of the line in the order they were laid out: place along the path, right and forward directions, eras (bits) */
  readonly gateLine: { s: number; x: number; y: number; z: number; rx: number; rz: number; tx: number; tz: number; mask: number }[] = [];
  readonly shrine = { basin: null as THREE.Object3D | null, halls: [] as THREE.Object3D[], gate: new THREE.Vector3() };
  eraProps: EraProp[] = [];
  blossoms!: Blossoms;
  private mossEdge = new THREE.MeshStandardMaterial({ color: 0x5d7a22, roughness: 1 });
  valley!: ValleySites;
  torii!: ToriiGroup;
  /** levelled shelves: nothing is planted within `r`; the ground is level within `flat` and eases back over `blend` metres */
  private pads: { x: number; z: number; r: number; flat: number; blend: number; y: number }[] = [];
  private disposables: { dispose(): void }[] = [];
  mats!: Mats;
  forest!: Forest;
  /** villages, farms, fields and groves on the hills all around */
  country!: Countryside;
  toriiCount = 0;
  ruins!: GateRuins;
  interiors!: Interiors;
  /** world positions of the kitsune statues (debug views and close-up checks) */
  readonly kitsune: { x: number; y: number; z: number; yaw: number }[] = [];
  /** metres within which the villages are drawn in full (quality tier) */
  countryReach = 260;
  private edge?: FutureEdge;
  private lanternModel: LanternModel | null = null;
  private toriiModel: ToriiModel | null = null;
  private kitsuneLod: { fine: THREE.Mesh; coarse: THREE.Mesh; x: number; y: number; z: number }[] = [];

  constructor(private assets: AssetManager) {
    this.buildLandmarks();
  }

  // ---------- height model ----------
  /** the land, the same in every era: the hills, the levelled shelves of the shrines and the garden, and the bed of the side path */
  private landAt(x: number, z: number, n = this.path.nearest(x, z)): number {
    let h = this.relief.height(x, z, n);
    for (const p of this.pads) h += (p.y - h) * (1 - smooth(p.flat, p.flat + p.blend, Math.sqrt((x - p.x) ** 2 + (z - p.z) ** 2)));
    return this.trail.shape(x, z, h, smooth(n.hw + 0.2, n.hw + 2.6, n.d));
  }

  /** Walkable surface height: stepped stair/landing tops on the path, terrain elsewhere. */
  private near: Nearest = { d: 0, s: 0, hw: 0, py: 0, px: 0, pz: 0 };   // reused: the ground is asked for some twenty times a frame
  groundAt(x: number, z: number): number {
    const n = this.path.nearest(x, z, this.near);
    if (n.d < n.hw) return this.path.steppedY(n.s);
    const t = this.trail.top(x, z); if (t > -Infinity) return t;
    return this.landAt(x, z, n);
  }

  /** >0 on the valley (south-east) side of the path. */
  valleySide(x: number, z: number, n = this.path.nearest(x, z)): number {
    const d = Math.hypot(x - n.px, z - n.pz);
    return d > 1e-3 ? ((x - n.px) * 0.6 + (z - n.pz) * 0.8) / d : 0;
  }

  /** Terrain-only height (used for placing props off the path). */
  terrainAt(x: number, z: number): number { return this.landAt(x, z, this.path.nearest(x, z, this.near)); }

  nearPad(x: number, z: number, margin: number): boolean {
    return this.pads.some((p) => Math.hypot(x - p.x, z - p.z) < p.r + margin);
  }

  /** Point on the shared path at arc length s, offset laterally (+ = right of travel). */
  frame(s: number, lat = 0): { x: number; z: number; tx: number; tz: number; rx: number; rz: number } {
    const p = this.path.pointAt(s), t = this.path.tangentAt(s);
    return { x: p.x - t.z * lat, z: p.z + t.x * lat, tx: t.x, tz: t.z, rx: -t.z, rz: t.x };
  }

  maxStep(): number { return STEP_HEIGHT; }

  /** raised walkable floors (shrine decks, steps): oriented boxes whose top the player stands on */
  readonly floors: { cx: number; cz: number; c: number; s: number; hx: number; hz: number; y: number }[] = [];
  /** interior rooms: used to dim the light smoothly while the player is inside */
  readonly rooms: { cx: number; cz: number; c: number; s: number; hx: number; hz: number }[] = [];
  /** extra walkable surfaces that are not terrain or boxes: world (x, z) -> height, or -Infinity where not applicable */
  readonly walkers: ((x: number, z: number) => number)[] = [];
  garden!: Garden;
  addFloor(cx: number, cz: number, hx: number, hz: number, yaw: number, y: number): void { this.floors.push({ cx, cz, c: Math.cos(yaw), s: Math.sin(yaw), hx, hz, y }); }
  addRoom(cx: number, cz: number, hx: number, hz: number, yaw: number): void { this.rooms.push({ cx, cz, c: Math.cos(yaw), s: Math.sin(yaw), hx, hz }); }
  /** height the player stands at: terrain/stairs, or a raised floor when over one */
  walkAt(x: number, z: number, from?: number): number {
    let g = this.groundAt(x, z); const top = from === undefined ? Infinity : from + STEP_HEIGHT + 0.05;      // `from`: the height of the feet; a floor much higher than that (a deck overhead) is not under them
    for (const w of this.walkers) { const y = w(x, z); if (y > g && y <= top) g = y; }
    for (const f of this.floors) { const dx = x - f.cx, dz = z - f.cz; if (Math.abs(dx * f.c - dz * f.s) < f.hx && Math.abs(dx * f.s + dz * f.c) < f.hz && f.y > g && f.y <= top) g = f.y; }
    return g;
  }
  /** where the player's feet go: `walkAt` plus a short ramp at the edge of the stairs and landings, so you can step onto the path from the hills */
  footAt(x: number, z: number, from?: number): number {
    const g = this.walkAt(x, z, from), n = this.path.nearest(x, z, this.near), off = n.d - n.hw;
    return off > 0 && off < 1.2 ? Math.max(g, this.path.steppedY(n.s) - 0.1 - 0.4 * off) : g;
  }
  /** 1 while inside a room (with the room's floor under the feet), else 0 */
  insideRoom(x: number, z: number): boolean {
    for (const r of this.rooms) { const dx = x - r.cx, dz = z - r.cz; if (Math.abs(dx * r.c - dz * r.s) < r.hx && Math.abs(dx * r.s + dz * r.c) < r.hz) return true; }
    return false;
  }

  /** Courtyard-relative layout shared by landmarks and architecture. */
  private get c0(): number { return this.path.segs.find((x) => x.name === 'courtyard')!.s0; }

  private buildLandmarks(): void {
    const P = this.path;
    const seg = (n: string) => P.segs.find((x) => x.name === n)!;
    const c0 = this.c0;
    const at = (id: string, en: string, ja: string, s: number, face: 'up' | 'left' | 'right' = 'up') => {
      const f = this.frame(s);
      const d = face === 'up' ? [f.tx, f.tz] : face === 'left' ? [-f.rx, -f.rz] : [f.rx, f.rz];
      this.landmarks.push({ id, en, ja, x: f.x, z: f.z, yaw: Math.atan2(-d[0], -d[1]), s });
    };
    at('entrance', 'Entrance & Ōtorii Approach', '入口・大鳥居', seg('plaza').s0 + 8);
    at('romon', 'Rōmon Gate & Courtyard', '楼門・外拝殿', c0 - 12);
    at('honden', 'Honden & Worship Hall', '本殿・拝殿', c0 + 26, 'left');
    at('senbon', 'Senbon Torii', '千本鳥居', seg('senbon').s0 + 12);
    at('okusha', 'Okusha Inner Shrine', '奥社奉拝所', seg('okusha').s0 + 10, 'right');
    at('yotsutsuji', 'Yotsutsuji Viewpoint', '四ツ辻', seg('yotsutsuji').s0 + 20);
    at('summit', 'Ichinomine Summit', '一ノ峰', seg('summit').s0 + 12);
    const pad = (s: number, lat: number, r: number, blend: number) => {
      const f = this.frame(s, lat);
      this.pads.push({ x: f.x, z: f.z, r, flat: r, blend, y: P.smoothY(s) - 0.3 });
    };
    pad(c0 + 34, -26, 14, 10);                       // honden shelf
    pad(seg('okusha').s0 + 10, 13, 10, 9);            // okusha shelf
    // Zen koi garden shelf (fictional) beside the honden-rise
    const hr = seg('honden-rise'), sm = (hr.s0 + hr.s1) / 2, f = this.frame(sm, 46);
    const py = 39.4; this.pond.set(f.x, py, f.z);
    this.pads.push({ x: f.x, z: f.z, r: 24, flat: 21.8, blend: 7, y: py });
    this.relief = new Relief(P, [...this.pads.map((p): Terrace => [p.x, p.z, p.flat + 1, p.y]), [DECK.x, DECK.z, 9, DECK.y], [108, -96, 14, 15]]);   // the last one: the land falls away in front of the lookout
    this.landmarks.push({ id: 'koi', en: 'Zen Koi Garden (fictional)', ja: '錦鯉の庭（創作）', x: f.x, z: f.z, yaw: Math.atan2(f.rx, f.rz), s: sm, aside: true });
    // the side path starts in the gap between the last gate of the first stairs and the first of the Senbon tunnel
    const s0 = seg('senbon').s0 + 1.2, a = this.frame(s0, 1.6), rot = Math.atan2(f.rx, f.rz) + Math.PI, G = GATES;
    this.trail = new GardenTrail([a.x, P.steppedY(s0), a.z], gardenPoint(this.pond, rot, G.front.x, G.front.z + 0.6), gardenPoint(this.pond, rot, G.east.x, G.east.z - 0.6), py);
    const lk = this.trail.lookout;
    this.landmarks.push({ id: 'lookout', en: 'Valley Lookout (fictional)', ja: '見晴らし台（創作）', x: lk.x, z: lk.z, yaw: lk.yaw, s: sm, aside: true });
  }

  // ---------- geometry ----------
  async build(): Promise<void> {
    const [granite, forest] = await Promise.all([this.assets.getTextureSet('granite'), this.assets.getTextureSet('forest')]);
    this.mats = await createMaterials(this.assets);
    this.group.add(this.buildTerrain(forest));
    const base = import.meta.env.BASE_URL + 'models/';
    await Promise.all([
      loadLanternModel(base + 'lantern/').then((m) => { this.lanternModel = m; }, (err) => { console.info('lantern model not loaded, using the built-in lantern:', err); }),
      loadToriiModel(base + 'torii/').then((m) => { this.toriiModel = m; }, (err) => { console.info('big gate model not loaded, using the plain gate:', err); }),
    ]);
    this.buildStairs(granite);
    this.populate();
  }

  matMap(): Record<string, THREE.Material> {
    const m = this.mats;
    return { verm: m.verm, black: m.black, stone: m.stone, granite: m.granite, graniteRuin: m.graniteRuin, clothFox: m.clothFox, wood: m.wood, roof: m.roof, bronze: m.bronze, straw: m.straw, paper: m.paper, shide: m.shide, cloth: m.cloth, basin: m.basin, glow: m.glow };
  }

  private place(b: Building | GeoBuilder, s: number, lat: number, faceYaw: 'down' | 'toPath' | { yaw: number }, scale = 1): THREE.Group {
    const bld = b instanceof GeoBuilder ? null : b;
    const gb = bld ? bld.b : (b as GeoBuilder);
    const f = this.frame(s, lat);
    let yaw: number;
    if (faceYaw === 'down') yaw = Math.atan2(-f.tx, -f.tz);                          // local +z -> downhill (toward approaching visitor)
    else if (faceYaw === 'toPath') yaw = Math.atan2(-Math.sign(lat) * f.rx, -Math.sign(lat) * f.rz);
    else yaw = faceYaw.yaw;
    const g = gb.toGroup(this.matMap());
    g.position.set(f.x, this.groundAt(f.x, f.z), f.z);
    g.rotation.y = yaw; g.scale.setScalar(scale);
    this.group.add(g);
    if (bld) {
      const c = Math.cos(yaw), sn = Math.sin(yaw);
      const tw = (lx: number, lz: number): [number, number] => [f.x + (lx * c + lz * sn) * scale, f.z + (-lx * sn + lz * c) * scale];
      for (const ci of bld.colliders.circles) { const [wx, wz] = tw(ci.x, ci.z); this.colliders.addCircle(wx, wz, ci.r * scale); }
      for (const bx of bld.colliders.boxes) { const [wx, wz] = tw(bx.x, bx.z); this.colliders.addObb(wx, wz, bx.hx * scale, bx.hz * scale, yaw); }
    }
    return g;
  }

  private populate(): void {
    const P = this.path, seg = (n: string) => P.segs.find((x) => x.name === n)!;
    const rand = mulberry32(31337), c0 = this.c0, m = this.mats;
    // before 2126 the valley beyond the foot of the mountain is scenery, made to be seen from afar; deep, so that nobody coming back from 2126 is locked out
    this.colliders.addObb((BOUNDS.x0 + BOUNDS.x1) / 2, 266, 500, 64, 0, 7);
    // --- Ōtorii at the plaza end ---
    {
      const u = 3.0, s = seg('plaza').s0 + 26, f = this.frame(s);
      const g = buildOtorii(u, m), model = this.toriiModel, plain = model ? ERA_BITS[1] | ERA_BITS[2] : 15, y = P.steppedY(s), yaw = Math.atan2(f.tx, f.tz);
      g.position.set(f.x, y, f.z); g.rotation.y = yaw; this.shrine.gate.set(f.x, y + 2.6, f.z);
      this.group.add(g); this.eraProps.push({ obj: g, mask: plain });
      for (const sg of [-1, 1]) this.colliders.addCircle(f.x + f.rx * sg * 1.45 * u, f.z + f.rz * sg * 1.45 * u, 0.55 * u, plain);
      if (model) {                                                  // the big gate of the Modern Day and the Reclaimed Future: more to see, a wider way through
        const held: THREE.MeshStandardMaterial[] = [], big = buildGrandGate(model, { mats: held });
        big.position.set(f.x, y, f.z); big.rotation.y = yaw; this.group.add(big); this.eraProps.push({ obj: big, mask: GRAND_ERAS });
        this.disposables.push({ dispose: () => { for (const t of Object.values(model.maps)) { t.col.dispose(); t.nrm.dispose(); } for (const l of model.lods) for (const geo of Object.values(l)) geo.dispose(); for (const mt of held) mt.dispose(); } });
        for (const sg of [-1, 1]) this.colliders.addCircle(f.x + f.rx * sg * Math.abs(model.poles.x[sg < 0 ? 0 : 1]), f.z + f.rz * sg * Math.abs(model.poles.x[sg < 0 ? 0 : 1]), model.poles.r + 0.15, GRAND_ERAS);
      }
    }
    // --- Rōmon, Honden, Temizuya, Okusha, Ichinomine shrine ---
    const romon = this.place(buildRomon(), c0 + 8, 0, 'down', 1.4);
    const halls: { g: THREE.Group; sc: number; seed: number }[] = [];
    halls.push({ g: this.place(buildHonden(), c0 + 34, -26, 'toPath', 1.7), sc: 1.7, seed: 101 });
    const temizuya = this.place(buildTemizuya(), c0 + 22, 5.2, 'down', 1.5);
    halls.push({ g: this.place(buildHonden(), seg('okusha').s0 + 10, 13, 'toPath', 1.2), sc: 1.2, seed: 202 });
    halls.push({ g: this.place(buildHonden(), seg('summit').s1 - 3.5, 0, 'down', 1.1), sc: 1.1, seed: 303 });
    this.shrine.basin = temizuya; this.shrine.halls = halls.map((h) => h.g);
    // --- Kitsune pairs (guardian foxes on tiered pedestals) ---
    const fox = (s: number, lat: number, attr: FoxAttribute, facing: 'down' | 'toPath' | { yaw: number }, sc = 1) => {
      const pair = Math.floor(this.kitsune.length / 2), mirror = lat > 0;
      const g = this.place(buildKitsune(attr, pair, mirror), s, lat, facing, sc);
      const f = this.frame(s, lat);
      // distance LOD: the 1.35 cm sculpt (about 80k triangles) only within 24 m; beyond that a 3.4 cm version (about 1/15 of that); gone past 170 m
      const fine = g.children.find((c) => c.name === 'granite') as THREE.Mesh | undefined;
      if (fine) {
        const gb = new GeoBuilder(); gb.add('granite', buildKitsuneMeshes(pair, mirror, 0.034).body, [0, 0.59, 0]);
        const coarse = gb.toGroup({ granite: fine.material as THREE.Material }, false).children[0] as THREE.Mesh;
        gb.dispose(); coarse.name = 'granite-lod'; coarse.castShadow = false; coarse.visible = false; g.add(coarse);
        this.kitsuneLod.push({ fine, coarse, x: f.x, y: g.position.y, z: f.z });
      }
      this.kitsune.push({ x: f.x, y: g.position.y, z: f.z, yaw: g.rotation.y }); this.colliders.addObb(f.x, f.z, 0.65 * sc, 0.75 * sc, Math.atan2(-f.tx, -f.tz));
    };
    fox(seg('plaza').s0 + 23, -5.2, 'sheaf', 'down', 1.5); fox(seg('plaza').s0 + 23, 5.2, 'scroll', 'down', 1.5);      // the pair that greets you at the big gate, as in the benchmark photographs
    fox(c0 + 14, -3.4, 'jewel', 'down'); fox(c0 + 14, 3.4, 'key', 'down');
    fox(c0 + 31, -20, 'scroll', 'toPath', 1.1); fox(c0 + 37, -20, 'sheaf', 'toPath', 1.1);
    fox(seg('okusha').s0 + 6, 5.2, 'key', 'down', 0.9); fox(seg('okusha').s0 + 6, -5.2, 'jewel', 'down', 0.9);
    const om = this.place(buildOmokaru(), seg('okusha').s0 + 22, -4.5, 'down'); void om;
    { const f = this.frame(seg('okusha').s0 + 22, -4.5); this.colliders.addCircle(f.x - 0.9 * f.rx * -1, f.z, 0.5); this.colliders.addCircle(f.x + 0.9 * f.rx * -1, f.z, 0.5); }
    // --- Senbon Torii: dense tunnels (hundreds of instanced Myōjin gates) ---
    const gates: ToriiInstance[] = [], slots: GateSlot[] = [];
    const packs = [0, 1, 2, 3].map((i) => packAt(i));
    let gi = 0;
    const pillars: BlobSpot[] = [];
    const lay = (name: string, spacing: number, jitter: number) => {
      const sg = seg(name), n = Math.floor((sg.s1 - sg.s0 - 4) / spacing);
      for (let i = 0; i < n; i++) {
        const raw = sg.s0 + 3 + i * spacing + (rand() - 0.5) * jitter;
        const k = Math.round((raw - sg.s0) / sg.tread - 0.5), s = sg.s0 + (k + 0.5) * sg.tread;
        if (s < sg.s0 + 1 || s > sg.s1 - 1) continue;
        const f = this.frame(s), y = P.steppedY(s);
        const yaw = Math.atan2(f.tx, f.tz);
        // Per-era gate presence and condition come from each era's Data Pack (gates.keep).
        let mask = 0;
        for (let e = 0; e < ERA_COUNT; e++) { const kp = packs[e].gates.keep; if (kp === 'all' || (kp === 'every3rd' ? gi % 3 === 0 : gi % 3 !== 1)) mask |= 1 << e; }
        gi++;
        if (!mask) continue;
        this.gateLine.push({ s, x: f.x, y, z: f.z, rx: f.rx, rz: f.rz, tx: f.tx, tz: f.tz, mask });
        if (mask & 8) slots.push({ x: f.x, y, z: f.z, yaw, mask, spacing }); else gates.push({ x: f.x, y, z: f.z, yaw, mask });
        for (const side of [-1, 1]) if (mask & 7) this.colliders.addCircle(f.x + f.rx * side * 1.45, f.z + f.rz * side * 1.45, 0.2, mask & 7);
        for (const side of [-1, 1]) if (mask & 7) pillars.push({ x: f.x + f.rx * side * 1.45, z: f.z + f.rz * side * 1.45, y, yaw, mask: mask & 7 });
      }
    };
    // Real-life layout: the Senbon tunnels are packed about one gate per metre (kasagi depth 0.44 m), the climb to Yotsutsuji stays densely gated,
    // and the gates thin out above it. (Fushimi Inari is usually quoted at "over 10,000" gates along roughly 4 km; this route is a ~930 m compression,
    // so the spacing, not the headline total, is what matches. See WORLD_NOTES.md.)
    lay('senbon', 0.95, 0.12); lay('mid-stairs', 1.3, 0.2); lay('upper-stairs', 2.8, 0.5); lay('honden-rise', 1.7, 0.2);
    const atlas = makeInscriptionAtlas();
    // Reclaimed Future condition of every gate (13 variants, src/data/gates.json); whole ones go back to the plain set
    const intact: GateSlot[] = [];
    const ruins = (this.ruins = new GateRuins(slots, (x, z) => this.groundAt(x, z), m, atlas, this.colliders, intact));
    for (const g of intact) {
      gates.push({ x: g.x, y: g.y, z: g.z, yaw: g.yaw, mask: g.mask });
      const c = Math.cos(g.yaw), sn = Math.sin(g.yaw);
      for (const side of [-1, 1]) this.colliders.addCircle(g.x + c * side * 1.45, g.z - sn * side * 1.45, 0.2, 8);
      for (const side of [-1, 1]) pillars.push({ x: g.x + c * side * 1.45, z: g.z - sn * side * 1.45, y: g.y, yaw: g.yaw, mask: 8 });
    }
    this.group.add(ruins.group); this.disposables.push(ruins);
    this.toriiCount = gates.length + slots.length - intact.length;
    // gates are split into ~56 m cells so each cell is frustum-culled on its own (a single set was always drawn in full)
    const cells = new Map<string, ToriiInstance[]>();
    for (const gt of gates) { const k = `${Math.floor(gt.x / 56)}|${Math.floor(gt.z / 56)}`; const a = cells.get(k); if (a) a.push(gt); else cells.set(k, [gt]); }
    const toriiGroup = new ToriiGroup([...cells.values()], m, atlas, (i) => mulberry32(4242 + i * 17), ruins);
    this.group.add(toriiGroup.group); this.disposables.push(toriiGroup); this.torii = toriiGroup;
    // --- Ishidōrō lanterns ---
    const spots: LanternSpot[] = [];
    const lant = (s: number, lat: number, sc = 1) => {
      const f = this.frame(s, lat), y = this.groundAt(f.x, f.z);
      spots.push({ x: f.x, y, z: f.z, yaw: Math.atan2(-f.tx, -f.tz) + (rand() - 0.5) * 0.2, s: sc });
      this.lanterns.push(new THREE.Vector3(f.x, y + (this.lanternModel ? 1.62 : 1.4) * sc, f.z));
      this.colliders.addCircle(f.x, f.z, 0.34 * sc);
    };
    for (let s = c0 + 16; s < c0 + 50; s += 6) { lant(s, -6.9); if (Math.abs(s - (c0 + 22)) > 5) lant(s, 6.9); }
    for (const [name, step, lat] of [['okusha', 5, 3.2], ['yotsutsuji', 8, 5], ['summit', 6, 3.2], ['plaza', 10, 5]] as const) {
      const sg = seg(name); for (let s = sg.s0 + 3; s < sg.s1 - 2; s += step) { lant(s, -lat); lant(s, lat); }
    }
    for (let s = seg('senbon').s0 + 6; s < seg('senbon').s1 - 4; s += 15) lant(s, (rand() < 0.5 ? -1 : 1) * 2.55, 0.85);
    for (const name of ['mid-stairs', 'upper-stairs']) { const sg = seg(name); for (let s = sg.s0 + 8; s < sg.s1 - 4; s += 22) lant(s, (rand() < 0.5 ? -1 : 1) * (sg.width / 2 + 0.7), 0.9); }
    // the lanterns of the side path come last and draw from their own random numbers, so everything planted along the main path stays where it was
    const mainSpots = spots.slice();
    for (const l of this.trail.lanterns()) { const y = this.groundAt(l.x, l.z); spots.push({ ...l, y }); this.lanterns.push(new THREE.Vector3(l.x, y + (this.lanternModel ? 1.62 : 1.4) * l.s, l.z)); this.colliders.addCircle(l.x, l.z, 0.34 * l.s); }
    const lanternGroup = buildLanterns(spots, m, rand, this.lanternModel, { from: mainSpots.length, rand: mulberry32(5150) });
    this.lanternOff = lanternGroup.userData.aOff as THREE.InstancedBufferAttribute;
    for (let i = mainSpots.length; i < spots.length; i++) this.lanternOff.setX(i, 0);                     // all of them lit: they show the way
    this.group.add(lanternGroup);
    // --- boulders & leaf litter along the climb ---
    const rocks: { x: number; y: number; z: number; s: number; r: number }[] = [];
    for (let i = 0; i < 170; i++) {
      const s = rand() * P.total, sg = P.segAt(s), lat = (rand() < 0.5 ? -1 : 1) * (sg.width / 2 + 1.5 + rand() * 26), f = this.frame(s, lat);
      if (this.nearPad(f.x, f.z, 1)) continue;
      const size = 0.5 + Math.pow(rand(), 2.2) * 2.4, at = this.trail.beside(f.x, f.z, 1.7 + size);      // a boulder in the way rolls to the side
      rocks.push({ x: at.x, y: this.terrainAt(at.x, at.z), z: at.z, s: size, r: rand() * 6.28 });
    }
    this.group.add(buildBoulders(rocks, m, rand));
    const leaves: { x: number; y: number; z: number }[] = [];
    for (let i = 0; i < 200; i++) { // sparse, intentional scatter
      const s = rand() * P.total, sg = P.segAt(s), lat = (rand() < 0.5 ? -1 : 1) * (sg.width / 2 + 0.4 + 6 * rand()), f = this.frame(s, lat);
      leaves.push({ x: f.x, y: this.groundAt(f.x, f.z), z: f.z });
    }
    this.group.add(buildLeafLitter(leaves, m, rand));
    const side = new Roadside(this); this.group.add(side.group); this.eraProps.push(...side.props); this.disposables.push(side);
    this.blossoms = new Blossoms(this); this.group.add(this.blossoms.mesh); this.disposables.push(this.blossoms);
    this.eraProps.push({ obj: this.blossoms.mesh, mask: eraBits(() => true) });
    // --- era layers (rails, lamps, signs, skyline) + wind-reactive ferns ---
    const ep = buildEraProps(this, m, rand);
    this.group.add(ep.group); this.eraProps.push(...ep.props); this.valley = ep.valley;
    this.group.add(buildUndergrowth(this, m, rand, mainSpots, rocks));
    // enterable halls: walls, altar, era-specific furnishing, the 2126 cave-in
    this.interiors = new Interiors(this, halls, m, this.matMap(), [{ g: romon, sc: 1.4, radius: 2.6, yMin: 3.2 }, { g: temizuya, sc: 1.5, radius: 1.5, yMin: 2.4 }]);
    for (const p of this.interiors.props) this.eraProps.push(p);
    // Reclaimed-Future overgrowth layer (weeds, ferns, moss, vines); visible only in eras whose pack enables it
    const og = packAt(3).overgrowth;
    if (og.weeds + og.ferns + og.moss + og.vines > 0) {
      const ogGroup = buildOvergrowth(this, m, mulberry32(9001), og, ruins.stems, [...mainSpots, ...ep.lampSpots.map((l) => ({ x: l.x, y: l.y, z: l.z, s: 1.4 }))]);
      this.group.add(ogGroup);
      this.eraProps.push({ obj: ogGroup, mask: eraBits((p) => p.overgrowth.weeds + p.overgrowth.ferns + p.overgrowth.moss + p.overgrowth.vines > 0) });
    }
    // --- cedar forest ---
    this.forest = new Forest(this, m);
    this.group.add(this.forest.group);
    this.country = new Countryside({
      terrainAt: (x, z) => this.terrainAt(x, z), nearest: (x, z) => P.nearest(x, z, this.near), trailDistance: (x, z, max) => this.trail.distance(x, z, max), nearPad: (x, z, k) => this.nearPad(x, z, k),
      trees: this.forest.trees, colliders: this.colliders, lookout: this.trail.lookout,
    });
    this.group.add(this.country.group); this.disposables.push(this.country); this.eraProps.push(...this.country.props); this.walkers.push(this.country.walkAt); this.valley.near = this.country.hearths;
    for (const o of this.group.getObjectByName('terrain')!.children) if (/near|mid/.test(o.name)) this.country.tread(o as THREE.Mesh);
    // Reclaimed Future vegetation on the EXISTING trees (moss rings, vines, hanging moss, ferns): added around them, no tree is touched
    const tg = new TreeGrowth(this, m, this.forest.trees, mulberry32(4711));
    this.group.add(tg.group);
    // only drawn while an era with overgrowth is showing (the instances are scale 0 elsewhere, so drawing them would be wasted work)
    this.eraProps.push({ obj: tg.group, mask: eraBits((p) => p.overgrowth.weeds + p.overgrowth.ferns + p.overgrowth.moss + p.overgrowth.vines > 0) });
    // the far rim of the Reclaimed Future: bamboo, rock faces, fallen cedars, collapsed walls and layered treelines (no tree is touched)
    this.edge = new FutureEdge({ heightAt: (x, z) => this.terrainAt(x, z), colliders: this.colliders, mats: m, bounds: BOUNDS, far: FAR });
    this.group.add(this.edge.group); this.disposables.push(this.edge);
    this.eraProps.push({ obj: this.edge.group, mask: 8 });
    const city = new RuinedCity({ heightAt: (x, z) => this.terrainAt(x, z), bounds: BOUNDS, woodland: this.edge.woodland });
    this.group.add(city.group); this.disposables.push(city);
    this.eraProps.push({ obj: city.group, mask: eraBits((p) => p.props.valley === 'ruins') });
    // contact shadows under statues, lanterns, gate pillars and street lights
    const blobs = new ContactBlobs((x, z) => this.groundAt(x, z));
    blobs.build(this.kitsune.map((k) => ({ x: k.x, z: k.z, y: k.y })), spots.map((l) => ({ x: l.x, z: l.z, y: l.y })), this.lamps.map((l) => ({ x: l.x, z: l.z, mask: 9 })), pillars);
    this.group.add(blobs.group); this.disposables.push(blobs);
    // Zen koi garden (fictional): walled courtyard, yin-yang pond, raked gravel, maples
    const koi = this.landmarks.find((l) => l.id === 'koi')!;
    this.garden = new Garden({ pond: this.pond, yaw: koi.yaw, groundAt: (x, z) => this.groundAt(x, z), colliders: this.colliders, mats: m, addWalker: (f) => this.walkers.push(f) });
    this.group.add(this.garden.group); this.disposables.push(this.garden);
    // landmark: just inside the garden gate, looking across the pond (not in the middle of it)
    const gp = this.garden.toWorld(0, 8.6); koi.x = gp.x; koi.z = gp.z; koi.yaw = this.garden.rot;
    const sign = this.frame(seg('senbon').s0 + 2.9, 2.9), out = this.garden.toWorld(-4.6, -14.1), p0 = this.frame(seg('senbon').s0 - 1.8, 3.7), p1 = this.garden.toWorld(4.4, 12.4);
    this.trail.build({
      mats: m, colliders: this.colliders, groundAt: (x, z) => this.groundAt(x, z),
      free: (x, z) => { const n = P.nearest(x, z), g = this.garden.toLocal(x, z); return n.d > n.hw + 0.5 && !(Math.abs(g.x) < 15.4 && g.z > -15.4 && g.z < 11.4); },
      signs: [{ x: sign.x, z: sign.z, yaw: Math.atan2(-sign.tx, -sign.tz) }, { ...out, yaw: this.garden.rot }],
      poles: [{ x: p0.x, z: p0.z, h: 5.6, yaw: 0.5 }, { ...p1, h: 6.5, yaw: 0.8 }],
    });
    this.group.add(this.trail.group); this.disposables.push(this.trail);
  }

  /** Debug: triangles submitted per mesh (geometry tris x instance count). */
  triangleReport(): Record<string, number> {
    const out: Record<string, number> = {};
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const g = m.geometry, tri = (g.index ? g.index.count : g.attributes.position.count) / 3;
      out[m.name || 'mesh'] = (out[m.name || 'mesh'] ?? 0) + tri * ((m as THREE.InstancedMesh).isInstancedMesh ? (m as THREE.InstancedMesh).count : 1);
    });
    return out;
  }

  update(dt: number, cam: THREE.Vector3): void {
    this.forest?.update(dt, cam);
    this.edge?.update(dt, cam);
    this.country.update(cam, this.countryReach);
    for (const k of this.kitsuneLod) {
      const d2 = (k.x - cam.x) ** 2 + (k.y - cam.y) ** 2 + (k.z - cam.z) ** 2;
      k.fine.visible = d2 < 24 * 24; k.coarse.visible = d2 >= 24 * 24 && d2 < 170 * 170;
    }
  }

  /**
   * Terrain: nested patches (2.5 m inside the authored area, 5 m out to the end of the walkable land, 20 m out to 1.4 km), the same ground in
   * every era. Each patch ends in a short skirt so no seam can show. South of SOUTH the old eras have their valley floor; the Reclaimed
   * Future has one more patch there, under the ruined city.
   */
  private buildTerrain(forest: import('../materials/ProceduralPBR').PBRSet): THREE.Group {
    const grp = new THREE.Group(); grp.name = 'terrain';
    const ground = (mask: number): THREE.MeshStandardMaterial => {
      const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
      applyPBRSet(m, forest, 0.55); this.disposables.push(m);
      patchWeathering(m, { worldUV: 1 / 6, instanced: false, moss: 0.8, weather: 0.2, era: ERA_GROUND, mask, carpet: true });
      return m;
    };
    const all = ground(15), future = ground(8);
    type R = { x0: number; x1: number; z0: number; z1: number };
    const patch = (r: R, step: number, hole: R | null, drop: number, analyticNormals: boolean, name: string, m = all): THREE.Mesh => {
      const nx = Math.ceil((r.x1 - r.x0) / step), nz = Math.ceil((r.z1 - r.z0) / step), W = nx + 1;
      const used = new Uint8Array(nx * nz), vid = new Int32Array(W * (nz + 1)).fill(-1);
      const pos: number[] = [], col: number[] = [], uv: number[] = [], nrm: number[] = [], idx: number[] = [];
      const inHole = (x: number, z: number): boolean => !!hole && x > hole.x0 + 1e-3 && x < hole.x1 - 1e-3 && z > hole.z0 + 1e-3 && z < hole.z1 - 1e-3;
      const vert = (i: number, j: number): number => {
        const k = j * W + i; if (vid[k] >= 0) return vid[k];
        const x = r.x0 + i * step, z = r.z0 + j * step, n = this.path.nearest(x, z), h = this.landAt(x, z, n) - drop;
        const earth = Math.max(1 - smooth(n.hw + 0.5, n.hw + 5, n.d), 1 - smooth(0.4, 3.6, this.trail.distance(x, z, 4))), v = 0.62 + 0.3 * vnoise(x * 0.07, z * 0.07);
        const id = pos.length / 3; vid[k] = id;
        pos.push(x, h, z); uv.push(x / 6, z / 6);
        col.push(v * (1.02 + 0.3 * earth), v * (1.0 - 0.1 * earth), v * (0.66 - 0.03 * earth));
        if (analyticNormals) { const e = 1.5, dx = this.landAt(x + e, z) - this.landAt(x - e, z), dz = this.landAt(x, z + e) - this.landAt(x, z - e); const l = Math.hypot(dx, 2 * e, dz); nrm.push(-dx / l, 2 * e / l, -dz / l); }
        return id;
      };
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        const cx = r.x0 + (i + 0.5) * step, cz = r.z0 + (j + 0.5) * step;
        // skip a cell only when all four corners lie inside the hole (cells straddling the border stay, lowered by `drop`, so no gap can open)
        const x0 = r.x0 + i * step, z0 = r.z0 + j * step;
        if (hole && inHole(x0, z0) && inHole(x0 + step, z0) && inHole(x0, z0 + step) && inHole(x0 + step, z0 + step)) continue;
        void cx; void cz;
        used[j * nx + i] = 1;
        const a = vert(i, j), b = vert(i + 1, j), c = vert(i, j + 1), d = vert(i + 1, j + 1);
        idx.push(a, c, b, b, c, d);
      }
      // skirts: a 3 m curtain under every cell edge that has no neighbour
      const skirt = (a: number, b: number): void => {
        const k = pos.length / 3;
        pos.push(pos[a * 3], pos[a * 3 + 1] - 3, pos[a * 3 + 2], pos[b * 3], pos[b * 3 + 1] - 3, pos[b * 3 + 2]);
        col.push(col[a * 3], col[a * 3 + 1], col[a * 3 + 2], col[b * 3], col[b * 3 + 1], col[b * 3 + 2]); uv.push(uv[a * 2], uv[a * 2 + 1], uv[b * 2], uv[b * 2 + 1]);
        if (analyticNormals) nrm.push(nrm[a * 3], nrm[a * 3 + 1], nrm[a * 3 + 2], nrm[b * 3], nrm[b * 3 + 1], nrm[b * 3 + 2]);
        idx.push(a, k, b, b, k, k + 1, a, b, k, b, k + 1, k);
      };
      const has = (i: number, j: number): boolean => i >= 0 && j >= 0 && i < nx && j < nz && used[j * nx + i] === 1;
      for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
        if (!used[j * nx + i]) continue;
        if (!has(i, j - 1)) skirt(vid[j * W + i], vid[j * W + i + 1]);
        if (!has(i, j + 1)) skirt(vid[(j + 1) * W + i], vid[(j + 1) * W + i + 1]);
        if (!has(i - 1, j)) skirt(vid[j * W + i], vid[(j + 1) * W + i]);
        if (!has(i + 1, j)) skirt(vid[j * W + i + 1], vid[(j + 1) * W + i + 1]);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      g.setIndex(idx);
      if (analyticNormals) g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); else g.computeVertexNormals();
      g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.name = name;
      grp.add(mesh); this.disposables.push(g);
      return mesh;
    };
    const A: R = { ...BOUNDS };
    const B: R = { x0: BOUNDS.x0 - FAR, x1: BOUNDS.x1 + FAR, z0: BOUNDS.z0 - FAR, z1: BOUNDS.z1 + FAR };
    const C: R = { x0: BOUNDS.x0 - 1400, x1: BOUNDS.x1 + 1400, z0: SOUTH - 2480, z1: SOUTH }, S: R = { ...C, z0: SOUTH, z1: BOUNDS.z1 + 1400 };
    patch(A, 2.5, null, 0, false, 'terrain-near');
    patch(B, 5, A, 0, true, 'terrain-mid');
    patch(C, 20, B, 0.5, true, 'terrain-far');
    this.eraProps.push({ obj: patch(S, 20, null, 0.5, true, 'terrain-south', future), mask: 8 });
    return grp;
  }

  private buildStairs(granite: import('../materials/ProceduralPBR').PBRSet): void {
    const P = this.path;
    const rng = mulberry32(2024);
    const p = new THREE.Vector3(), t = new THREE.Vector3();
    void granite;
    const mat = this.mats.stoneI;
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), sc = new THREE.Vector3(), ps = new THREE.Vector3();
    for (const seg of P.segs) {
      const geo = new THREE.BoxGeometry(seg.width, STAIR_DEPTH, seg.tread + 0.03);
      const mesh = new THREE.InstancedMesh(geo, mat, seg.n);
      const aW = new Float32Array(seg.n), aM = new Float32Array(seg.n), aS = new Float32Array(seg.n), aT = new Float32Array(seg.n);
      for (let k = 0; k < seg.n; k++) {
        const s = seg.s0 + (k + 0.5) * seg.tread;
        P.pointAt(s, p); P.tangentAt(s, t);
        const top = seg.grade === 0 ? seg.e0 : seg.e0 + (k + 1) * seg.riser;
        const scale = 0.99 + rng() * 0.02, tilt = (rng() - 0.5) * 0.012;
        e.set(0, Math.atan2(t.x, t.z), tilt, 'YXZ');
        q.setFromEuler(e);
        sc.set(scale, 1, 1);
        ps.set(p.x, top - STAIR_DEPTH / 2, p.z);
        mesh.setMatrixAt(k, m4.compose(ps, q, sc));
        aW[k] = rng(); aM[k] = 0.1 + rng() * 0.35; aS[k] = scale; aT[k] = tilt;
      }
      geo.setAttribute('aWeathering', new THREE.InstancedBufferAttribute(aW, 1));
      geo.setAttribute('aMossFactor', new THREE.InstancedBufferAttribute(aM, 1));
      geo.setAttribute('aScale', new THREE.InstancedBufferAttribute(aS, 1));
      geo.setAttribute('aTilt', new THREE.InstancedBufferAttribute(aT, 1));
      mesh.instanceMatrix.needsUpdate = true;
      mesh.castShadow = true; mesh.receiveShadow = true;
      mesh.computeBoundingSphere();
      mesh.name = `steps:${seg.name}`;
      this.group.add(mesh);
      this.disposables.push(geo);
      // photo 04 of the reference set: a strip of yellow-green moss along both edges of the steps (Edo and the Reclaimed Future only)
      const sh = Math.max(0.06, seg.riser + 0.05), edge = new THREE.BoxGeometry(0.22, sh, seg.tread + 0.03), strips = new THREE.InstancedMesh(edge, this.mossEdge, seg.n * 2);
      for (let k = 0; k < seg.n; k++) {
        const sk = seg.s0 + (k + 0.5) * seg.tread; P.pointAt(sk, p); P.tangentAt(sk, t);
        const top = seg.grade === 0 ? seg.e0 : seg.e0 + (k + 1) * seg.riser; q.setFromEuler(e.set(0, Math.atan2(t.x, t.z), 0, 'YXZ'));
        for (const side of [-1, 1]) { const off = side * (seg.width / 2 - 0.16); strips.setMatrixAt(k * 2 + (side > 0 ? 1 : 0), m4.compose(ps.set(p.x - t.z * off, top + 0.02 - sh / 2, p.z + t.x * off), q, sc.set(0.7 + rng() * 0.6, 1, 1))); }
      }
      strips.instanceMatrix.needsUpdate = true; strips.receiveShadow = true; strips.frustumCulled = false; strips.name = `step-moss:${seg.name}`;
      this.group.add(strips); this.eraProps.push({ obj: strips, mask: 0b1010 }); this.disposables.push(edge);
    }
  }

  dispose(): void {
    this.mossEdge.dispose();
    this.disposables.forEach((d) => d.dispose());
    this.disposables.length = 0;
  }
}
