import './materials/LightCulling';
import { shadows as SH, shadowPresets } from './config/shadows.js';
import { Pollen } from './world/Pollen';
import { TIERS, ORDER, requestedTier, detectTier, AdaptiveQuality, type TierName } from './core/Quality';
import { Weather, type WeatherId } from './world/Weather';
import { KoiSchool } from './world/Koi';
import { Wildlife, MAX_BIRDS, MAX_BUTTERFLIES } from './world/Wildlife';
import { PlanarReflection } from './world/Water';
import { AudioEngine, type Surface } from './audio/Audio';
import { SettingsPanel, type SettingsState } from './ui/Settings';
import { setLodScale } from './world/Forest';
import erasData from './data/eras.json';
import { Backdrop } from './world/Backdrop';
import buildingsData from './data/buildings.json';
import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { N8AOPass } from 'n8ao';
import { shareSceneVertices } from './core/GeometryIndexer';
import { StaticDetail } from './core/StaticDetail';
import { FinishPass } from './post/FinishPass';
import { makeWaterSSR } from './post/WaterSSR';
import { AssetManager } from './core/AssetManager';
import { World, BOUNDS, type Landmark } from './world/World';
import { Controller } from './player/Controller';
import { HUD } from './ui/HUD';
import { sharedUniforms, type EraId } from './materials/Weathering';
import { LeafFall } from './world/LeafFall';
import { EraTransitionManager, LightingRig } from './era/Era';
import { eraLabel } from './era/EraData';
import { openDataPack, packAt, packLoadState } from './packs/registry';
import type { PackId } from './packs/schema';
import { YearTicker } from './ui/YearTicker';
import { Interactor } from './ui/Interact';
import { ImpactFX } from './world/ImpactFX';
import { GateDebug } from './ui/GateDebug';
import { VARIANTS } from './world/GateRuins';

declare global {
  interface Window {
    __DEBUG_CAMERA__: {
      landmarks: () => string[];
      teleport: (target: string | number) => void;
      gateCounts: () => Record<string, number>;
      gateVariants: () => number;
      foxes: () => { x: number; y: number; z: number; yaw: number }[];
      pinFlies: (x: number, y: number, z: number, on?: boolean) => void;
      flyProbe: () => { meshes: string[]; centers: number[][]; now: number[][]; amt: number };
      nearTrees: (x: number, z: number, n?: number) => { x: number; y: number; z: number; d: number }[];
      show: (name: string, on: boolean) => number;
      shadowPreset: (name: 'minimal' | 'low' | 'medium' | 'high') => void;
      quality: (name?: TierName | 'auto') => { tier: TierName; scale: number; why: string };
      shadowStats: () => { renders: number; frames: number };
      weather: (id?: WeatherId) => { id: WeatherId; wet: number; rain: number };
      reflection: (mode?: 'planar' | 'ssr' | 'env') => { mode: 'planar' | 'ssr' | 'env'; active: boolean; ssr: boolean };
      garden: () => { x: number; y: number; z: number; r: number; rot: number; koi: number; walkY: number };
      audio: () => { started: boolean; running: boolean; muted: boolean };
      wildlife: () => { birds: number; butterflies: number; koi: number };
      koiProbe: (i: number) => number[];
      settings: (open?: boolean) => SettingsState & { open: boolean };
      halls: () => { x: number; y: number; z: number; yaw: number; sc: number; amt: number }[];
      setPose: (x: number, y: number, z: number, yaw: number, pitch: number) => void;
      ground: (x: number, z: number) => number;
      breakdown: (top?: number) => { name: string; tris: number; draws: number }[];
      placeAt: (x: number, z: number, yaw: number, pitch?: number) => void;
      sim: (yaw: number, seconds: number, opts?: { sprint?: boolean; jumpEvery?: number; strafe?: number }) => { x: number; y: number; z: number; minClear: number; fell: number; distMoved: number; stuckFrames: number };
      stats: () => Record<string, unknown>;
      setYawPitch: (yaw: number, pitch: number) => void;
      setEra: (era: 'modern' | 'edo' | 'meiji' | 'future' | number) => void;
      openPack: (id: string) => Promise<{ state: string; issues: string[] }>;
      packState: (id: string) => string;
      travel: (dir: 1 | -1) => boolean;
      eraState: () => { era: number; target: number; active: boolean; state: string; packState: string; progress: number; mix: number };
      jump: () => void;
      advance: (seconds: number) => void;
      fx: (name: 'rays' | 'bloom' | 'grade' | 'ao' | 'shadow', on: boolean) => void;
      report: () => Record<string, number>;
      texHistogram: () => Record<string, number>;
      perf: () => { cpuMs: number; renderMs: number; avgMs: number; low1Ms: number; geometries: number; textures: number; textureMB: number; programs: number };
      state: () => { x: number; y: number; z: number; eyeY: number; yaw: number; pitch: number; groundY: number; grounded: boolean };
    };
    __READY__?: boolean;
  }
}

const SYNC = new URLSearchParams(location.search).has('sync');

