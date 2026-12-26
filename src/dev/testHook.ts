import * as THREE from 'three';
import { sharedUniforms, type EraId } from '../materials/Weathering';
import { JOURNEY, eraSlot, openDataPack, packLoadState } from '../packs/registry';
import { solveSluice, type PackId, type StagePack } from '../packs/schema';
import type { TierName, AdaptiveQuality } from '../core/Quality';
import type { World } from '../world/World';
import type { Garden } from '../world/Garden';
import type { KoiSchool } from '../world/Koi';
import type { Wildlife } from '../world/Wildlife';
import type { SkyId, Weather, WeatherId } from '../world/Weather';
import type { Controller } from '../player/Controller';
import type { EraTransitionManager, LightingRig } from '../era/Era';
import type { AudioEngine } from '../audio/Audio';
import type { SettingsPanel, SettingsState } from '../ui/Settings';
import type { HUD } from '../ui/HUD';
import type { Journey } from '../story/Journey';
import type { Charm } from '../story/Charm';
import type { Rites } from '../story/Rites';
import type { Things } from '../ui/Things';
import type { Visitors } from '../world/Visitors';
import type { FinishPass } from '../post/FinishPass';
import type { makeWaterSSR } from '../post/WaterSSR';
import { VARIANTS } from '../world/GateRuins';

/**
 * `window.__DEBUG_CAMERA__`: camera placement, era setting and measurements for the automated checks (npm run verify:visual and verify:journey).
 * It is loaded only by the dev server and only with `?test` in the address, so normal play has no teleport or time-travel shortcut
 * and production builds do not contain this file at all.
 */