async function main(): Promise<void> {
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  const loadEl = document.getElementById('loading'), loadMsg = document.getElementById('loadmsg'), loadBar = document.getElementById('loadbar');
  const setLoad = (pct: number, msg: string): void => { if (loadMsg) loadMsg.textContent = msg; if (loadBar) loadBar.style.width = `${pct}%`; };
  setLoad(8, 'Preparing renderer…');
  const settings = new SettingsPanel({ onChange: (st, k) => onSetting(st, k), onWeather: (id) => setWeather(id) });
  // quality tier: ?quality=low|medium|high, else the settings panel's choice, else picked from GPU / device hints
  const requested = requestedTier(settings.state.quality), detected = detectTier(renderer.getContext());
  let tierName: TierName = requested === 'auto' ? detected.tier : requested;
  let tier = TIERS[tierName];
  let tierWhy = requested === 'auto' ? detected.why : 'chosen by you';
  let pr = Math.min(window.devicePixelRatio || 1, tier.pixelRatioCap);
  const dynAllowed = new URLSearchParams(location.search).get('dyn') !== '0';
  const adaptive = new AdaptiveQuality(dynAllowed && settings.state.dynRes);
  {                                            // the display's frame interval, for the quality controller: the third shortest of 60 (frames that loading held up are longer)
    const gaps: number[] = []; let last = 0;
    const probe = (t: number): void => { if (last) gaps.push(t - last); last = t; if (gaps.length < 60) requestAnimationFrame(probe); else adaptive.refreshMs = Math.min(1000 / 30, Math.max(4, gaps.sort((x, y) => x - y)[2])); };
    requestAnimationFrame(probe);
  }
  renderer.info.autoReset = false; // count draw calls across all composer passes
  renderer.setPixelRatio(pr);
  renderer.setSize(innerWidth, innerHeight);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.72;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.VSMShadowMap; // soft penumbras
  renderer.shadowMap.autoUpdate = false;        // the sun's shadow map is re-rendered only when something that affects it changed
  renderer.shadowMap.needsUpdate = true;
  let shadowFrames = 0, shadowRenders = 0, shadowAge = 0, shadowDirty = true;
  document.body.appendChild(renderer.domElement);
  // GPU reset / tab discarded: stop drawing, say so, and reload once the context comes back (nothing is left half-built)
  renderer.domElement.addEventListener('webglcontextlost', (e) => {
    e.preventDefault(); renderer.setAnimationLoop(null);
    const m = document.createElement('div'); m.id = 'ctxlost'; m.textContent = 'Graphics context lost — waiting for the GPU to come back…';
    m.style.cssText = 'position:fixed;inset:0;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.7);color:#eee;font:14px ui-monospace,Menlo,monospace;z-index:90';
    document.body.appendChild(m);
  });
  renderer.domElement.addEventListener('webglcontextrestored', () => location.reload());

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(0xc2b89c, 0.0034);
  const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.12, 3600);

  const skyOvercast = { value: 0 }, skyDusk = { value: 0 };
  const sky = new Sky();
  // overcast / rain: pull the dome toward a soft grey that follows its own brightness (no sun disc or glare)
  sky.material.onBeforeCompile = (sh) => {
    sh.uniforms.uOvercast = skyOvercast; sh.uniforms.uDusk = skyDusk;
    sh.fragmentShader = 'uniform float uOvercast;\nuniform float uDusk;\n' + sh.fragmentShader.replace('gl_FragColor = vec4( texColor, 1.0 );', 'float ovL = dot(texColor, vec3(0.3, 0.55, 0.15)); texColor = mix(texColor, vec3(0.6, 0.65, 0.72) * clamp(ovL * 0.8, 0.0, 0.85), uOvercast);\n\t\t\tfloat duH = clamp(normalize(vWorldPosition - cameraPosition).y, 0.0, 1.0); texColor = max(texColor, uDusk * mix(vec3(0.16, 0.19, 0.42), vec3(0.03, 0.045, 0.15), sqrt(duH)));\n\t\t\tgl_FragColor = vec4( texColor, 1.0 );');
  };
  sky.scale.setScalar(1000);
  const su = sky.material.uniforms;
  su.turbidity.value = 8; su.rayleigh.value = 1.7; su.mieCoefficient.value = 0.004; su.mieDirectionalG.value = 0.8;
  const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 17), THREE.MathUtils.degToRad(158));
  su.sunPosition.value.copy(sunDir);
  sky.renderOrder = -2;
  scene.add(sky);

  const sun = new THREE.DirectionalLight(0xffd6a6, 1.3);
  sun.castShadow = true;
  const sc = sun.shadow.camera; sc.near = SH.near; sc.far = SH.far;
  // all sun-shadow settings live in src/config/shadows.js (Low / Medium / High presets; default Medium)
  let presetName: 'minimal' | 'low' | 'medium' | 'high' = tier.shadow, preset = shadowPresets[presetName], shadowTexel = (2 * preset.frustum) / preset.mapSize;
  const applyShadowPreset = (name: 'minimal' | 'low' | 'medium' | 'high'): void => {
    presetName = name; preset = shadowPresets[name];
    sun.shadow.map?.dispose(); sun.shadow.map = null;                 // re-allocate the map at the new size
    sun.shadow.mapSize.set(preset.mapSize, preset.mapSize);
    sc.left = -preset.frustum; sc.right = preset.frustum; sc.top = preset.frustum; sc.bottom = -preset.frustum; sc.updateProjectionMatrix();
    sun.shadow.bias = preset.bias; sun.shadow.normalBias = preset.normalBias; sun.shadow.radius = preset.radius; sun.shadow.blurSamples = preset.blurSamples;
    shadowTexel = (2 * preset.frustum) / preset.mapSize;
    shadowDirty = true;
  };
  applyShadowPreset(presetName);
  scene.add(sun, sun.target);
  const hemi = new THREE.HemisphereLight(0xa4c0a0, 0x4e3e28, 0.62);
  scene.add(hemi);

  const assets = new AssetManager(renderer);
  // HDR image-based lighting (Poly Haven CC0 overcast sky); falls back to the procedural sky if absent
  const hdrEnv = await assets.loadEnvironment();
  if (hdrEnv) scene.environment = hdrEnv;
  else {
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(sky as unknown as THREE.Scene).texture;
    pmrem.dispose();
  }
  setLoad(25, 'Building the mountain, shrines and garden…');
  const world = new World(assets);
  await world.build();
  setLoad(70, 'Planting forest and wildlife…');
  scene.add(world.group);
  sharedUniforms.uDecay.value.set(...((erasData.order as string[]).map((id) => (erasData.eras as Record<string, { decay: number }>)[id].decay) as [number, number, number, number]));
  const pollen = new Pollen();
  scene.add(pollen.points);
  const backdrop = new Backdrop();
  scene.add(backdrop.group);
  const fx = new ImpactFX();
  scene.add(fx.points);
  world.ruins.onImpact = (x, y, z, s) => fx.burst(x, y, z, s);
  world.interiors.onImpact = (x, y, z, s) => fx.burst(x, y, z, s);
  const gateDebug = new GateDebug(world.ruins);
  const leafFall = new LeafFall(world.mats.leafTex);
  scene.add(leafFall.mesh);
  // ---- weather (V), garden water + koi, planar reflection, wildlife, audio ----
  const weather = new Weather();
  scene.add(weather.streaks.mesh);
  const garden = world.garden, water = garden.water;
  const koi = new KoiSchool(garden.pondLocal, garden.pondRadius, garden.waterY, garden.obstacles, 18);
  garden.group.add(koi.group);
  const hy = (x: number, z: number): number => world.groundAt(x, z);
  const lm = (id: string): Landmark => world.landmarks.find((l) => l.id === id)!;
  const birdCenters = ['senbon', 'yotsutsuji', 'okusha', 'summit', 'honden'].map((id) => new THREE.Vector3(lm(id).x, hy(lm(id).x, lm(id).z) + 60, lm(id).z));
  const flyCenters = [...garden.mapleCenters.map((c) => new THREE.Vector3(c.x, garden.pondCenter.y - 0.3, c.z)), new THREE.Vector3(garden.pondCenter.x, garden.pondCenter.y - 0.3, garden.pondCenter.z),
    // also drift along the climb so they are seen on the path, not only in the garden
    ...['entrance', 'honden', 'senbon', 'okusha', 'yotsutsuji', 'summit'].map((id) => new THREE.Vector3(lm(id).x, hy(lm(id).x, lm(id).z) + 1.1, lm(id).z))];
  const wildlife = new Wildlife(birdCenters, flyCenters);
  scene.add(wildlife.group);
  const refl = new PlanarReflection(innerWidth * pr, innerHeight * pr);
  water.u.uReflTex.value = refl.target.texture;
  const audio = new AudioEngine();
  audio.muted = settings.state.muted; audio.volume = settings.state.volume;
  const audioState = { wind: 0, pondDist: 99, rain: 0, wet: 0, indoors: 0, altitude: 0, night: 0 };   // reused every frame (no allocation)
  const kick = (): void => audio.start();                       // browsers only allow audio after a user gesture
  addEventListener('pointerdown', kick); addEventListener('keydown', kick);
  const toastEl = document.createElement('div');
  toastEl.id = 'toast'; toastEl.setAttribute('role', 'status'); toastEl.setAttribute('aria-live', 'polite');
  toastEl.style.cssText = 'position:fixed;left:50%;bottom:64px;transform:translateX(-50%);font:13px ui-monospace,Menlo,monospace;padding:6px 14px;border-radius:14px;background:rgba(0,0,0,.55);color:#eee;opacity:0;transition:opacity .25s;pointer-events:none;z-index:40';
  document.body.appendChild(toastEl);
  let toastT = 0;
  const toast = (msg: string): void => { toastEl.textContent = msg; toastEl.style.opacity = '1'; toastT = 2.2; };
  // 4 nearest light-source point lights (lanterns + era lamps), pooled and re-targeted at ~2 Hz
  const lights = Array.from({ length: 4 }, () => new THREE.PointLight(0xffa85c, 5, 14, 2));
  lights.forEach((l) => scene.add(l));
  let lightAcc = 1;
  const bestD = new Float32Array(4), bestI = new Int16Array(4);
  const lightSources = [...world.lanterns, ...world.lamps];

  // ---- era system ----
  const rig = new LightingRig(scene, sun, hemi, renderer, su as Record<string, { value: number }>, lights, world.mats.glow);
  const box = new THREE.Box3(new THREE.Vector3(-1350, -20, BOUNDS.z0), new THREE.Vector3(1250, 330, 1950));
  rig.weather = weather.mod;
  const era = new EraTransitionManager({ torii: world.torii, interiors: world.interiors, props: world.eraProps, colliders: world.colliders, rig, box, camera: camera.position, onCommit: (e) => { setAO(packAt(e).atmosphere.aoDefault); } });
  renderer.debug.onShaderError = (gl, prog, vs, fs) => {
    console.error('[shader] compile/link failure — restoring committed era', gl.getProgramInfoLog(prog)?.slice(0, 300), gl.getShaderInfoLog(vs)?.slice(0, 600), gl.getShaderInfoLog(fs)?.slice(0, 900));
    era.fail();
  };

  const controller = new Controller(camera, renderer.domElement, world);
  const start = world.landmarks[0];
  controller.setStart(start.x, start.z, start.yaw);
  const hud = new HUD();
  const bilingual = () => hud.bilingual;
  const yearTicker = new YearTicker(bilingual);
  const interact = new Interactor(world, bilingual);
  const viewDir = new THREE.Vector3();
  const info = document.getElementById('info')!;
  controller.onLockChange = (l) => { info.style.display = l ? 'none' : 'block'; };
  addEventListener('keydown', (e) => {
    if (e.code === 'KeyT' && !e.repeat) era.travel(1, camera.position);   // forward timelapse; ignored while one is running
    if (e.code === 'KeyB' && !e.repeat) era.travel(-1, camera.position);  // backward timelapse
    if (e.code === 'KeyV' && !e.repeat) { weather.next(); setWeather(weather.id); settings.setWeather(weather.id); }   // weather / light cycle (G is the gate overlay)
    if (e.code === 'KeyF' && !e.repeat) { const cur = settings.state.reflection, m = cur === 'planar' ? 'ssr' : cur === 'ssr' ? 'env' : 'planar'; settings.sync({ reflection: m }); reflAuto = true; toast(`Water reflections: ${m === 'planar' ? 'Planar (real-time mirror)' : m === 'ssr' ? (aoOn ? 'Screen-space (SSR)' : 'Screen-space (SSR) — needs AO (Q), using the environment map for now') : 'Environment map'}`); }
    if (e.code === 'KeyM' && !e.repeat) { audio.start(); const m = audio.toggleMute(); settings.sync({ muted: m }); toast(m ? 'Audio muted' : 'Audio on'); }
    if (e.code === 'KeyO' && !e.repeat) settings.toggle();
    if (e.code === 'KeyE' && !e.repeat) interact.activate();
  });
  // clicking the top year readout steps backward through the eras (needs the cursor, i.e. pointer unlocked; B does the same while locked)
  const yearEl = document.getElementById('year')!;
  yearEl.addEventListener('click', (ev) => { ev.stopPropagation(); era.travel(-1, camera.position); });
  yearEl.setAttribute('role', 'button'); yearEl.tabIndex = 0;   // keyboard users: focus it and press Enter / Space to travel back
  yearEl.addEventListener('keydown', (ev) => { if (ev.code === 'Enter' || ev.code === 'Space') { ev.preventDefault(); ev.stopPropagation(); era.travel(-1, camera.position); } });
  addEventListener('mousedown', () => { if (document.pointerLockElement) interact.activate(); });

  // ---- post: MSAA HDR target -> subtle bloom -> ACES output ----
  const rt = new THREE.WebGLRenderTarget(innerWidth * pr, innerHeight * pr, { type: THREE.HalfFloatType });
  const composer = new EffectComposer(renderer, rt);
  composer.setPixelRatio(pr);
  const plain = new RenderPass(scene, camera);
  plain.enabled = false;                       // used only when AO is switched off
  composer.addPass(plain);
  // Ground-truth-style SSAO (half-res): contact shadows under eaves, around lamp bases and fern roots
  const ao = new N8AOPass(scene, camera, innerWidth, innerHeight);
  ao.configuration.aoRadius = 2.6; ao.configuration.distanceFalloff = 1.2; ao.configuration.intensity = 2.0;
  ao.configuration.halfRes = true; ao.configuration.gammaCorrection = false;
  ao.setQualityMode('Medium');
  (ao as unknown as { autoDetectTransparency: boolean }).autoDetectTransparency = false; ao.configuration.transparencyAware = false;   // it re-rendered the scene twice more per frame, only to keep AO off dust motes and contact decals
  composer.addPass(ao);
  const ssr = makeWaterSSR();                  // screen-space water reflections (enabled only near the pond, only with AO's depth)
  composer.addPass(ssr.pass);
  const finish = new FinishPass();             // god rays + bloom + tone mapping + grade + SMAA
  composer.addPass(finish);
  let aoOn = true;
  const setAO = (on: boolean) => { aoOn = on; ao.enabled = on; plain.enabled = !on; setMsaa(); };

  // ---- quality tiers + dynamic resolution ----
  const coverMeshes: { m: THREE.InstancedMesh; c: THREE.Vector3; r: number; end: number }[] = [];
  const CULL_LAYER = 29;                       // meshes beyond their fade-out distance move here (the camera only draws layer 0)
  const applyRes = (): void => {
    const eff = pr * adaptive.scale;
    renderer.setPixelRatio(eff);
    renderer.setSize(innerWidth, innerHeight);
    composer.setPixelRatio(eff);
    composer.setSize(innerWidth, innerHeight);
    ao.setSize(innerWidth * eff, innerHeight * eff);             // the scene is drawn into this pass' own buffer: it has to match the screen buffers
    refl.resize(innerWidth * eff, innerHeight * eff);
  };
  /** only the plain scene pass draws geometry into these buffers; the AO pass has its own, so with AO on multi-sampling only made every full-screen pass slower */
  const setMsaa = (): void => {
    const n = aoOn ? 0 : tier.msaa;
    for (const t of [composer.renderTarget1, composer.renderTarget2]) { if (t.samples !== n) { t.samples = n; t.dispose(); } }
  };
  // reduced motion (settings panel / prefers-reduced-motion): far fewer falling leaves and pollen specks
  const applyMotion = (): void => { const k = tier.particles * (settings.state.reducedMotion ? 0.3 : 1); leafFall.setScale(k); pollen.setScale(k); };
  let detail: StaticDetail | null = null;      // built once the world is complete
  let warmed = false;                          // nothing is skipped until everything has been drawn once
  let reflAuto = true;      // false after the auto-fallback to the environment map (frame time over 20 ms near the pond)
  const applyTier = (name: TierName, why: string): void => {
    tierName = name; tier = TIERS[name]; tierWhy = why;
    pr = Math.min(window.devicePixelRatio || 1, tier.pixelRatioCap);
    adaptive.reset();
    applyRes();
    applyShadowPreset(tier.shadow);
    setAO(tier.ao); finish.rays = tier.rays; finish.bloom = tier.bloom;
    setLodScale(tier.lod); world.forest.markDirty();
    applyMotion();
    wildlife.setCounts(Math.round(MAX_BIRDS * tier.particles), Math.round(MAX_BUTTERFLIES * tier.particles));
    weather.streaks.setScale(tier.particles);
  };
  addEventListener('keydown', (e) => { if (e.code === 'KeyQ' && !e.repeat) setAO(!aoOn); });

  function onSetting(st: SettingsState, k: keyof SettingsState): void {
    if (k === 'quality') { if (st.quality === 'auto') { const d = detectTier(renderer.getContext()); applyTier(d.tier, d.why); } else applyTier(st.quality, 'chosen by you'); }
    else if (k === 'dynRes') adaptive.enabled = dynAllowed && st.dynRes;
    else if (k === 'reflection') reflAuto = true;
    else if (k === 'volume') audio.setVolume(st.volume);
    else if (k === 'muted') audio.setMuted(st.muted);
    else if (k === 'reducedMotion') applyMotion();
  }
  function setWeather(id: WeatherId): void { weather.set(id); rig.reapply(); toast(`${weather.label.en} · ${weather.label.ja}  (${weather.label.kelvin})`); }
  const find = (t: string | number): Landmark | undefined =>
    typeof t === 'number' ? world.landmarks[t - 1] : world.landmarks.find((l) => l.id === t);
  const teleport = (t: string | number) => { const l = find(t); if (l) controller.teleport(l.x, l.z, l.yaw); };
  addEventListener('keydown', (e) => {
    const m = /^Digit([1-8])$/.exec(e.code);
    if (m && !e.repeat) teleport(Number(m[1]));
  });
  const eraIdx = (e: 'modern' | 'edo' | 'meiji' | 'future' | number): EraId => (typeof e === 'number' ? e : ({ modern: 0, edo: 1, meiji: 2, future: 3 } as const)[e]) as EraId;
  window.__DEBUG_CAMERA__ = {
    landmarks: () => world.landmarks.map((l) => l.id),
    gateCounts: () => ({ ...world.ruins.counts }),
    gateVariants: () => VARIANTS.length,
    foxes: () => world.kitsune.map((k) => ({ ...k })),
    flyProbe: () => wildlife.probe(),
    pinFlies: (x, y, z, on = true) => wildlife.pin(x, y, z, on),
    nearTrees: (x, z, n = 5) => world.forest.trees.map((t) => ({ x: t.x, y: t.y, z: t.z, d: Math.hypot(t.x - x, t.z - z) })).sort((a, b) => a.d - b.d).slice(0, n),
    show: (name, on) => { let n = 0; scene.traverse((o) => { if (o.name === name) { o.visible = on; n++; } }); return n; },
    shadowPreset: (name) => applyShadowPreset(name),
    quality: (name) => { if (name) { settings.sync({ quality: name }); onSetting(settings.state, 'quality'); } return { tier: tierName, scale: adaptive.scale, why: tierWhy }; },
    weather: (id) => { if (id) { weather.set(id, true); rig.reapply(); } return { id: weather.id, wet: weather.wet, rain: weather.rain }; },
    reflection: (mode) => { if (mode) { settings.sync({ reflection: mode }); reflAuto = true; } return { mode: settings.state.reflection, active: water.u.uPlanar.value > 0.5 || ssr.pass.enabled, ssr: ssr.pass.enabled }; },
    garden: () => { const w = world.walkAt(garden.pondCenter.x, garden.pondCenter.z); return { x: garden.pondCenter.x, y: garden.pondCenter.y, z: garden.pondCenter.z, r: garden.pondRadius, rot: garden.rot, koi: koi.mesh.count, walkY: w }; },
    audio: () => ({ started: audio.started, running: audio.running, muted: audio.muted }),
    koiProbe: (i: number) => koi.probe(i),
    wildlife: () => ({ birds: wildlife.birdCount(), butterflies: wildlife.butterflyCount(), koi: koi.count }),
    settings: (open) => { if (open === true) settings.open(); else if (open === false) settings.close(); return { ...settings.state, open: settings.isOpen }; },
    shadowStats: () => ({ renders: shadowRenders, frames: shadowFrames }),
    halls: () => world.interiors.halls.map((h) => ({ x: h.ox, y: h.oy, z: h.oz, yaw: h.yaw, sc: h.sc, amt: h.amt })),
    ground: (x, z) => world.walkAt(x, z),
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
    placeAt: (x, z, yaw, pitch = 0) => { controller.teleport(x, z, yaw); controller.pitch = pitch; camera.updateMatrixWorld(); },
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
    setPose: (x, y, z, yaw, pitch) => { controller.pos.set(x, y, z); controller.yaw = yaw; controller.pitch = pitch; controller.eyeY = y + 1.7; },
    teleport,
    stats: () => ({ torii: world.toriiCount, lanterns: world.lanterns.length, trees: world.forest.trees.length, lod: world.forest.stats(), colliders: world.colliders.count, calls: renderer.info.render.calls, tris: renderer.info.render.triangles }),
    setYawPitch: (yaw, pitch) => { controller.yaw = yaw; controller.pitch = pitch; },
    setEra: (e) => era.setImmediate(eraIdx(e)),
    openPack: async (id) => { const r = await openDataPack(id as PackId); return { state: r.state, issues: r.issues }; },
    packState: (id) => packLoadState(id as PackId),
    travel: (dir) => era.travel(dir, camera.position),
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
    perf: () => {
      // rough GPU texture memory of every texture reachable from a scene material (RGBA8, +1/3 for mips)
      const seen = new Set<THREE.Texture>(); let bytes = 0;
      scene.traverse((o) => { const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined; for (const mm of Array.isArray(m) ? m : m ? [m] : []) for (const v of Object.values(mm)) { const t = v as THREE.Texture; if (t && (t as { isTexture?: boolean }).isTexture && !seen.has(t)) { seen.add(t); const im = t.image as { width?: number; height?: number } | null; if (im?.width) bytes += im.width * im.height! * 4 * (t.generateMipmaps ? 1.33 : 1); } } });
      return { cpuMs: hud.cpuMs, renderMs: hud.renderMs, avgMs: hud.avgMs, low1Ms: hud.low1Ms, geometries: renderer.info.memory.geometries, textures: renderer.info.memory.textures, textureMB: bytes / 1048576, programs: renderer.info.programs?.length ?? 0 };
    },
    state: () => ({ x: controller.pos.x, y: controller.pos.y, z: controller.pos.z, eyeY: controller.eyeY, yaw: controller.yaw, pitch: controller.pitch, groundY: world.groundAt(controller.pos.x, controller.pos.z), grounded: controller.grounded }),
  };

  addEventListener('resize', () => {
    applyRes();
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  });

  const clock = new THREE.Timer();
  const UPV = new THREE.Vector3(0, 1, 0), lr = new THREE.Vector3(), lu = new THREE.Vector3(), snapT = new THREE.Vector3();
  const sunNdc = new THREE.Vector3(), sunFwd = new THREE.Vector3(), goldTint = new THREE.Color(1, 0.78, 0.5);
  let curElev = 17, curSky = 17, inside = 0, coverAcc = 0, coverBuilt = false, wasActive = false, reflSlow = 0, lastX = controller.pos.x, lastZ = controller.pos.z;
  const skyDir = new THREE.Vector3(), frustum = new THREE.Frustum(), frustumM = new THREE.Matrix4(), pondSphere = new THREE.Sphere(garden.pondCenter, 9);
  const lampCol = new THREE.Color();
  const fadeS = Math.max(0.1, buildingsData.defaults.transition.fadeSeconds);
  const offset = sunDir.clone().multiplyScalar(120);
  renderer.setAnimationLoop(() => {
    const tFrame0 = performance.now();
    clock.update();
    const rawDt = clock.getDelta();
    const dt = Math.min(rawDt, 0.05); // simulation step is clamped; the stats HUD gets the real frame time
    controller.update(dt);
    era.update(dt);
    if (weather.update(dt)) rig.reapply();                       // weather modifiers are still easing: re-blend lights, fog and sky
    if (toastT > 0) { toastT -= dt; if (toastT <= 0) toastEl.style.opacity = '0'; }
    world.setFuture(era.active ? (era.era === 3 || era.target === 3) : era.era === 3);
    if (era.active && !wasActive) audio.bell(era.dir === 1);     // resonant bell + wind shimmer as a time wave starts
    wasActive = era.active;
    // entering / leaving a hall: smoothly dim the sun, sky and environment and lift exposure (and back out again)
    const inNow = world.insideRoom(controller.pos.x, controller.pos.z) ? 1 : 0;
    inside += (inNow - inside) * Math.min(1, dt / fadeS * 2.2);
    if (Math.abs(inside - inNow) < 0.004) inside = inNow;
    const fut = era.active ? THREE.MathUtils.lerp(era.era === 3 ? 1 : 0, era.target === 3 ? 1 : 0, era.progress) : (era.era === 3 ? 1 : 0);
    rig.setInterior(inside, fut);
    {
      const ap = packAt(era.active ? (era.progress > 0.5 ? era.target : era.era) : era.era).atmosphere;
      lampCol.setHex(ap.lampColor);
      world.interiors.update(dt, camera.position, sunDir, lampCol, 1 - 0.85 * fut);
    }
    sharedUniforms.uTime.value = clock.getElapsed();
    world.update(dt, camera.position);
    lightAcc += dt;
    if (lightAcc > 0.5) {
      lightAcc = 0;
      // pick the 4 nearest lit sources without allocating (insertion into a fixed-size scratch list)
      const cp = controller.pos, nl = world.lanterns.length, off = world.lanternOff.array as Float32Array;
      bestD.fill(1e12); bestI.fill(-1);
      for (let i = 0; i < lightSources.length; i++) {
        if (i < nl && off[i] > 0.5) continue; // snuffed lantern casts no light
        const d = lightSources[i].distanceToSquared(cp);
        if (d >= bestD[3]) continue;
        let k = 3; while (k > 0 && bestD[k - 1] > d) { bestD[k] = bestD[k - 1]; bestI[k] = bestI[k - 1]; k--; }
        bestD[k] = d; bestI[k] = i;
      }
      for (let i = 0; i < 4; i++) {
        const l = lights[i];
        if (bestI[i] >= 0 && bestD[i] < 45 * 45) l.position.copy(lightSources[bestI[i]]); else l.position.set(0, -1e4, 0);   // parked out of range: hiding it would change the light count and recompile every material mid-walk
      }
    }
    if (Math.abs(rig.sunElev - curElev) > 0.01 || Math.abs(rig.skyElev - curSky) > 0.01) { // era pack + weather set the sun / sky elevation
      curElev = rig.sunElev; curSky = rig.skyElev;
      sunDir.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - curElev), THREE.MathUtils.degToRad(158));
      skyDir.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - curSky), THREE.MathUtils.degToRad(158));
      su.sunPosition.value.copy(skyDir); offset.copy(sunDir).multiplyScalar(120);
      shadowDirty = true;
    }
    // sun shadow frustum follows the player, snapped to shadow-map texels so shadow edges do not shimmer while walking
    {
      lr.crossVectors(UPV, sunDir).normalize(); lu.crossVectors(sunDir, lr);
      const px = controller.pos.dot(lr), py = controller.pos.dot(lu), pz = controller.pos.dot(sunDir);
      // the map is only re-rendered when the frustum centre moves one coarse step (16 texels), so walking costs ~5 shadow passes a second, not 60
      const step = shadowTexel * 16;
      snapT.copy(controller.pos).addScaledVector(lr, Math.round(px / step) * step - px).addScaledVector(lu, Math.round(py / step) * step - py).addScaledVector(sunDir, Math.round(pz / step) * step - pz);   // all three axes: any movement along the sun used to redraw the map every frame
      if (snapT.distanceToSquared(sun.target.position) > 1e-6) shadowDirty = true;
      sun.target.position.copy(snapT);
      sun.position.copy(snapT).add(offset);
    }
    // Reclaimed Future light: soft, long, dappled shadows and slow cloud shadows; the other eras keep crisp shadows
    {
      const f = era.active ? THREE.MathUtils.lerp(era.era === 3 ? 1 : 0, era.target === 3 ? 1 : 0, era.progress) : (era.era === 3 ? 1 : 0);
      const pe = SH.perEra, soft = THREE.MathUtils.lerp(pe.modern.radius, pe.future.radius, f);
      sun.shadow.radius = preset.radius * (soft / 3) * Math.min(2, weather.soft);
      sharedUniforms.uCloud.value = pe.future.cloudShadows ? f : 0;
      sharedUniforms.uDapple.value = preset.canopyShadows ? f * pe.future.canopyStrength : 0;
      pollen.setAmount(f); pollen.update(camera.position);
    }
    sky.position.copy(camera.position);
    backdrop.update(camera.position, era.era, era.target, era.progress, (scene.fog as THREE.FogExp2).color);
    leafFall.update(camera.position);
    weather.streaks.follow(camera.position);
    const pondD = camera.position.distanceTo(garden.pondCenter);
    {
      const night = 1 - THREE.MathUtils.smoothstep(weather.mod.sunMul, 0.05, 0.3);
      wildlife.setAmounts(weather.birds, weather.flies * (1 - night));
      koi.update(dt, pondD);
      const cp = controller.pos, mv = Math.hypot(cp.x - lastX, cp.z - lastZ); lastX = cp.x; lastZ = cp.z;
      const pn = world.path.nearest(cp.x, cp.z);
      const surf: Surface = pondD < 15 ? 'gravel' : pn.d < pn.hw ? 'stone' : 'earth';
      audio.walk(mv, controller.grounded, mv / Math.max(dt, 1e-3), surf, weather.wet);
      audioState.wind = rig.wind; audioState.pondDist = pondD; audioState.rain = weather.rain; audioState.wet = weather.wet; audioState.indoors = inside; audioState.altitude = Math.min(1, Math.max(0, cp.y / 240)); audioState.night = night;
      audio.update(dt, audioState);
    }
    fx.update(dt, innerHeight);
    gateDebug.update(camera);
    // sun -> view space (leaf translucency) and screen space (god rays)
    camera.updateMatrixWorld();
    sharedUniforms.uSunView.value.copy(sunDir).transformDirection(camera.matrixWorldInverse);
    sharedUniforms.uSunColor.value.copy(sun.color).multiplyScalar(sun.intensity * 0.55);
    { const k = Math.min(1, Math.max(0, (sunDir.y - 0.04) / 0.36)); sharedUniforms.uFarDim.value = 0.32 + 0.68 * k * k * (3 - 2 * k); }
    sunNdc.copy(camera.position).addScaledVector(sunDir, 1000).project(camera);
    const fwd = camera.getWorldDirection(sunFwd).dot(sunDir);
    finish.sun.uv.set(sunNdc.x * 0.5 + 0.5, sunNdc.y * 0.5 + 0.5);
    finish.sun.visible = THREE.MathUtils.smoothstep(fwd, -0.15, 0.45);
    finish.sun.strength = 0.24 + 0.5 * weather.mod.rayAdd;
    skyDusk.value = 1 - THREE.MathUtils.smoothstep(weather.mod.sunMul, 0.12, 0.35);   // indigo dusk floor so the dome never goes black
    skyOvercast.value = weather.mod.cloud; su.cloudCoverage.value = 0.4 + 0.6 * weather.mod.cloud; su.cloudDensity.value = 0.4 + 0.45 * weather.mod.cloud; su.mieDirectionalG.value = 0.8 - 0.45 * weather.mod.cloud;
    finish.time = clock.getElapsed() % 1;
    finish.sun.tint.copy(sun.color).lerp(goldTint, 0.5);
    // static-shadow policy: re-render the sun's shadow map only when it can have changed (see shadowDirty), while a transition or a hall is animating, or every 0.6 s as a safety net
    shadowFrames++; shadowAge += dt;
    if (shadowDirty || era.active || inside !== inNow || shadowAge > 0.6) { renderer.shadowMap.needsUpdate = true; shadowDirty = false; shadowAge = 0; shadowRenders++; }
    // ground cover that is already faded out is moved off the camera's layer so it costs no draw call (and no vertex work)
    coverAcc += dt;
    if (coverAcc > 0.3 && warmed) {
      coverAcc = 0;
      if (coverMeshes.length === 0 && !coverBuilt) {
        coverBuilt = true;
        scene.traverse((o) => {
          const im = o as THREE.InstancedMesh;
          const end = Number((im.material as THREE.Material & { defines?: Record<string, string> })?.defines?.WX_FADE1);
          if (!im.isInstancedMesh || !end || im.name.includes('stairs')) return;
          if (!im.boundingSphere) im.computeBoundingSphere();
          const bs = im.boundingSphere!;
          coverMeshes.push({ m: im, c: bs.center.clone().applyMatrix4(im.matrixWorld), r: bs.radius * Math.max(im.matrixWorld.elements[0], 1e-3), end });
        });
      }
      const cp = camera.position;
      for (const cm of coverMeshes) {
        const far = cm.c.distanceTo(cp) - cm.r > cm.end * tier.cover;
        if (far !== (cm.m.layers.mask === 1 << CULL_LAYER)) cm.m.layers.set(far ? CULL_LAYER : 0);
      }
    }
    hud.tierText = `${tierName}${adaptive.scale < 1 ? ' · scale ' + adaptive.scale.toFixed(2) : ''}  (shadow renders ${shadowRenders}/${shadowFrames})  water: ${water.u.uPlanar.value > 0.5 ? 'planar' : ssr.pass.enabled ? 'SSR' : 'env'}`;
    const tFrame1 = performance.now();
    renderer.info.reset();
    // pond water: rain ripples every frame; the planar mirror pass only while the pond is on screen and close
    water.u.uRainRipple.value = weather.rain;
    {
      const rmode = settings.state.reflection;
      let near = rmode !== 'env' && reflAuto && tier.planar && pondD < 55;
      if (near) { camera.updateMatrixWorld(); frustumM.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(frustumM); near = frustum.intersectsSphere(pondSphere); }
      const planar = near && rmode === 'planar';
      // SSR reads the scene depth the AO pass renders; without AO (Q off / tier) the pond keeps its environment-map reflection
      const aoDepth = (ao as unknown as { beautyRenderTarget?: THREE.WebGLRenderTarget }).beautyRenderTarget?.depthTexture ?? null;
      const ssrOn = near && rmode === 'ssr' && aoOn && !!aoDepth;
      ssr.pass.enabled = ssrOn;
      if (ssrOn) ssr.update(camera, garden.pondCenter, water.u.uRadius.value, sharedUniforms.uTime.value, rig.wind, aoDepth);
      water.u.uPlanar.value = planar ? 1 : 0;
      world.forest.cull(camera, planar ? garden.pondCenter.y : null);
      if (warmed) detail?.update(camera.position, renderer.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))));
      if (planar) refl.render(renderer, scene, camera, garden.pondCenter.y, water.u.uTexMat.value);
      if (planar || ssrOn) {
        // automatic fallback to the environment map when frames run long while the mirror is on
        reflSlow = hud.avgMs > 20 ? reflSlow + dt : 0;
        if (reflSlow > 3) { reflAuto = false; reflSlow = 0; toast('Water reflections: environment map (frame time over 20 ms)'); }
      } else reflSlow = 0;
    }
    composer.render();
    if (SYNC) renderer.getContext().finish();   // ?sync: include the GPU's (or software rasteriser's) work in the render time
    hud.cpuMs = tFrame1 - tFrame0; hud.renderMs = performance.now() - tFrame1;
    let best: Landmark | null = null, bd = 1e9;
    const ps = world.path.nearest(controller.pos.x, controller.pos.z).s;
    for (const l of world.landmarks) {
      if (l.id === 'koi') continue;
      const d = Math.abs(l.s - ps);
      if (d < bd) { bd = d; best = l; }
    }
    if (Math.hypot(world.pond.x - controller.pos.x, world.pond.z - controller.pos.z) < 40) best = world.landmarks[7];
    const label = era.active ? `⏳ ${eraLabel(era.era, false)} → ${eraLabel(era.target, false)}  ${(era.progress * 100).toFixed(0)}%` : eraLabel(era.era, hud.bilingual);
    camera.getWorldDirection(viewDir);
    interact.update(dt, camera.position, viewDir, era.era);
    yearTicker.update(dt, era.active, era.progress, era.era, era.target, era.era, era.dir);
    const cur = packAt(era.era);
    hud.update(rawDt, renderer, controller.pos.y, best, label + `  · ${weather.label.en}` + (aoOn ? '' : '  · AO off'), cur.locationLabel, cur.elevationLabel);
    // adaptive quality: sustained frame time over budget -> render scale down a step; at the floor -> the next lower tier
    {
      const act = adaptive.update(rawDt, hud.avgMs, tier.budgetMs, tier.minScale);
      if (act === 'scale') applyRes();
      else if (act === 'tier') { const nx = ORDER[ORDER.indexOf(tierName) + 1]; if (nx) applyTier(nx, `lowered automatically (frame time over ${tier.budgetMs} ms)`); }
    }
  });
  document.addEventListener('visibilitychange', () => { adaptive.cool = 3; adaptive.over = adaptive.under = 0; shadowDirty = true; });   // a hidden tab pauses rAF; do not mistake the gap for slowness
  // pre-compile every shader variant (all four eras, rain, wildlife) into the composer's target format, so the first time travel or first rain does not hitch
  // the rigged monarch replaces the built-in butterfly (kept if the files are missing)
  try { await wildlife.loadModel(import.meta.env.BASE_URL + 'models/butterfly/'); } catch (err) { console.info('butterfly model not loaded, using the built-in one:', err); }
  // the sculpted koi replace the built-in fish (kept if the files are missing)
  try { await koi.loadModel(import.meta.env.BASE_URL + 'models/koi/'); } catch (err) { console.info('koi model not loaded, using the built-in fish:', err); }
  shareSceneVertices(scene);
  const still = (o: THREE.Object3D | null): boolean => { for (; o; o = o.parent) if (o === koi.group || o === wildlife.group || o === leafFall.mesh || o === water.mesh || o.name === 'ruined-city') return false; return true; };
  detail = new StaticDetail([world.group, garden.group], (x, z) => world.terrainAt(x, z), BOUNDS, (m) => !still(m) || !!(m.material as THREE.Material & { defines?: Record<string, string> }).defines?.WX_FADE1);
  // objects that appear in the pond's planar reflection (reflection layer 1): everything solid except ground cover, the water itself, fish and wildlife
  scene.traverse((o) => {
    const m = o as THREE.InstancedMesh;
    if (m.name === 'moss-lawn' || m.name === 'pond-pebbles' || m.name === 'karesansui') return;   // flat on the ground behind the curb: never visible in the water
    if (!m.isMesh || m === water.mesh || o.parent === koi.group || m === leafFall.mesh || o.parent === wildlife.group || o.parent?.name === 'ruined-city') return;
    if (m.isInstancedMesh && Number((m.material as THREE.Material & { defines?: Record<string, string> }).defines?.WX_FADE1)) return;   // ferns, grass, moss, vines
    m.layers.enable(PlanarReflection.LAYER);
  });
  sky.layers.enable(PlanarReflection.LAYER);
  scene.traverse((o) => { if ((o as THREE.Light).isLight) o.layers.enable(PlanarReflection.LAYER); });   // without its lights the mirrored world was unlit, and every material swapped shaders twice a frame
  setLoad(92, 'Compiling shaders…');
  try {
    weather.streaks.mesh.visible = true; wildlife.group.children.forEach((c) => { c.visible = true; });
    renderer.setRenderTarget(composer.renderTarget1);
    for (const e of [3, 1, 2, 0] as const) { era.setImmediate(e); if (renderer.extensions.has('KHR_parallel_shader_compile')) await renderer.compileAsync(scene, camera); else renderer.compile(scene, camera); }
    // draw everything that exists once, shadows and pond mirror included, so no first visit, time travel or first rain has to stop for uploads
    setLoad(96, 'Warming up…');
    const was: [THREE.Object3D, boolean, boolean][] = [];
    scene.traverse((o) => { was.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false; });
    renderer.shadowMap.needsUpdate = true;
    refl.render(renderer, scene, camera, garden.pondCenter.y, water.u.uTexMat.value); composer.render();
    for (const [o, v, f] of was) { o.visible = v; o.frustumCulled = f; }
  } catch (err) { console.warn('shader pre-compile skipped:', err); }
  warmed = true;
  renderer.setRenderTarget(null);
  applyTier(tierName, tierWhy);
  setLoad(100, 'Ready');
  if (loadEl) { loadEl.style.opacity = '0'; setTimeout(() => loadEl.remove(), 600); }
  window.__READY__ = true;
}

main().catch((e) => {
  console.error(e);
  const i = document.getElementById('info');
  if (i) i.textContent = 'Startup error: ' + (e as Error).message;
});