type ShadowPreset = 'minimal' | 'low' | 'medium' | 'high';
export interface TestContext {
  world: World; scene: THREE.Scene; camera: THREE.PerspectiveCamera; controller: Controller; era: EraTransitionManager; wildlife: Wildlife; koi: KoiSchool; garden: Garden;
  audio: AudioEngine; weather: Weather; rig: LightingRig; settings: SettingsPanel; sun: THREE.DirectionalLight; finish: FinishPass; renderer: THREE.WebGLRenderer; hud: HUD;
  journey: Journey | null; charm: Charm; things: Things; rites: Rites; visitors: Visitors;
  house: { at: THREE.Vector3; outside: THREE.Vector3 } | null;
  water: Garden['water']; ssr: ReturnType<typeof makeWaterSSR>; adaptive: AdaptiveQuality;
  onSetting: (s: SettingsState, k: keyof SettingsState) => void; applyShadowPreset: (n: ShadowPreset) => void; setAO: (on: boolean) => void;
  frame: () => void; live: () => { tierName: TierName; tierWhy: string; shadowRenders: number; shadowFrames: number }; resetReflection: () => void;
}
export interface TestHook {
  landmarks: () => string[];
  teleport: (target: string | number) => void;
  endingJump: (part: string) => void;
  endingShot: (v: number[] | null) => void;
  endingPortal: () => number[] | null;
  solveStage: () => void;
  gateCounts: () => Record<string, number>;
/** what stands on the hills around the mountain, and each building plot as [x, z, width, depth, yaw, floor height] */
  country: () => { stats: Record<string, unknown>; plots: number[][] };
  noFog: (on: boolean) => void;
  noSun: (on: boolean) => void;
  blockers: (x: number, z: number, hx?: number, hz?: number) => number[];
  gateVariants: () => number;
  foxes: () => { x: number; y: number; z: number; yaw: number }[];
  pinFlies: (x: number, y: number, z: number, on?: boolean) => void;
  flyProbe: () => { meshes: string[]; centers: number[][]; now: number[][]; amt: number };
  nearTrees: (x: number, z: number, n?: number) => { x: number; y: number; z: number; d: number }[];
  show: (name: string, on: boolean) => number;
  /** the small things of the visit: what is done, and every place where E does something */
  charm: () => ReturnType<Charm['probe']>; things: () => { at: number[]; text: string; mask: number }[]; useThing: (i: number) => void; visitors: () => number[][];
  /** where the first visible object of that name is now */
  where: (name: string) => number[] | null;
  shadowPreset: (name: 'minimal' | 'low' | 'medium' | 'high') => void;
  quality: (name?: TierName | 'auto') => { tier: TierName; scale: number; why: string };
  /** freeze or release the dynamic resolution (for timing runs) */
  adaptive: (on: boolean) => void;
  shadowStats: () => { renders: number; frames: number };
  /** what is in the air, and the hour of the day; both at once and at full strength */
  sky: (id: SkyId) => void; hour: (h: number, flow?: number) => void;
  weather: (id?: WeatherId) => { id: WeatherId; wet: number; rain: number };
  reflection: (mode?: 'planar' | 'ssr' | 'env') => { mode: 'planar' | 'ssr' | 'env'; active: boolean; ssr: boolean };
  garden: () => { x: number; y: number; z: number; r: number; rot: number; koi: number; walkY: number };
  audio: () => { started: boolean; running: boolean; muted: boolean; rms: number; peak: number };
  rite: (kind: Parameters<AudioEngine['rite']>[0]) => void;
  wildlife: () => { birds: number; butterflies: number; koi: number };
  koiProbe: (i: number) => number[];
  settings: (open?: boolean) => SettingsState & { open: boolean };
  halls: () => { x: number; y: number; z: number; yaw: number; sc: number; amt: number }[];
  setPose: (x: number, y: number, z: number, yaw: number, pitch: number) => void;
  /** the developer's free flight on or off */
  setFly: (on: boolean) => void;
  ground: (x: number, z: number) => number;
  /** the bare land, without stairs, platforms and terraces */
  terrain: (x: number, z: number) => number;
  breakdown: (top?: number) => { name: string; tris: number; draws: number }[];
  placeAt: (x: number, z: number, yaw: number, pitch?: number) => void;
  sim: (yaw: number, seconds: number, opts?: { sprint?: boolean; jumpEvery?: number; strafe?: number }) => { x: number; y: number; z: number; minClear: number; fell: number; distMoved: number; stuckFrames: number };
  stats: () => Record<string, unknown>;
  setYawPitch: (yaw: number, pitch: number) => void;
  setEra: (era: 'modern' | 'edo' | 'meiji' | 'future' | number) => void;
  openPack: (id: string) => Promise<{ state: string; issues: string[] }>;
  packState: (id: string) => string;
  travel: (dir: 1 | -1) => boolean;
  travelTo: (era: 'modern' | 'edo' | 'meiji' | 'future' | number) => boolean;
  gates: () => { drawn: number; expected: number[] };
  /** current stage, its clues, machine parts and progress */
  story: () => ReturnType<Journey['probe']> | null;
  /** the house of ?world (middle of its floor, and the foot of its steps), or null */
  house: () => { at: number[]; outside: number[] } | null;
  stands: () => ReturnType<Journey['stands']>;
  /** the stages in the order they are played, and which machine parts to use in turn to solve each one */
  plan: () => { id: string; era: number; clues: string[]; machine: string; solution: number[] }[];
  /** which of the stage props (and the koi garden) can be walked to from the entrance in an era, by the player's own movement rules */
  reach: (era: number) => { id: string; d: number }[];
  eraState: () => { era: number; target: number; active: boolean; state: string; packState: string; progress: number; mix: number };
  jump: () => void;
  advance: (seconds: number) => void;
  fx: (name: 'rays' | 'bloom' | 'grade' | 'ao' | 'shadow', on: boolean) => void;
  report: () => Record<string, number>;
  texHistogram: () => Record<string, number>;
  bench: (n: number) => { low: number; mid: number };
  perf: () => { cpuMs: number; renderMs: number; avgMs: number; low1Ms: number; geometries: number; textures: number; textureMB: number; programs: number };
  state: () => { x: number; y: number; z: number; eyeY: number; yaw: number; pitch: number; groundY: number; grounded: boolean };
}
declare global { interface Window { __DEBUG_CAMERA__?: TestHook } }

function solution({ puzzle: p }: StagePack['machine']): number[] {
  if (p.kind === 'dials') return p.answer.flatMap((a, i) => Array<number>((a - p.start[i] + p.options.length) % p.options.length).fill(i));
  if (p.kind === 'restore') return p.answer.flatMap((a, i) => [i, p.pieces.length + a]);
  if (p.kind === 'telegraph') return [...p.pattern];
  if (p.kind === 'gate') return p.rounds.map((v) => (v ? 1 : 0));
  if (p.kind === 'sluice') return solveSluice(p.links, p.start) ?? [];
  if (p.kind === 'tiles') return p.answer.flatMap((a, i) => Array<number>((a - p.start[i] + p.turns) % p.turns).fill(i));
  return p.kind === 'sequence' ? [...p.answer] : p.kind === 'parts' ? p.options.map((_, i) => i) : [0];
}

export function installTestHook(ctx: TestContext): void {
  const { world, scene, camera, controller, era, wildlife, koi, garden, audio, weather, rig, settings, sun, finish, renderer, hud, water, ssr, adaptive, journey, house, onSetting, applyShadowPreset, setAO, live, resetReflection } = ctx;
  const teleport = (t: string | number): void => { const l = typeof t === 'number' ? world.landmarks[t - 1] : world.landmarks.find((x) => x.id === t); if (l) controller.place(l.x, l.z, l.yaw); };
  const eraIdx = (e: 'modern' | 'edo' | 'meiji' | 'future' | number): EraId => (typeof e === 'number' ? e : ({ modern: 0, edo: 1, meiji: 2, future: 3 } as const)[e]) as EraId;
  window.__DEBUG_CAMERA__ = {
    landmarks: () => world.landmarks.map((l) => l.id),
    gateCounts: () => ({ ...world.ruins.counts }),
    country: () => ({ stats: { ...world.country.stats, designs: [...world.country.stats.designs] }, plots: world.country.footprints }),
    noFog: (on) => { rig.noFog = on; },
    noSun: (on) => { rig.noSun = on; rig.reapply(); },
    /** per era: how many cells of a 1.2 m grid over a box round (x, z) are blocked by a collider (what stands where a house could) */
    blockers: (x, z, hx = 4, hz = 3) => [0, 1, 2, 3].map((e) => { world.colliders.setEra(e); let n = 0; for (let ix = -hx; ix <= hx; ix += 1.2) for (let iz = -hz; iz <= hz; iz += 1.2) if (world.colliders.hit(x + ix, z + iz, 0.7)) n++; world.colliders.setEra(0); return n; }),
    gateVariants: () => VARIANTS.length,
    foxes: () => world.kitsune.map((k) => ({ ...k })),
    flyProbe: () => wildlife.probe(),
    pinFlies: (x, y, z, on = true) => wildlife.pin(x, y, z, on),
    nearTrees: (x, z, n = 5) => world.forest.trees.map((t) => ({ x: t.x, y: t.y, z: t.z, d: Math.hypot(t.x - x, t.z - z) })).sort((a, b) => a.d - b.d).slice(0, n),
    show: (name, on) => { let n = 0; scene.traverse((o) => { if (o.name === name) { if (!on) o.userData.was ??= o.visible; o.visible = on && (o.userData.was ?? true); if (on) delete o.userData.was; n++; } }); return n; },
    charm: () => ctx.charm.probe(), things: () => ctx.things.all.map((t) => ({ at: t.at.toArray(), text: (typeof t.text === 'function' ? t.text() : t.text)?.en ?? '', mask: t.mask ?? 15 })), useThing: (i) => ctx.things.all[i]?.use(),
    visitors: () => { const m = new THREE.Matrix4(), p = new THREE.Vector3(); return Array.from({ length: ctx.visitors.mesh.count }, (_, i) => { ctx.visitors.mesh.getMatrixAt(i, m); return p.setFromMatrixPosition(m).toArray(); }); },
    where: (name) => { let at: number[] | null = null; scene.traverseVisible((o) => { if (!at && o.name === name) at = o.getWorldPosition(new THREE.Vector3()).toArray(); }); return at; },
    shadowPreset: (name) => applyShadowPreset(name),
    quality: (name) => { if (name) { settings.sync({ quality: name }); onSetting(settings.state, 'quality'); } return { tier: live().tierName, scale: adaptive.scale, why: live().tierWhy }; },
    adaptive: (on) => { adaptive.enabled = on; },
    sky: (id) => { weather.setSky(id, true); rig.reapply(); }, hour: (h, flow = 0) => { weather.setHour(h, true); weather.flow = flow; rig.reapply(); },
    weather: (id) => { if (id) { weather.set(id, true); rig.reapply(); } return { id: weather.id, wet: weather.wet, rain: weather.rain }; },
    reflection: (mode) => { if (mode) { settings.sync({ reflection: mode }); resetReflection(); } return { mode: settings.state.reflection, active: water.u.uPlanar.value > 0.5 || ssr.pass.enabled, ssr: ssr.pass.enabled }; },
    garden: () => { const w = world.walkAt(garden.pondCenter.x, garden.pondCenter.z); return { x: garden.pondCenter.x, y: garden.pondCenter.y, z: garden.pondCenter.z, r: garden.pondRadius, rot: garden.rot, koi: koi.mesh.count, walkY: w }; },
    audio: () => ({ started: audio.started, running: audio.running, muted: audio.muted, ...audio.meter() }),
    rite: (k) => audio.rite(k),
    koiProbe: (i: number) => koi.probe(i),
    wildlife: () => ({ birds: wildlife.birdCount(), butterflies: wildlife.butterflyCount(), koi: koi.count }),
    settings: (open) => { if (open === true) settings.open(); else if (open === false) settings.close(); return { ...settings.state, open: settings.isOpen }; },
    shadowStats: () => ({ renders: live().shadowRenders, frames: live().shadowFrames }),
    halls: () => world.interiors.halls.map((h) => ({ x: h.ox, y: h.oy, z: h.oz, yaw: h.yaw, sc: h.sc, amt: h.amt })),
    ground: (x, z) => world.walkAt(x, z),
    terrain: (x, z) => world.terrainAt(x, z),
    // what the camera would draw right now, grouped by mesh name (frustum + visibility + layer test): where the triangles / draw calls go
    breakdown: (top = 25) => {
      camera.updateMatrixWorld(); const fm = new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), fr = new THREE.Frustum().setFromProjectionMatrix(fm);
      const acc = new Map<string, { tris: number; draws: number }>(), sph = new THREE.Sphere();
      scene.traverseVisible((o) => {
        const m = o as THREE.Mesh;
        if (!(m.isMesh || (o as THREE.Points).isPoints || (o as THREE.LineSegments).isLineSegments) || !o.layers.test(camera.layers)) return;
        const g = m.geometry; if (!g) return;
        if (m.frustumCulled) {
          const im = m as THREE.InstancedMesh;
          if (im.isInstancedMesh) { if (!im.boundingSphere) im.computeBoundingSphere(); sph.copy(im.boundingSphere!).applyMatrix4(m.matrixWorld); }
          else { if (!g.boundingSphere) g.computeBoundingSphere(); sph.copy(g.boundingSphere!).applyMatrix4(m.matrixWorld); }
          if (!fr.intersectsSphere(sph)) return;
        }
        const inst = (m as THREE.InstancedMesh).isInstancedMesh ? (m as THREE.InstancedMesh).count : 1;
        const base = g.index ? g.index.count / 3 : (g.attributes.position?.count ?? 0) / 3;
        const per = (g as THREE.InstancedBufferGeometry).isInstancedBufferGeometry ? (g as THREE.InstancedBufferGeometry).instanceCount : inst;
        const e = acc.get(m.name || o.type) ?? { tris: 0, draws: 0 }; e.tris += base * per; e.draws += 1; acc.set(m.name || o.type, e);
      });
      return [...acc.entries()].map(([name, v]) => ({ name, tris: Math.round(v.tris), draws: v.draws })).sort((a, b) => b.tris - a.tris).slice(0, top);
    },
    placeAt: (x, z, yaw, pitch = 0) => { controller.place(x, z, yaw); controller.pitch = pitch; camera.updateMatrixWorld(); },
    // deterministic walking test (fixed 60 Hz, no rendering): hold W (+Shift, optional strafe, optional periodic jumps) along `yaw` for `seconds`
    sim: (yaw, seconds, opts = {}) => {
      controller.yaw = yaw; controller.pitch = 0;
      const keys = ['KeyW']; if (opts.sprint) keys.push('ShiftLeft'); if (opts.strafe) keys.push(opts.strafe > 0 ? 'KeyD' : 'KeyA');
      controller.holdKeys(keys);
      const x0 = controller.pos.x, z0 = controller.pos.z;
      let minClear = 1e9, fell = 0, stuck = 0, lx = x0, lz = z0, t = 0, nextJump = opts.jumpEvery ?? 0;
      for (let i = 0; i < seconds * 60; i++, t += 1 / 60) {
        if (nextJump > 0 && t >= nextJump) { controller.jump(); nextJump += opts.jumpEvery ?? 0; }
        controller.update(1 / 60); era.update(1 / 60); world.update(1 / 60, camera.position); sharedUniforms.uTime.value += 1 / 60;
        const g = world.walkAt(controller.pos.x, controller.pos.z);
        minClear = Math.min(minClear, controller.eyeY - g);
        if (controller.pos.y < g - 2) fell++;
        if (Math.hypot(controller.pos.x - lx, controller.pos.z - lz) < 1e-4) stuck++;
        lx = controller.pos.x; lz = controller.pos.z;
      }
      controller.holdKeys([]);
      return { x: controller.pos.x, y: controller.pos.y, z: controller.pos.z, minClear, fell, distMoved: Math.hypot(controller.pos.x - x0, controller.pos.z - z0), stuckFrames: stuck };
    },
    setFly: (on) => { controller.fly = on; },
    setPose: (x, y, z, yaw, pitch) => { controller.pos.set(x, y, z); controller.yaw = yaw; controller.pitch = pitch; controller.eyeY = y + 1.7; },
    teleport,
    endingJump: (part) => journey?.ending.jump(part), endingShot: (v) => journey?.ending.shot(v), endingPortal: () => journey?.ending.portalAt ?? null, solveStage: () => journey?.solve(),
    stats: () => ({ torii: world.toriiCount, lanterns: world.lanterns.length, trees: world.forest.trees.length, lod: world.forest.stats(), colliders: world.colliders.count, calls: renderer.info.render.calls, tris: renderer.info.render.triangles }),
    setYawPitch: (yaw, pitch) => { controller.yaw = yaw; controller.pitch = pitch; },
    setEra: (e) => era.setImmediate(eraIdx(e)),
    openPack: async (id) => { const r = await openDataPack(id as PackId); return { state: r.state, issues: r.issues }; },
    packState: (id) => packLoadState(id as PackId),
    travel: (dir) => era.travelTo(((era.era + dir + 4) % 4) as EraId, camera.position),
    travelTo: (e) => era.travelTo(eraIdx(e), camera.position),
    story: () => journey?.probe() ?? null,
    house: () => (house ? { at: house.at.toArray(), outside: house.outside.toArray() } : null),
    stands: () => journey?.stands() ?? [],
    plan: () => (JOURNEY?.stages ?? []).map((s) => ({ id: s.id, era: eraSlot(s.era), clues: s.clues.map((c) => c.id), machine: s.machine.id, solution: solution(s.machine) })),
    reach: (e) => {
      const P = world.path, C = world.colliders, G = 0.4, e0 = world.landmarks[0], seen = new Map<number, number>(), q: number[] = [];
      C.setEra(e);
      const goals = [...(journey?.stands() ?? []).filter((s) => s.era === e), { id: 'koi', era: e, at: [garden.pondCenter.x, garden.pondCenter.y, garden.pondCenter.z] }, { id: 'lookout', era: e, at: [world.trail.lookout.x, 0, world.trail.lookout.z] }].map((s) => ({ id: s.id, x: s.at[0], z: s.at[2], d: 1e9 }));
      const key = (i: number, j: number): number => (i + 8192) * 16384 + (j + 8192), lim = world.maxStep();
      const start = [Math.round(e0.x / G), Math.round(e0.z / G)]; seen.set(key(start[0], start[1]), world.walkAt(e0.x, e0.z)); q.push(start[0], start[1]);
      for (let h = 0; h < q.length; h += 2) {
        const i = q[h], j = q[h + 1], y0 = seen.get(key(i, j))!;
        for (const g of goals) { const d = Math.hypot(i * G - g.x, j * G - g.z); if (d < g.d) g.d = d; }
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const k = key(i + di, j + dj); if (seen.has(k)) continue;
          let y = y0, ok = true;
          for (let n = 1; n <= 4 && ok; n++) { const x = (i + (di * n) / 4) * G, z = (j + (dj * n) / 4) * G, w = world.walkAt(x, z); ok = !C.hit(x, z, 0.28, y) && w - y <= lim; y = w; }
          if (!ok) continue;
          const x = (i + di) * G, z = (j + dj) * G; if (P.nearest(x, z).d > 12 && Math.hypot(x - garden.pondCenter.x, z - garden.pondCenter.z) > 58) continue;
          seen.set(k, y); q.push(i + di, j + dj);
        }
      }
      C.setEra(era.era);
      return goals.map((g) => ({ id: g.id, d: +g.d.toFixed(2) }));
    },
    gates: () => ({ drawn: world.torii.drawn, expected: [0, 1, 2, 3].map((e) => world.torii.fx.count(e)) }),
    eraState: () => ({ era: era.era, target: era.target, active: era.active, state: era.state, packState: era.packState, progress: era.progress, mix: sharedUniforms.uEraMix.value }),
    jump: () => controller.jump(),
    advance: (sec) => { for (let t = 0; t < sec; t += 1 / 60) { controller.update(1 / 60); era.update(1 / 60); world.update(1 / 60, camera.position); sharedUniforms.uTime.value += 1 / 60; } },
    fx: (n, on) => { if (n === 'shadow') sun.castShadow = on; else if (n === 'ao') setAO(on); else finish[n] = on; },
    report: () => world.triangleReport(),
    texHistogram: () => {
      const seen = new Set<THREE.Texture>(), h: Record<string, number> = {};
      scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined; for (const mm of Array.isArray(m) ? m : m ? [m] : []) for (const v of Object.values(mm)) { const t = v as THREE.Texture; if (t && (t as { isTexture?: boolean }).isTexture && !seen.has(t)) { seen.add(t); const im = t.image as { width?: number; height?: number } | null; if (im?.width) { const k = `${im.width}x${im.height}`; h[k] = (h[k] ?? 0) + 1; } } } });
      return h;
    },
    bench: (n) => {                                // cost of drawing: draw, wait until the GPU is done (reading one pixel back), n times. Independent of the display
      const gl = renderer.getContext(), px = new Uint8Array(4), a: number[] = [];
      for (let i = 0; i < n + 2; i++) { const t = performance.now(); ctx.frame(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); if (i > 1) a.push(performance.now() - t); }
      a.sort((x, y) => x - y); return { low: a[Math.floor(n * 0.1)], mid: a[n >> 1] };
    },
    perf: () => {
      // rough GPU texture memory of every texture reachable from a scene material (RGBA8, +1/3 for mips)
      const seen = new Set<THREE.Texture>(); let bytes = 0;
      scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined; for (const mm of Array.isArray(m) ? m : m ? [m] : []) for (const v of Object.values(mm)) { const t = v as THREE.Texture; if (t && (t as { isTexture?: boolean }).isTexture && !seen.has(t)) { seen.add(t); const im = t.image as { width?: number; height?: number } | null; if (im?.width) bytes += im.width * im.height! * 4 * (t.generateMipmaps ? 1.33 : 1); } } });
      return { cpuMs: hud.cpuMs, renderMs: hud.renderMs, avgMs: hud.avgMs, low1Ms: hud.low1Ms, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, textureMB: bytes / 1048576, programs: renderer.info.programs?.length ?? 0 };
    },
    state: () => ({ x: controller.pos.x, y: controller.pos.y, z: controller.pos.z, eyeY: controller.eyeY, yaw: controller.yaw, pitch: controller.pitch, groundY: world.groundAt(controller.pos.x, controller.pos.z), grounded: controller.grounded }),
  };
}
