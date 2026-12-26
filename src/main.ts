import './materials/LightCulling';
import { shadows as SH, shadowPresets } from './config/shadows.js';
import { Ambience } from './world/Ambience';
import { flamePhase, flicker, setFlickerLimit } from './materials/Flame';
import { TIERS, ORDER, requestedTier, detectTier, rememberTier, setCoats, pixelRatio, AdaptiveQuality, type TierName } from './core/Quality';
import type { Nearest } from './world/MountainPath';
import { Weather, type WeatherId } from './world/Weather';
import { LightPools } from './world/LightPools';
import { GroundBirds } from './world/GroundBirds';
import { Breath, StepPrints, ValleyMist } from './world/PathLife';
import { patchSky, skyUniforms } from './world/NightSky';
import { HOUR_OF, SLOW_DAY, SkyClock } from './ui/SkyClock';
import { Things } from './ui/Things';
import { Tour, type TourNow } from './ui/Tour';
import { Rites } from './story/Rites';
import { Haptics, TouchControls } from './player/Touch';
import { LowGates } from './world/LowGates';
import { Visitors } from './world/Visitors';
import { Charm, seasonOf } from './story/Charm';
import { AskBox } from './ui/AskBox';
import { KoiSchool } from './world/Koi';
import { Wildlife, MAX_BIRDS, MAX_BUTTERFLIES } from './world/Wildlife';
import { PlanarReflection } from './world/Water';
import { AudioEngine, type AudioState, type Surface } from './audio/Audio';
import { Captions } from './ui/Captions';
import { SettingsPanel, type SettingsState } from './ui/Settings';
import { setLodScale } from './world/Forest';
import { hutNight } from './world/HutMaterial';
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
import { EraTransitionManager, LightingRig } from './era/Era';
import { eraLabel } from './era/EraData';
import { JOURNEY, packAt } from './packs/registry';
import { YearTicker } from './ui/YearTicker';
import { Interactor } from './ui/Interact';
import { ImpactFX } from './world/ImpactFX';
import { Journey } from './story/Journey';
import { WorldHouse } from './story/WorldHouse';
import { Fireflies } from './world/Fireflies';
import { GamepadInput } from './player/Gamepad';
import { Foxes } from './world/Foxes';
import { markStyle } from './story/Foxfire';
import { Minimap } from './ui/Minimap';
import { Journal } from './ui/Journal';
import { PhotoMode, fullscreen, shareGame } from './ui/PhotoMode';
import { Gallery } from './ui/Gallery';
import { ListBox } from './ui/ListBox';
import { menuBar } from './ui/MenuBar';
import { WayStones } from './world/WayStones';
import { clearCover } from './world/Spots';
import { HouseYard } from './story/HouseYard';
import { Echoes } from './story/Echoes';
import { Credits } from './story/Credits';
import { MENU, PLUS, ROLL } from './data/plusText';
import { makeDepthBlur } from './post/DepthBlur';
import { PlayerName } from './story/PlayerName';
import { HomeLife } from './story/HomeLife';
import { HouseBlossoms } from './world/HouseBlossoms';
import { StageHUD } from './ui/StageHUD';
import { showKeys } from './ui/KeyLabels';

declare global { interface Window { __READY__?: boolean } }

const SYNC = new URLSearchParams(location.search).has('sync');

async function main(): Promise<void> {
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' });
  const loadEl = document.getElementById('loading'), loadMsg = document.getElementById('loadmsg'), loadBar = document.getElementById('loadbar');
  const setLoad = (pct: number, msg: string): void => { if (loadMsg) loadMsg.textContent = msg; if (loadBar) loadBar.style.width = `${pct}%`; };
  setLoad(8, 'Preparing renderer…');
  let journey: Journey | null = null;
  // the menu without a mouse: Enter walks in. Registered before the scenes, which hold the other keys back while they play
  let menuOpen = (): boolean => false, enterByKey = (): void => undefined;
  addEventListener('keydown', (e) => { const t = e.target as HTMLElement, go = t.classList?.contains('go'); if (e.repeat || !menuOpen() || !(go || (t === document.body && e.code === 'Enter')) || (e.code !== 'Enter' && e.code !== 'Space')) return; e.preventDefault(); e.stopImmediatePropagation(); enterByKey(); }, true);
  const settings = new SettingsPanel({ onChange: (st, k) => onSetting(st, k), onWeather: (id) => setWeather(id), onRestart: () => journey?.restart() });
  // quality tier: ?quality=low|medium|high, else the settings panel's choice, else picked from GPU / device hints
  const requested = requestedTier(settings.state.quality), detected = detectTier(renderer.getContext());
  let tierName: TierName = requested === 'auto' ? detected.tier : requested;
  let tier = TIERS[tierName];
  let tierWhy = requested === 'auto' ? detected.why : 'chosen by you';
  let pr = pixelRatio(tier);
  const dynAllowed = new URLSearchParams(location.search).get('dyn') !== '0';
  const adaptive = new AdaptiveQuality(dynAllowed && settings.state.dynRes); let displayMs = 1000 / 60;
  {                                            // the display's frame interval, for the quality controller: the third shortest of 60 (frames that loading held up are longer)
    const gaps: number[] = []; let last = 0;
    const probe = (t: number): void => { if (last) gaps.push(t - last); last = t; if (gaps.length < 60) requestAnimationFrame(probe); else { displayMs = Math.min(1000 / 30, Math.max(4, gaps.sort((x, y) => x - y)[2])); adaptive.refreshMs = settings.state.fpsCap === 'off' ? displayMs : 1000 / Number(settings.state.fpsCap); }; };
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

  const sky = new Sky();
  patchSky(sky.material);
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
  sharedUniforms.uDecay.value.set(packAt(0).decay, packAt(1).decay, packAt(2).decay, packAt(3).decay);
  const backdrop = new Backdrop();
  scene.add(backdrop.group);
  const fx = new ImpactFX();
  scene.add(fx.points);
  world.ruins.onImpact = (x, y, z, s) => fx.burst(x, y, z, s);
  world.interiors.onImpact = (x, y, z, s) => fx.burst(x, y, z, s);
  world.torii.fx.onDust = (x, y, z, s) => fx.burst(x, y, z, s);
  // what moves by itself in each era: leaves, specks, valley smoke, trains and lights, lamp flicker (`ambience` in the packs)
  const ambience = new Ambience(world.valley, world.mats.leafTex, (scene.fog as THREE.FogExp2).color);
  scene.add(ambience.group); const fireflies = new Fireflies(); scene.add(fireflies.points); fireflies.points.layers.disable(PlanarReflection.LAYER);
  // ---- weather (V), garden water + koi, planar reflection, wildlife, audio ----
  const weather = new Weather();
  scene.add(weather.streaks.mesh, weather.flakes.points); weather.followEra = settings.state.eraWeather;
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
  // sparrows on the way, footprints in soft ground, breath in the cold, mist in the valley at dawn
  const spot = (k: number, lat: number): { x: number; y: number; z: number } => { const f = world.frame(world.path.total * k, lat); return { x: f.x, y: hy(f.x, f.z), z: f.z }; };
  const sparrows = new GroundBirds(([[0.035, 1.2], [0.1, -1.5], [0.17, 2], [0.3, -0.6], [0.45, 0.7], [0.58, -1.6], [0.7, 0.8], [0.86, -0.9]] as const).map(([k, l]) => spot(k, l)), hy), prints = new StepPrints(), breath = new Breath();
  const mist = new ValleyMist(Array.from({ length: 16 }, (_, i) => { const s = spot((i + 0.5) / 16, (i % 2 ? 1 : -1) * (95 + (i * 37) % 120)); return { ...s, y: s.y + 7, w: 150 + (i * 53) % 90, h: 24 + (i * 17) % 16 }; }));
  const lifeGroup = new THREE.Group(); lifeGroup.name = 'path-life'; const visitors = new Visitors(world); lifeGroup.add(visitors.mesh, sparrows.mesh, prints.mesh, breath.points, mist.mesh); scene.add(lifeGroup); const birdLight = new THREE.Color(); let mistAmt = 0, cold = 0;
  const refl = new PlanarReflection(innerWidth * pr, innerHeight * pr);
  water.u.uReflTex.value = refl.target.texture;
  const audio = new AudioEngine();
  audio.muted = settings.state.muted; audio.volume = settings.state.volume;
  sparrows.onScatter = () => audio.rite('birds');
  audio.onStep = (s) => { const w = weather.wet, soft = weather.lying > 0.3 ? 0.9 : s === 'earth' || s === 'grass' ? w * 0.9 : s === 'gravel' ? w * 0.4 : 0; if (soft > 0.15 && inside < 0.5 && houseIn < 0.5) prints.step(controller.pos.x, controller.pos.z, controller.yaw, soft, hy); };
  world.torii.fx.onKnock = (d, heavy) => audio.knock(d, heavy);
  const audioState: AudioState = { wind: 0, pondDist: 99, rain: 0, wet: 0, indoors: 0, altitude: 0, night: 0, eras: new Float32Array(4), shrine: 999, lantern: 99, house: 0, speaking: false, mood: 'calm' };   // reused every frame (no allocation)
  const kick = (): void => audio.start();                       // browsers only allow audio after a user gesture
  for (const ev of ['pointerdown', 'keydown', 'touchend', 'click']) addEventListener(ev, kick, { passive: true });          // phones unlock the sound only when the finger is lifted; `start` also wakes it again after a call
  audio.place('water', garden.pondCenter.x, garden.pondCenter.y, garden.pondCenter.z); const halls = ['honden', 'okusha', 'summit'].map((id) => lm(id)); let houseIn = 0, voiceLight = 0, nearHall: Landmark | null = null;
  const toastEl = document.createElement('div');
  toastEl.id = 'toast'; toastEl.setAttribute('role', 'status'); toastEl.setAttribute('aria-live', 'polite');
  toastEl.style.cssText = 'position:fixed;left:50%;bottom:64px;transform:translateX(-50%);font:13px ui-monospace,Menlo,monospace;padding:6px 14px;border-radius:14px;background:rgba(0,0,0,.55);color:#eee;opacity:0;transition:opacity .25s;pointer-events:none;z-index:40';
  document.body.appendChild(toastEl);
  let toastT = 0; const captions = new Captions();
  const toast = (msg: string, seconds = 2.2): void => { toastEl.textContent = msg; toastEl.style.opacity = '1'; toastT = seconds; };
  // 4 nearest light-source point lights (lanterns + era lamps), pooled and re-targeted at ~2 Hz
  const lights = Array.from({ length: 4 }, () => new THREE.PointLight(0xffa85c, 5, 14, 2));
  lights.forEach((l) => scene.add(l));
  let lightAcc = 1;
  const lightPhase = new Float32Array(4);
  const bestD = new Float32Array(4), bestI = new Int16Array(4);
  const lightSources = [...world.lanterns, ...world.lamps];
  const pools = new LightPools([...world.lanterns.map((at) => ({ at, r: 3.4, mask: 15 })), ...world.lamps.map((at) => ({ at, r: 5, mask: 5 }))], (x, z) => world.groundAt(x, z)); scene.add(pools.group);
  const lanternGlow = world.group.getObjectByName('lantern-glow') as THREE.InstancedMesh | undefined, glowMat = lanternGlow?.material as THREE.MeshStandardMaterial | undefined, glowBase = glowMat?.emissiveIntensity ?? 1;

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
  const hud = new HUD(); hud.bilingual = settings.state.language === 'both'; hud.onLanguage = (b) => settings.sync({ language: b ? 'both' : 'en' });
  const bilingual = () => hud.bilingual;
  const yearTicker = new YearTicker(bilingual);
  const interact = new Interactor(world, bilingual), seasonTint = new THREE.Color(1, 1, 1);
  // the journey: stages, clues and machines from the journey pack; without a usable pack the mountain can still be walked
  // ?world: the whole mountain with no story, in any era, and the bedroom of the ending standing on it for good
  const worldMode = new URLSearchParams(location.search).has('world'); document.body.classList.toggle('world', worldMode);
  journey = JOURNEY && !worldMode ? new Journey(JOURNEY, world, era, controller, audio, new StageHUD((title, sub, text) => interact.read(title, sub, text))) : null;
  let house: WorldHouse | null = null, life: HomeLife | null = null, houseTrees: HouseBlossoms | null = null;
  /** the playable house (and its kitchen and mother): built once; for the story's ending it stands near the valley of the ending's window view */
  function ensureHouse(): WorldHouse {
    if (!house) { house = new WorldHouse(world, { x: 20, z: 60 }, tierName); scene.add(house.group); house.group.traverse((o) => o.layers.disable(PlanarReflection.LAYER)); }
    if (!houseTrees && house.raised) { houseTrees = new HouseBlossoms(world, house.kitchenAt.x, house.kitchenAt.z, house.at.y + 1.7, house.outside, tierName); house.group.add(houseTrees.mesh); }
    if (JOURNEY) PlayerName.configure(JOURNEY.name);
    if (!life) { life = new HomeLife(house, (t, s, x) => interact.read(t, s, x), JOURNEY?.home.spots ?? [], (l) => PlayerName.fill(l), audio, (x, z, yaw) => controller.place(x, z, yaw), { audio, ctl: controller, tier: tierName, bi: bilingual, dawn: () => { weather.setHour(5.7, true); if (journey?.over && !worldMode) weather.flow = SLOW_DAY; rig.reapply(); return true; } }); interact.home = life; }
    return house;
  }
  if (worldMode) {
    house = new WorldHouse(world, { x: 20, z: 60 }, tierName); scene.add(house.group); ensureHouse();
    const bar = document.createElement('div'), eras: [string, number][] = [['Edo', 1], ['Meiji', 2], ['Modern', 0], ['2126', 3]];
    bar.id = 'worldbar'; bar.style.cssText = 'position:fixed;left:50%;bottom:18px;transform:translateX(-50%);display:flex;gap:8px;align-items:center;z-index:5;font:600 13px system-ui,sans-serif;color:#f4ead8;text-shadow:0 1px 3px #000;pointer-events:auto';
    const go = (e: number): void => { if (!era.active && e !== era.era) era.travelTo(e as 0 | 1 | 2 | 3, camera.position); };
    eras.forEach(([name, id], i) => { const b = document.createElement('button'); b.textContent = `${i + 1} ${name}`; b.style.cssText = 'background:rgba(20,16,12,.65);color:inherit;border:1px solid rgba(244,234,216,.35);border-radius:999px;padding:6px 14px;font:inherit;cursor:pointer'; b.onclick = (ev) => { ev.stopPropagation(); go(id); }; bar.append(b); });
    const home = document.createElement('span'); home.textContent = 'B  to the house'; home.style.opacity = '.75'; home.style.marginLeft = '10px'; bar.append(home);
    document.body.append(bar); new SkyClock(weather, bar, () => { rig.reapply(); settings.setWeather(weather.id); });
    // the controls panel talks about the story: here it tells about the world instead
    for (const d of document.querySelectorAll<HTMLElement>('#info .k')) { const row = d.parentElement!; if (d.textContent === 'H') row.remove(); else if (d.textContent === 'R') row.lastChild!.textContent = ' back to the start'; }
    let tt = document.querySelector<HTMLElement>('#info .tt'); if (!tt) { tt = document.createElement('div'); tt.className = 'tt'; document.getElementById('info')?.append(tt); } if (tt) tt.innerHTML = '<div class="tth">🗻 The whole world · 世界をめぐる</div>No story here: walk the whole mountain as you like. Press <b>1 2 3 4</b> (or the buttons below) to travel to Edo, Meiji, today or 2126 and watch the gates being built or taken down. <b>B</b> takes you to the little house, the room you woke up in, which stands on the mountain in every era.';
    addEventListener('keydown', (ev) => {
      if (ev.repeat || ev.metaKey || ev.ctrlKey || !house) return;
      const i = ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(ev.code); if (i >= 0) go(eras[i][1]);
      if (ev.code === 'KeyB') controller.place(house.outside.x, house.outside.z, Math.PI / 2);
    });
  }
  if (journey) { const j = journey; if (j.over || localStorage.getItem('fushimi.home') === '1') ensureHouse(); j.onWalk = () => { try { localStorage.setItem('fushimi.home', '1'); } catch { /* storage may be unavailable */ } const h = ensureHouse(); j.wake(); /* "Walk the mountain": wake up in the user's room on the top floor, facing the window */ void h.ready.then(() => controller.place(h.at.x - 0.2, h.at.z - 0.5, 0)); };  scene.add(j.group); interact.story = j; j.speech.onOpen = () => interact.hideNote(); interact.onNote = () => j.speech.stop(); }
  const viewDir = new THREE.Vector3(), lookout = lm('lookout'); let trailTold = false;                      // the side path is pointed out once
  const info = document.getElementById('info')!;
  menuOpen = () => info.style.display === 'block'; enterByKey = () => controller.enter(true);
  const menu = (open: boolean): void => { info.style.display = open ? 'block' : 'none'; if (!open && info.contains(document.activeElement)) (document.activeElement as HTMLElement).blur(); document.body.classList.toggle('menu', open); journey?.menu(open); };
  const ask = new AskBox(() => controller.enter());
  const picks = new ListBox(bilingual, () => controller.enter()), gallery = new Gallery(() => { if (!photo.on) menu(!controller.locked); });
  controller.onLockChange = (l) => menu(!l && !journey?.asking && !ask.open && !picks.open && !gallery.open && !photo.on);
  info.addEventListener('click', () => controller.enter());
  menu(true);
  const photo = new PhotoMode(renderer.domElement, controller, () => `${eraLabel(era.era, true)}  ·  ${new Date().toISOString().slice(0, 10)}`, () => ['Modern', 'Edo', 'Meiji', '2126'][era.era], (t) => toast(t), gallery, () => !controller.scene && !controller.hold && !era.active && !settings.isOpen && !ask.open && !picks.open);
  photo.onToggle = (on) => { if (on) { menu(false); controller.enter(); } else if (!controller.locked) menu(true); };
  addEventListener('keydown', (e) => {
    if (e.code === 'KeyV' && !e.repeat) { weather.next(); setWeather(weather.id); settings.setWeather(weather.id); }   // weather / light cycle
    if (e.code === 'KeyF' && !e.repeat) { const cur = settings.state.reflection, m = cur === 'planar' ? 'ssr' : cur === 'ssr' ? 'env' : 'planar'; settings.sync({ reflection: m }); reflAuto = true; toast(`Water reflections: ${m === 'planar' ? 'Planar (real-time mirror)' : m === 'ssr' ? (aoOn ? 'Screen-space (SSR)' : 'Screen-space (SSR) — needs AO (Q), using the environment map for now') : 'Environment map'}`); }
    if (e.code === 'KeyM' && !e.repeat) { audio.start(); const m = audio.toggleMute(); settings.sync({ muted: m }); toast(m ? 'Audio muted' : 'Audio on'); }
    if (e.code === 'KeyO' && !e.repeat) settings.toggle();
    if (e.code === 'KeyE' && !e.repeat) interact.activate();
    if (e.code === 'KeyH' && !e.repeat && !e.metaKey && !e.ctrlKey) journey?.ask();
  });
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
  const depthBlur = makeDepthBlur(); composer.addPass(depthBlur.pass);      // photo mode only
  const finish = new FinishPass();             // god rays + bloom + tone mapping + grade + SMAA
  composer.addPass(finish);
  if (journey) { journey.ending.house = ensureHouse; journey.opening.onBlur = (v) => { finish.soft = v; }; journey.ending.onClear = (k) => { rig.clear = k; rig.reapply(); };
    let back: { era: EraId; weather: WeatherId } | null = null;      // a memory is played in the modern day at night, then everything goes back
    journey.flash.onStage = (on) => {
      if (on) { back = { era: era.era, weather: weather.id }; era.setImmediate(0); weather.set('night', true); }
      else if (back) { era.setImmediate(back.era); weather.set(back.weather, true); back = null; }
      rig.reapply();
    };
  }
  let aoOn = true;
  const setAO = (on: boolean) => { aoOn = on; ao.enabled = on; plain.enabled = !on; setMsaa(); };

  // ---- quality tiers + dynamic resolution ----
  const coverMeshes: { m: THREE.InstancedMesh; c: THREE.Vector3; r: number; end: number }[] = [];
  const CULL_LAYER = 29;                       // meshes beyond their fade-out distance move here (the camera only draws layer 0)
  const applyRes = (): void => {
    const eff = pr * adaptive.scale * settings.state.renderScale;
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
  // reduced motion (settings panel / prefers-reduced-motion): far fewer falling leaves and specks in the air
  const applyMotion = (): void => { sharedUniforms.uGust.value = settings.state.reducedMotion ? 0 : 1; ambience.setScale(tier.particles, settings.state.reducedMotion); };
  /** cherry blossom week or red leaves, by the date or as chosen */
  const applySeason = (): void => { const s = seasonOf(settings.state.season); seasonTint.set(s === 'autumn' ? 0xff7a3a : 0xffffff); ambience.leaves.setSeason(s === 'sakura' ? [0xf6c8d6, 0xf3b4c6, 0xfbe2ea, 0xf0a8bc] : s === 'autumn' ? [0xc9301f, 0xe0702a, 0xd9a02e, 0x9e2a22] : null, s === 'none' ? 1 : 1.6); };
  let detail: StaticDetail | null = null;      // built once the world is complete
  let warmed = false;                          // nothing is skipped until everything has been drawn once
  let reflAuto = true;      // false after the auto-fallback to the environment map (frame time over 20 ms near the pond)
  const applyTier = (name: TierName, why: string): void => {
    tierName = name; tier = TIERS[name]; tierWhy = why;
    pr = pixelRatio(tier);
    adaptive.reset();
    applyRes();
    applyShadowPreset(tier.shadow);
    setAO(tier.ao); finish.setRays(tier.rays, tier.raysDiv); finish.bloom = tier.bloom; sharedUniforms.uCover.value = tier.cover;
    setLodScale(tier.lod); world.forest.markDirty(); world.countryReach = 260 * tier.lod;
    applyMotion();
    wildlife.setCounts(Math.round(MAX_BIRDS * tier.particles), Math.round(MAX_BUTTERFLIES * tier.particles));
    weather.streaks.setScale(tier.particles); weather.flakes.setScale(tier.particles); sparrows.setScale(tier.particles); visitors.setScale(tier.particles);
    sharedUniforms.uPuddle.value = tierName === 'high' ? 1 : 0;
    sharedUniforms.uCarpet.value = tierName === 'high' ? 1 : 0;
    world.blossoms.setScale(tier.particles); houseTrees?.setTier(name);
  };
  /** what a tier leaves out of the shaders. They have to be built again, so this runs while loading and when the player picks a tier, not when the game steps down by itself. */
  const applyShading = (): void => { lights.forEach((l, i) => { l.visible = i < tier.lamps; }); setCoats(scene, tier.coats); };
  addEventListener('keydown', (e) => { if (e.code === 'KeyQ' && !e.repeat) setAO(!aoOn); });

  let saved: { quality: SettingsState['quality']; fpsCap: SettingsState['fpsCap']; renderScale: number } | null = null;
  try { saved = JSON.parse(localStorage.getItem('fushimi.beforeSaver') ?? 'null') as typeof saved; } catch { /* storage may be unavailable */ }
  let markMap = (): void => undefined;
  const applyComfort = (): void => { const st = settings.state; applyMotion(); controller.sway = st.cameraSway && !st.reducedMotion ? 1 : 0; controller.bob = st.headBob && !st.reducedMotion ? 1 : 0; setFlickerLimit(st.flashLimit); markStyle.value.set(st.safeMarks ? 1 : 0, st.highContrast ? 1 : 0); markMap(); if (journey) journey.guardian.voiceGlow = st.flashLimit ? 0.06 : 0.3; };
  let onCalm: ((on: boolean) => void) | null = null, calmWait = 0;
  function onSetting(st: SettingsState, k: keyof SettingsState): void {
    if (k === 'quality') { rememberTier(null); if (st.quality === 'auto') { const d = detectTier(renderer.getContext()); applyTier(d.tier, d.why); } else applyTier(st.quality, 'chosen by you'); applyShading(); }
    else if (k === 'dynRes') adaptive.enabled = dynAllowed && st.dynRes;
    else if (k === 'reflection') reflAuto = true;
    else if (k === 'volume') audio.setVolume(st.volume);
    else if (k === 'music') audio.setMusic(st.music);
    else if (k === 'captions') { if (!st.captions) captions.clear(); }
    else if (k === 'muted') audio.setMuted(st.muted);
    else if (k === 'ambience') audio.setAmbience(st.ambience);
    else if (k === 'effects') audio.setEffects(st.effects);
    else if (k === 'calm') onCalm?.(st.calm);
    else if (k === 'tips') { if (st.tips) tour.again(); else tour.over = true; }
    else if (k === 'haptics') haptics.on = st.haptics;
    else if (k === 'reducedMotion' || k === 'headBob' || k === 'cameraSway' || k === 'flashLimit' || k === 'safeMarks' || k === 'highContrast') applyComfort();
    else if (k === 'language') hud.bilingual = st.language === 'both';
    else if (k === 'batterySaver') {                       // one switch: low graphics, 60 or 30 fps, a smaller picture; the choices made before are put back when it is turned off
      const on = st.batterySaver;
      if (on !== 'off') { saved ??= { quality: st.quality, fpsCap: st.fpsCap, renderScale: st.renderScale }; settings.sync({ quality: 'low', fpsCap: on, renderScale: Math.min(saved.renderScale, on === '30' ? 0.7 : 0.8) }); }
      else if (saved) { settings.sync(saved); saved = null; }
      try { if (saved) localStorage.setItem('fushimi.beforeSaver', JSON.stringify(saved)); else localStorage.removeItem('fushimi.beforeSaver'); } catch { /* storage may be unavailable */ }
      onSetting(settings.state, 'quality'); onSetting(settings.state, 'fpsCap'); onSetting(settings.state, 'renderScale'); toast(on !== 'off' ? `Battery saver on (${on} fps) · 省電力オン` : 'Battery saver off · 省電力オフ');
    }
    else if (k === 'season') applySeason();
    else if (k === 'eraWeather') { weather.followEra = st.eraWeather; weather.settling = true; }
    else if (k === 'renderScale') applyRes();
    else if (k === 'fpsCap') { adaptive.refreshMs = st.fpsCap === 'off' ? displayMs : 1000 / Number(st.fpsCap); adaptive.reset(); }
    else if (k === 'mouseSens' || k === 'invertY') { controller.sens = st.mouseSens; controller.invertY = st.invertY; }
  }
  function setWeather(id: WeatherId): void { weather.set(id); rig.reapply(); toast(`${weather.label.en} · ${weather.label.ja}  (${weather.label.kelvin})`); }
  // automated checks only: never part of a production build, and absent from normal play (see src/dev/testHook.ts)
  const DEVTOOLS = import.meta.env.DEV || __DEV_EDITION__;       // the dev server, or the hidden /dev/ edition of the launch site; false in the normal build, which then drops this code
  if (DEVTOOLS && new URLSearchParams(location.search).has('test')) {
    (await import('./dev/testHook')).installTestHook({
      world, scene, camera, controller, era, wildlife, koi, garden, audio, weather, rig, settings, sun, finish, renderer, hud, water, ssr, adaptive,
      journey, house, get charm() { return charm; }, get things() { return things; }, get rites() { return rites; }, visitors, onSetting, applyShadowPreset, setAO, frame: () => composer.render(), live: () => ({ tierName, tierWhy, shadowRenders, shadowFrames }), resetReflection: () => { reflAuto = true; },
    });
  }

  // the owner's panel (src/dev/DevPanel.ts): the dev server where .env.local holds the passcode, or the /dev/ edition, which holds only a hash of it
  const devSecret = import.meta.env.DEV ? String(import.meta.env.VITE_DEV_PASSCODE ?? '') : __DEV_PASSHASH__;
  if (DEVTOOLS && devSecret) {
    (await import('./dev/DevPanel')).installDevPanel(devSecret, {
      world, era, controller, camera, scene, journey, rig, hud, weather: () => weather.id, setWeather: (id) => { setWeather(id); settings.setWeather(id); },
      toHouse: () => { const h = ensureHouse(); controller.place(h.outside.x, h.outside.z, Math.PI / 2); },
      squash: (kind) => audio.home(kind),
      tier: () => tierName, setQuality: (q) => { settings.sync({ quality: q }); onSetting(settings.state, 'quality'); },
    });
  }

  addEventListener('resize', () => {
    applyRes();
    camera.aspect = innerWidth / innerHeight;
    camera.updateProjectionMatrix();
  });

  const clock = new THREE.Timer();
  const UPV = new THREE.Vector3(0, 1, 0), lr = new THREE.Vector3(), lu = new THREE.Vector3(), snapT = new THREE.Vector3();
  const sunNdc = new THREE.Vector3(), sunFwd = new THREE.Vector3(), goldTint = new THREE.Color(1, 0.78, 0.5);
  let curElev = 17, curSky = 17, curAzim = 158, inside = 0, coverAcc = 0, coverBuilt = false, wasActive = false, reflSlow = 0, lastX = controller.pos.x, lastZ = controller.pos.z;
  const skyDir = new THREE.Vector3(), frustum = new THREE.Frustum(), frustumM = new THREE.Matrix4(), pondSphere = new THREE.Sphere(garden.pondCenter, 9);
  const lampCol = new THREE.Color();
  const fadeS = Math.max(0.1, buildingsData.defaults.transition.fadeSeconds);
  const offset = sunDir.clone().multiplyScalar(120);
  const near: Nearest = { d: 0, s: 0, hw: 0, py: 0, px: 0, pz: 0 };                 // where along the path the player is (reused)
  const tierText = (): string => `${tierName}${adaptive.scale < 1 ? ' · scale ' + adaptive.scale.toFixed(2) : ''}  (shadow renders ${shadowRenders}/${shadowFrames})  water: ${water.u.uPlanar.value > 0.5 ? 'planar' : ssr.pass.enabled ? 'SSR' : 'env'}`;
  audio.setAmbience(settings.state.ambience); audio.setEffects(settings.state.effects); audio.setMusic(settings.state.music);
  controller.sens = settings.state.mouseSens; controller.invertY = settings.state.invertY; applyComfort(); showKeys();
  const foxes = new Foxes(world, (m) => { toast(m, 3); if (foxes.tally[0] >= foxes.tally[1]) charm.mark('foxes'); }, () => audio.cue('solved')); scene.add(foxes.group); foxes.group.traverse((o) => o.layers.disable(PlanarReflection.LAYER));
  // ---- small things to do on the mountain: E (or a click) at something under the crosshair ----
  const things = new Things([foxes]); interact.charm = things;
  const haptics = new Haptics(); haptics.on = settings.state.haptics;
  const rites = new Rites(things, { basin: world.shrine.basin!, halls: world.shrine.halls, gate: world.shrine.gate }, audio, () => { if (!settings.state.reducedMotion) controller.bow(); if (journey && !journey.calm) journey.guardian.feel('happy', 3); }, camera.position);
  scene.add(rites.group); interact.onLantern = (lit) => { if (lit) { audio.rite('light'); rites.onDone?.('lantern'); } };
  const charm = new Charm(world, things, ask, { read: (t, s, x) => interact.read(t, s, x), toast, sound: (k) => audio.rite(k), chime: () => audio.cue('solved'), bilingual, figures: visitors.u.uMap.value!, foxes: () => foxes.tally });
  scene.add(charm.group); rites.onDone = (r) => charm.mark(r); applySeason();
  addEventListener('keydown', (e) => { if (e.code === 'KeyU' && !e.repeat && !e.metaKey && !e.ctrlKey && controller.locked && !controller.scene) rites.bowNow(); });
  { const stepSound = audio.onStep; audio.onStep = (s) => { stepSound?.(s); haptics.pulse(s === 'stone' || s === 'wood' ? 0.16 : 0.09, 28); }; audio.onBell = (k) => haptics.pulse(Math.min(1, 0.4 + 0.6 * k), 260); }
  let calmOn = false;
  const lowGates = (() => {                       // seven knee-high gates beside the path, where the ground is even and nothing stands
    const s0 = lm('okusha').s; let best = { c: 1e9, x: 0, z: 0, dx: 1, dz: 0 };
    for (let ds = -60; ds <= 60; ds += 3) for (const side of [-1, 1]) for (let l = 5; l <= 13; l += 2) {
      const f = world.frame(s0 + ds, side * l), dx = f.rx * side, dz = f.rz * side; let lo = 1e9, hi = -1e9, free = true;
      for (let i = -1; i <= 9 && free; i++) { const x = f.x + dx * i * 0.85, z = f.z + dz * i * 0.85, y = world.terrainAt(x, z); lo = Math.min(lo, y); hi = Math.max(hi, y); free = [1, 2, 4, 8].every((b) => { world.colliders.setEra(Math.log2(b)); return !world.colliders.hit(x, z, 0.85, y); }); }
      world.colliders.setEra(era.era); const c = hi - lo + Math.abs(ds) * 0.004; if (free && c < best.c) best = { c, x: f.x, z: f.z, dx, dz };
    }
    return new LowGates(world, best);
  })(); scene.add(lowGates.group); things.add({ at: lowGates.end, reach: 2.6, text: { en: 'Read the stone', ja: '石の言葉を読む' }, use: () => charm.lowGates() });
  // ---- the yard of the little house and the way stones: both only where the mountain is walked freely ----
  let yard: HouseYard | null = null, stones: WayStones | null = null; const wildOff: { x: number; z: number; r: number }[] = [...charm.clear];
  const roam = (): boolean => worldMode || !!journey?.over || calmOn;
  const buildYard = (h: WorldHouse): void => {
    if (yard) return; yard = new HouseYard(world, h, things, ask, { read: (t, s, x) => interact.read(t, s, x), sound: (k) => audio.rite(k), paper: () => audio.cue('read'), bilingual, name: () => PlayerName.get(), found: () => { const p = charm.probe(); return { foxes: foxes.tally, slip: p.slips > 0, wish: !!p.wish }; } });
    h.group.add(yard.group); clearCover(scene, yard.clear); void yard.koi?.loadModel(import.meta.env.BASE_URL + 'models/koi/').then(() => yard!.group.traverse((o) => o.layers.disable(PlanarReflection.LAYER))).catch(() => undefined);
  };
  const buildStones = (): void => { if (stones) return; stones = new WayStones(world, things, picks, (x, z, yaw) => controller.place(x, z, yaw), () => (house ? { x: house.outside.x, z: house.outside.z } : null), () => audio.rite('light')); scene.add(stones.group); stones.group.traverse((o) => o.layers.disable(PlanarReflection.LAYER)); clearCover(scene, stones.spots.map((s) => ({ x: s.x, z: s.z, r: 1.35 }))); minimap.stones = stones.spots; };
  const echoes = new Echoes(world, things, (t, s, x) => interact.read(t, s, x), () => audio.cue('solved')); if (journey) scene.add(echoes.points); let plusTold = '';
  const credits = new Credits(bilingual), roll = (): void => { if (!JOURNEY || credits.on) return; if (document.pointerLockElement) document.exitPointerLock(); credits.show(JOURNEY.ending.credits, JOURNEY.stages.map((s) => s.title), charm.list().filter((v) => v.done).map((v) => v.text), settings.state.reducedMotion, () => document.querySelector<HTMLElement>('#endscr.on button')?.focus({ preventScroll: true })); };
  if (journey) journey.ending.onCredits = roll;
  const chooseChapter = (): void => {
    const j = journey; if (!j) return; const busy = !j.still_, C = j.chapters(), lock = bilingual() ? `${MENU.locked.en} · ${MENU.locked.ja}` : MENU.locked.en;
    picks.show(MENU.chapters, MENU.chaptersHint, [...C.map((c, i) => ({ text: c.title, note: c.open ? '' : lock, off: busy || !c.open, run: () => { settings.sync({ calm: false }); calmOn = false; j.chapter(i); } })),
      { text: MENU.memories, off: busy || !C.some((c) => c.memory), sub: true as const, run: () => picks.show(MENU.memories, MENU.memoriesHint, C.map((c, i) => ({ text: c.title, note: c.memory ? '' : lock, off: !c.memory, run: () => { j.recall(i); } }))) },
      { text: ROLL.open, off: !j.over, run: roll }]);
  };
  const touch = new TouchControls(() => { controller.touch = haptics.touch = true; controller.enter(); }, () => controller.leave());
  controller.guide = () => {                      // walking by itself: towards a point of the path a few metres ahead, in the direction the player faces
    if (near.d > near.hw + 6) return null; const f = world.frame(near.s), fwd = -Math.sin(controller.yaw) * f.tx - Math.cos(controller.yaw) * f.tz, t = world.frame(near.s + (fwd >= 0 ? 5 : -5)); return Math.atan2(controller.pos.x - t.x, controller.pos.z - t.z);
  };
  controller.onAuto = (on) => { if (on) toast(bilingual() ? 'Walking by itself. Any step or Y stops it.  ·  自動歩行中：動かすか Y で止まります' : 'Walking by itself. Any step or Y stops it.', 3); };
  const tour = new Tour(settings.state.tips && !/[?&]test\b/.test(location.search)), tourNow: TourNow = { x: 0, z: 0, yaw: 0, ready: false, bilingual: true, touch: false, story: !!journey }, nowForTour = (): TourNow => { const t = tourNow; t.x = controller.pos.x; t.z = controller.pos.z; t.yaw = controller.yaw; t.ready = controller.locked && !controller.scene && !controller.hold && !journey?.busy && !era.active && !settings.isOpen; t.bilingual = bilingual(); t.touch = controller.touch; return t; };
  /** calm mode: the story rests, the sky moves, and 1 to 4 travel through time */
  function setCalm(on: boolean): void {
    if (on === calmOn) return; if (journey && !journey.rest(on)) { if (on) toast('Calm mode begins when this scene is over  ·  この場面のあとで始まります', 4); return; }
    calmOn = on; if (on) { if (weather.hour === null) weather.setHour(HOUR_OF[weather.id] ?? 16.6); weather.flow = SLOW_DAY; toast('Calm mode: no puzzles, a slow sky. 1 to 4 travel through time  ·  おだやかモード：1〜4で時代を旅します', 6); }
    else if (!worldMode) { weather.flow = 0; setWeather('golden'); settings.setWeather('golden'); }
  }
  onCalm = setCalm; if (!worldMode) addEventListener('keydown', (e) => { const i = calmOn && !e.repeat ? ['Digit1', 'Digit2', 'Digit3', 'Digit4'].indexOf(e.code) : -1; if (i >= 0 && !era.active) era.travelTo(([1, 2, 0, 3] as const)[i], camera.position); });
  const minimap = new Minimap(world, worldMode); markMap = () => minimap.style(settings.state.safeMarks, settings.state.highContrast); markMap();
  const journal = new Journal(() => bilingual());
  menuBar(info, [...(journey ? [['chapters', 'Chapters · 章', chooseChapter] as [string, string, () => void]] : []), ['settings', 'Settings · 設定', () => settings.toggle()], ['journal', 'Journal · 日記', () => journal.toggle()], ['gallery', 'Gallery · アルバム', () => gallery.show()], ['photo', 'Photo mode · 写真', () => photo.set(true)], ['full', 'Full screen · 全画面', () => fullscreen()], ['share', 'Share · 共有', () => shareGame((s) => toast(s, 4))]]);
  journal.visit = () => charm.list();
  if (journey) journey.speech.onHeard = (l) => journal.add(l);
  audio.onCaption = (en, ja) => { if (settings.state.captions) captions.show(bilingual() ? `${en}  ${ja}` : en); };
  const gamepad = new GamepadInput(); controller.pad = gamepad; let zoom = 0, zoomKey = false, lastZoomT = 0;
  addEventListener('keydown', (e) => { if (e.code === 'KeyZ' && !e.metaKey && !e.ctrlKey) zoomKey = true; }); addEventListener('keyup', (e) => { if (e.code === 'KeyZ') zoomKey = false; }); addEventListener('blur', () => { zoomKey = false; });
  // PART 14.7: a hint, never an automatic switch. Where the browser reports a battery (Chromium only), ask once per visit when it is low and not charging.
  { type Bat = { level: number; charging: boolean; addEventListener(t: string, f: () => void): void };
    const gb = (navigator as unknown as { getBattery?: () => Promise<Bat> }).getBattery; let told = false;
    gb?.call(navigator).then((b) => { const check = (): void => { if (!told && b.level <= 0.2 && !b.charging && settings.state.batterySaver === 'off') { told = true; toast('Battery low: Battery Saver is in Settings (O)  ·  電池残量が少ないです。設定(O)で省電力にできます', 9); } }; check(); b.addEventListener('levelchange', check); b.addEventListener('chargingchange', check); }).catch(() => { /* no battery information: nothing to suggest */ }); }
  // PART 14.5: an idle screen costs little. With the pointer free (panel open), nothing pressed for 4 s and no time travel, draw 15 times a second, and full speed again at the first input.
  let lastInput = performance.now(), idleDraw = 0; const idleOn = !/[?&](test|dyn=0)\b/.test(location.search);
  for (const ev of ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart']) window.addEventListener(ev, () => { lastInput = performance.now(); }, { passive: true });
  let lastDraw = 0; if (settings.state.fpsCap !== 'off') adaptive.refreshMs = 1000 / Number(settings.state.fpsCap);
  renderer.setAnimationLoop(() => {
    if (document.hidden) return;                  // browsers stop the loop in a hidden tab; those that only slow it down draw nothing here
    const tFrame0 = performance.now();
    const cap = settings.state.fpsCap; if (cap !== 'off') { const iv = 1000 / Number(cap) - 2; if (tFrame0 - lastDraw < iv) return; lastDraw = tFrame0; }          // the frame limit (battery saver): skip the frame, draw nothing
    if (idleOn && !controller.locked && !era.active && !document.hidden && tFrame0 - lastInput > 4000) { if (tFrame0 - idleDraw < 1000 / 15 - 2) return; idleDraw = tFrame0; }
    // nobody has touched anything for a minute and nothing is happening: half the frames are enough for leaves and clouds
    if (idleOn && controller.locked && !controller.scene && !era.active && !journey?.speech.busy && tFrame0 - lastInput > 60000) { if (tFrame0 - idleDraw < 1000 / 30 - 2) return; idleDraw = tFrame0; }
    gamepad.poll(); if (gamepad.busy) lastInput = tFrame0; if (touch.active && (touch.mx || touch.my || touch.lx || touch.ly)) lastInput = tFrame0; controller.pad = touch.active && !gamepad.busy ? touch : gamepad; things.setEra(era.era);
    if (settings.state.calm !== calmOn && (calmWait += 1) > 60) { calmWait = 0; if (window.__READY__) setCalm(settings.state.calm); } if (house && !minimap.house) minimap.house = { x: house.at.x, z: house.at.z }; foxes.update(era.era, era.active); photo.update(1 / 60); minimap.era = era.active && era.progress > 0.5 ? era.target : era.era;
    if (roam() && !stones && window.__READY__) buildStones(); if (house && !yard && window.__READY__ && !controller.scene) void house.ready.then(() => { if (house) buildYard(house); });
    { const want = zoomKey && controller.locked ? 1 : 0; if (zoom !== want) { zoom += Math.sign(want - zoom) * Math.min(Math.abs(want - zoom), Math.min(0.05, (tFrame0 - lastZoomT) / 1000) * 5); camera.fov = 70 - 40 * zoom * zoom * (3 - 2 * zoom); camera.updateProjectionMatrix(); } lastZoomT = tFrame0; }          // hold Z to look closely at a detail
    clock.update();
    const rawDt = clock.getDelta();
    const dt = Math.min(rawDt, 0.05); // simulation step is clamped; the stats HUD gets the real frame time
    minimap.update(dt, controller.pos.x, controller.pos.z, controller.yaw);
    controller.step = audio.phase; controller.update(dt); tour.update(dt, nowForTour); rites.update(dt, era.era, era.active);
    era.update(dt);
    weather.setEra(era.era, era.active ? era.target : era.era, era.active ? era.progress : 0);
    if (weather.update(dt)) rig.reapply();                       // weather modifiers are still easing: re-blend lights, fog and sky
    if (toastT > 0) { toastT -= dt; if (toastT <= 0) toastEl.style.opacity = '0'; }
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
    const speaker = journey?.guardian ?? null, bySpeaker = !!speaker?.visible && speaker.place.distanceToSquared(controller.pos) < 196, slot = tier.lamps - 1;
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
        if (i === slot && bySpeaker && (bestI[i] < 0 || bestD[i] > 16)) continue;                       // the farthest lamp light is lent to the guardian, so its glow falls on the ground and the gates
        if (i === 0 && bestI[0] >= 0) { const at = lightSources[bestI[0]]; audio.place('lantern', at.x, at.y, at.z); audioState.lantern = Math.sqrt(bestD[0]); }
        if (bestI[i] >= 0 && bestD[i] < 45 * 45) { const at = lightSources[bestI[i]]; l.position.copy(at); lightPhase[i] = flamePhase(at.x, at.z); } else l.position.set(0, -1e4, 0);   // parked out of range: hiding it would change the light count and recompile every material mid-walk
      }
    }
    for (let i = 0; i < 4; i++) lights[i].intensity = rig.lampLevel * flicker(lightPhase[i]);
    if (speaker && bySpeaker && (bestI[slot] < 0 || bestD[slot] > 16)) {       // the guardian's own light swells with its voice
      voiceLight += (1 - voiceLight) * Math.min(1, dt * 3); const l = lights[slot]; l.position.copy(speaker.place); l.color.copy(speaker.light); l.intensity = rig.lampLevel * 0.7 * voiceLight * (0.7 + (settings.state.flashLimit ? 0.1 : 0.6) * speaker.speaking);
    } else if (voiceLight > 0) { voiceLight = 0; lights[slot].color.copy(lights[0].color); lightAcc = 1; }
    const stepA = weather.hour !== null && weather.flow > 0 ? 0.14 : 0.01, azim = weather.mod.azim;          // while the clock runs the sun moves in small steps, so the shadow map is not redrawn every frame
    if (Math.abs(rig.sunElev - curElev) > stepA || Math.abs(rig.skyElev - curSky) > stepA || Math.abs(azim - curAzim) > stepA) { // era pack + weather set the sun / sky elevation
      curElev = rig.sunElev; curSky = rig.skyElev; curAzim = azim;
      sunDir.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - curElev), THREE.MathUtils.degToRad(curAzim));
      skyDir.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - curSky), THREE.MathUtils.degToRad(curAzim));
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
      const fair = tierName === 'low' ? 0 : 0.36 * (1 - weather.mod.cloud) * (1 - weather.mod.dark) * THREE.MathUtils.smoothstep(weather.mod.sunMul, 0.3, 0.9);      // by day clouds also cross the mountain in the other eras, more faintly
      sharedUniforms.uCloud.value = Math.max(pe.future.cloudShadows ? f : 0, fair);
      sharedUniforms.uDapple.value = preset.canopyShadows ? f * pe.future.canopyStrength : 0;
    }
    sky.position.copy(camera.position);
    backdrop.update(camera.position, era.era, era.target, era.progress, (scene.fog as THREE.FogExp2).color);
    weather.streaks.follow(camera.position); weather.flakes.follow(camera.position, renderer.domElement.height);
    const pondD = camera.position.distanceTo(garden.pondCenter), night = 1 - THREE.MathUtils.smoothstep(weather.mod.sunMul, 0.05, 0.3);
    hutNight.value = weather.id === 'rain' ? 0 : night;
    fireflies.update(dt, weather.id === 'rain' ? 0 : night * Math.max(0, 1 - 3 * (weather.rain + weather.snow)), controller.pos, world.groundAt(controller.pos.x, controller.pos.z), tier.particles, settings.state.reducedMotion || settings.state.flashLimit);
    ambience.update(dt, era, camera.position, weather.id === 'rain' ? 0 : night, renderer.domElement.height, weather.drift);
    {                                             // after dusk the lanterns are the light: pools and halos, brighter flames, and streaks in the puddles
      const amt = THREE.MathUtils.clamp((weather.mod.lampMul - 1.3) / 2.1, 0, 1) * (1 - 0.6 * inside);
      pools.update(amt, lights[0].color, (scene.fog as THREE.FogExp2).density % 1, renderer.domElement.height, world.lanternOff, settings.state.flashLimit || settings.state.reducedMotion);
      if (glowMat) glowMat.emissiveIntensity = glowBase * (1 + 0.9 * amt);
      const U = sharedUniforms.uLamp.value; for (let i = 0; i < 4; i++) U[i].set(lights[i].position.x, lights[i].position.y, lights[i].position.z, amt * 1.6); sharedUniforms.uLampCol.value.copy(lights[0].color);
    }
    {
      wildlife.setAmounts(weather.birds, weather.flies * (1 - night));
      koi.update(dt, pondD);
      const cp = controller.pos, mv = Math.sqrt((cp.x - lastX) ** 2 + (cp.z - lastZ) ** 2); lastX = cp.x; lastZ = cp.z;
      world.path.nearest(cp.x, cp.z, near);
      const surf: Surface = pondD < 15 ? 'gravel' : near.d < near.hw || world.trail.top(cp.x, cp.z) > -Infinity ? 'stone' : near.d < near.hw + 1.4 ? 'earth' : 'grass';
      const inHouse = !!house && Math.abs(cp.x - house.kitchenAt.x) < 5.2 && Math.abs(cp.z - house.kitchenAt.z) < 5.5 && cp.y > house.kitchenAt.y - 0.6 ? 1 : 0; houseIn += (inHouse - houseIn) * Math.min(1, dt * 2.5);
      audio.walk(mv, controller.grounded, mv / Math.max(dt, 1e-3), inHouse || inNow ? 'wood' : surf, inHouse || inNow ? 0 : weather.wet);
      charm.update(dt, era.era, era.active, cp, near.s, near.d, settings.state.reducedMotion); visitors.update(dt, era.active && era.progress > 0.5 ? era.target : era.era, (1 - night) * (1 - weather.mod.dark) * (era.active ? Math.abs(1 - 2 * era.progress) : 1) * (controller.scene ? 0 : 1), birdLight.copy(sun.color).lerp(hemi.color, 0.5).multiplyScalar(0.3 + 0.6 * Math.min(1, weather.mod.sunMul)), scene.fog as THREE.FogExp2);
      sparrows.update(dt, cp, mv / Math.max(dt, 1e-3), (1 - night) * (1 - Math.max(weather.rain, weather.snow)), birdLight.copy(sun.color).lerp(hemi.color, 0.5).multiplyScalar(0.35 + 0.65 * Math.min(1, weather.mod.sunMul)));
      const coldNow = Math.max(weather.lying, weather.snow, weather.mod.dark * 0.75, weather.id === 'dawn' ? 0.85 : weather.id === 'morning' ? 0.5 : 0) * (1 - Math.max(inside, houseIn)); cold += (coldNow - cold) * Math.min(1, dt); breath.update(dt, cold, camera.position, camera.getWorldDirection(viewDir), mv / Math.max(dt, 1e-3), renderer.domElement.height);
      const mistNow = tierName === 'low' ? 0 : weather.id === 'dawn' ? 1 : weather.id === 'morning' ? 0.7 : weather.sky === 'mist' ? 0.6 : 0; mistAmt += (mistNow - mistAmt) * Math.min(1, dt * 0.5); mist.update(mistAmt * (rig.noFog ? 0 : 1), (scene.fog as THREE.FogExp2).color);
      audioState.wind = rig.wind; audioState.pondDist = pondD; audioState.rain = weather.rain; audioState.wet = weather.wet; audioState.indoors = inside; audioState.altitude = Math.min(1, Math.max(0, cp.y / 240)); audioState.night = night;
      const E = audioState.eras; E.fill(0); E[era.era] = 1; if (era.active) { E[era.era] = 1 - era.progress; E[era.target] += era.progress; }
      let sd = 1e9, hall = halls[0]; for (const h of halls) { const d = Math.hypot(h.x - cp.x, h.z - cp.z); if (d < sd) { sd = d; hall = h; } } audioState.shrine = sd; if (hall !== nearHall) { nearHall = hall; audio.place('shrine', hall.x, hy(hall.x, hall.z) + 3, hall.z); }
      if (house && inHouse) { audio.place('kettle', house.kitchenAt.x - 3.3, house.kitchenAt.y + 1, house.kitchenAt.z - 1.3); audio.place('clock', house.kitchenAt.x + 1.5, house.kitchenAt.y + 1.8, house.kitchenAt.z - 3); }
      if (speaker?.visible) audio.place('guardian', speaker.place.x, speaker.place.y, speaker.place.z);
      audioState.house = houseIn; audioState.speaking = !!journey?.speech.busy; audioState.mood = speaker?.visible ? speaker.mood : 'calm'; audio.listen(camera.position.x, camera.position.y, camera.position.z, -Math.sin(controller.yaw), -Math.cos(controller.yaw)); audio.update(dt, audioState);
    }
    fx.update(dt, innerHeight);
    // sun -> view space (leaf translucency) and screen space (god rays)
    camera.updateMatrixWorld();
    sharedUniforms.uSunView.value.copy(sunDir).transformDirection(camera.matrixWorldInverse);
    sharedUniforms.uSunColor.value.copy(sun.color).multiplyScalar(sun.intensity * 0.55);
    { const k = Math.min(1, Math.max(0, (sunDir.y - 0.04) / 0.36)); sharedUniforms.uFarDim.value = 0.32 + 0.68 * k * k * (3 - 2 * k); }
    sunNdc.copy(camera.position).addScaledVector(sunDir, 1000).project(camera);
    const fwd = camera.getWorldDirection(sunFwd).dot(sunDir);
    finish.sun.uv.set(sunNdc.x * 0.5 + 0.5, sunNdc.y * 0.5 + 0.5);
    finish.sun.visible = rig.noSun ? 0 : THREE.MathUtils.smoothstep(fwd, -0.15, 0.45); su.showSunDisc.value = rig.noSun ? 0 : 1;
    finish.veil = finish.sun.visible * Math.min(1, weather.mod.sunMul * 1.2);
    finish.sun.strength = (0.06 + 0.2 * weather.mod.rayAdd) * (1 - 0.8 * weather.mod.dark);      // more than this lays a milky veil over everything as soon as one looks towards the sun
    skyUniforms.uDusk.value = (1 - THREE.MathUtils.smoothstep(weather.mod.sunMul, 0.12, 0.35)) * (1 - 0.72 * weather.mod.dark);
    skyUniforms.uNight.value = weather.mod.dark; if (weather.mod.dark > 0) { skyUniforms.uMoon.value.copy(sunDir); skyUniforms.uBand.value = 0.3 + 0.7 * fut; skyUniforms.uSkyTime.value = settings.state.reducedMotion ? 0 : clock.getElapsed(); }   // indigo dusk floor so the dome never goes black
    skyUniforms.uOvercast.value = weather.mod.cloud * (1 - 0.6 * weather.mod.dark); su.cloudCoverage.value = 0.4 + 0.6 * weather.mod.cloud; su.cloudDensity.value = 0.4 + 0.45 * weather.mod.cloud; su.mieDirectionalG.value = 0.8 - 0.45 * weather.mod.cloud;
    finish.time = clock.getElapsed() % 1; finish.tone.lo.copy(rig.grade.lo); finish.tone.hi.copy(rig.grade.hi); finish.tone.sat = rig.grade.sat;
    finish.flare = settings.state.lensFlare && tierName !== 'low' ? (1 - weather.mod.cloud) * (1 - weather.mod.dark) * (1 - inside) : 0; finish.grain = settings.state.filmGrain ? 1 : 0;
    { const h = finish.haze; h.w = 0; if (tierName !== 'low' && !settings.state.reducedMotion && bestI[0] >= 0 && bestD[0] < 49) { sunNdc.copy(lights[0].position); sunNdc.y += 0.35; const d = sunNdc.distanceTo(camera.position); sunNdc.project(camera); if (sunNdc.z < 1 && d > 0.8) h.set(sunNdc.x * 0.5 + 0.5, sunNdc.y * 0.5 + 0.5, 0.3 / (d * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * 2), 1 - THREE.MathUtils.smoothstep(d, 4, 7)); finish.hazeTime = clock.getElapsed(); } }
    photo.tint(finish);
    finish.split = era.active && !settings.state.reducedMotion && !settings.state.flashLimit ? 0.011 * Math.sin(Math.PI * era.progress) : 0;
    finish.sun.tint.copy(sun.color).lerp(goldTint, 0.5);
    // static-shadow policy: re-render the sun's shadow map only when it can have changed (see shadowDirty), while a transition or a hall is animating, or every 0.6 s as a safety net
    shadowFrames++; shadowAge += dt;
    if (shadowDirty || era.active || inside !== inNow || shadowAge > tier.shadowEvery) { renderer.shadowMap.needsUpdate = true; shadowDirty = false; shadowAge = 0; shadowRenders++; }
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
      depthBlur.pass.enabled = photo.on && photo.blur && aoOn && !!aoDepth; if (depthBlur.pass.enabled) depthBlur.update(camera, aoDepth, camera.aspect);
      water.u.uPlanar.value = planar ? 1 : 0;
      world.forest.cull(camera, planar ? garden.pondCenter.y : null);
      if (warmed) detail?.update(camera.position, renderer.domElement.height / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2))), tier.coarse);
      if (planar) refl.render(renderer, scene, camera, garden.pondCenter.y, water.u.uTexMat.value);
      if (planar || ssrOn) {
        // automatic fallback to the environment map when frames run long while the mirror is on
        reflSlow = hud.avgMs > 20 ? reflSlow + dt : 0;
        if (reflSlow > 3) { reflAuto = false; reflSlow = 0; toast('Water reflections: environment map (frame time over 20 ms)'); }
      } else reflSlow = 0;
    }
    composer.render(); photo.afterRender();
    if (SYNC) renderer.getContext().finish();   // ?sync: include the GPU's (or software rasteriser's) work in the render time
    hud.cpuMs = tFrame1 - tFrame0; hud.renderMs = performance.now() - tFrame1;
    camera.getWorldDirection(viewDir);
    journey?.update(dt, camera.position, controller.yaw, hud.bilingual, renderer.domElement.height);
    houseTrees?.look(weather.mod.dark, seasonTint); world.blossoms.look(weather.mod.dark, seasonTint);
    houseTrees?.update(dt, era.active ? (era.progress > 0.5 ? era.target : era.era) : era.era);
    world.blossoms.update(dt, era.active ? (era.progress > 0.5 ? era.target : era.era) : era.era);
    echoes.update(era.era, era.active, renderer.domElement.height); credits.update(dt);
    if (journey) {
      const j = journey; j.sky = weather.rain > 0.35 ? 'rain' : weather.snow > 0.35 ? 'snow' : weather.sky === 'mist' ? 'mist' : weather.mod.dark > 0.6 ? 'night' : 'clear';
      if (echoes.on && !plusTold && j.still_ && !j.over && !j.speech.busy && controller.locked) { try { plusTold = localStorage.getItem('fushimi.plusTold') ?? ''; if (plusTold !== String(Echoes.round)) { plusTold = String(Echoes.round); localStorage.setItem('fushimi.plusTold', plusTold); interact.read({ en: 'New Game+', ja: '二度目の旅' }, '', PLUS); } } catch { plusTold = '1'; } }
    }
    yard?.update(dt, camera.position, era.active && era.progress > 0.5 ? era.target : era.era, THREE.MathUtils.clamp((weather.mod.lampMul - 1.3) / 1.4, 0, 1), settings.state.reducedMotion); stones?.update(clock.getElapsed(), weather.mod.dark, roam(), settings.state.reducedMotion);
    house?.update(dt); house?.point(camera, era.active || photo.on || credits.on || !!journey?.flash.active); life?.update(dt, camera.position);
    interact.update(dt, camera.position, viewDir, era.era);
    yearTicker.update(dt, era.active, era.progress, era.era, era.target, era.era, era.dir);
    if (hud.tick(rawDt)) {                       // everything that builds text: four times a second
      let best: Landmark | null = null, bd = 1e9;
      for (const l of world.landmarks) { const d = Math.abs(l.s - near.s); if (!l.aside && d < bd) { bd = d; best = l; } }
      if (pondD < 24) best = lm('koi');
      else if ((controller.pos.x - lookout.x) ** 2 + (controller.pos.z - lookout.z) ** 2 < 144) best = lookout;
      if (!trailTold && !era.active && controller.locked && (controller.pos.x - world.trail.fork.x) ** 2 + (controller.pos.z - world.trail.fork.z) ** 2 < 49) { trailTold = true; toast(hud.bilingual ? 'Side path: Zen Koi Garden and valley lookout  ·  脇道：錦鯉の庭・見晴らし台' : 'Side path: Zen Koi Garden and valley lookout', 5); }
      const cur = packAt(era.era), label = era.active ? `⏳ ${eraLabel(era.era, false)} → ${eraLabel(era.target, false)}  ${(era.progress * 100).toFixed(0)}%` : eraLabel(era.era, hud.bilingual);
      settings.live(() => `${(1000 / hud.avgMs).toFixed(0)} fps · ${hud.avgMs.toFixed(1)} ms · ${renderer.domElement.width} × ${renderer.domElement.height} · ${tierName}${idleOn && !controller.locked ? '  (15 fps while idle · 待機中)' : ''}`);
      hud.draw(renderer, controller.pos.y, best, label + `  · ${weather.label.en}` + (aoOn ? '' : '  · AO off'), cur.locationLabel, cur.elevationLabel, tierText);
    }
    // adaptive quality: sustained frame time over budget -> render scale down a step; at the floor -> the next lower tier
    {
      const act = adaptive.update(rawDt, hud.avgMs, tier.budgetMs, tier.minScale);
      if (act === 'scale') applyRes();
      else if (act === 'tier') { const nx = ORDER[ORDER.indexOf(tierName) + 1]; if (nx) { if (settings.state.quality === 'auto') rememberTier(nx); applyTier(nx, `lowered automatically (frame time over ${tier.budgetMs} ms)`); } }
    }
  });
  document.addEventListener('visibilitychange', () => { audio.hidden(document.hidden); });
  document.addEventListener('visibilitychange', () => { adaptive.cool = 3; adaptive.over = adaptive.under = 0; shadowDirty = true; });   // a hidden tab pauses rAF; do not mistake the gap for slowness
  // pre-compile every shader variant (all four eras, rain, wildlife) into the composer's target format, so the first time travel or first rain does not hitch
  // the rigged monarch replaces the built-in butterfly (kept if the files are missing)
  if (house) { await Promise.race([house.ready.catch(() => undefined), new Promise((r) => setTimeout(r, 15000))]); buildYard(house); } if (roam()) buildStones(); clearCover(scene, wildOff);
  try { await wildlife.loadModel(import.meta.env.BASE_URL + 'models/butterfly/'); } catch (err) { console.info('butterfly model not loaded, using the built-in one:', err); }
  // the sculpted koi replace the built-in fish (kept if the files are missing)
  try { await koi.loadModel(import.meta.env.BASE_URL + 'models/koi/'); } catch (err) { console.info('koi model not loaded, using the built-in fish:', err); }
  shareSceneVertices(scene);
  const still = (o: THREE.Object3D | null): boolean => { for (; o; o = o.parent) if (o === koi.group || o === wildlife.group || o === ambience.group || o === water.mesh || o.name === 'ruined-city') return false; return true; };
  detail = new StaticDetail([world.group, garden.group], (x, z) => world.terrainAt(x, z), BOUNDS, (m) => !still(m) || !!(m.material as THREE.Material & { defines?: Record<string, string> }).defines?.WX_FADE1);
  // objects that appear in the pond's planar reflection (reflection layer 1): everything solid except ground cover, the water itself, fish and wildlife
  scene.traverse((o) => {
    const m = o as THREE.InstancedMesh;
    if (m.name === 'moss-lawn' || m.name === 'pond-pebbles' || m.name === 'karesansui') return;   // flat on the ground behind the curb: never visible in the water
    if (!m.isMesh || m === water.mesh || o.parent === koi.group || o.parent === wildlife.group || o.parent?.name === 'ruined-city') return;
    if (m.isInstancedMesh && Number((m.material as THREE.Material & { defines?: Record<string, string> }).defines?.WX_FADE1)) return;   // ferns, grass, moss, vines
    m.layers.enable(PlanarReflection.LAYER);
  });
  for (const g of [ambience.group, lifeGroup, rites.group, lowGates.group, charm.group, pools.group, weather.flakes.points, journey?.group, house?.group]) g?.traverse((o) => o.layers.disable(PlanarReflection.LAYER));                     // leaves, smoke and trains far off are not worth a second draw
  sky.layers.enable(PlanarReflection.LAYER);
  scene.traverse((o) => { if ((o as THREE.Light).isLight) o.layers.enable(PlanarReflection.LAYER); });   // without its lights the mirrored world was unlit, and every material swapped shaders twice a frame
  applyShading();
  setLoad(92, 'Compiling shaders…');
  try {
    weather.streaks.mesh.visible = weather.flakes.points.visible = true; pools.group.visible = true; wildlife.group.children.forEach((c) => { c.visible = true; });
    renderer.setRenderTarget(composer.renderTarget1);
    for (const e of [3, 1, 2, 0] as const) { era.setImmediate(e); if (renderer.extensions.has('KHR_parallel_shader_compile')) await renderer.compileAsync(scene, camera); else renderer.compile(scene, camera); }
    // draw everything that exists once, shadows and pond mirror included, so no first visit, time travel or first rain has to stop for uploads
    setLoad(96, 'Warming up…');
    const was: [THREE.Object3D, boolean, boolean][] = [];
    scene.traverse((o) => { if ((o as THREE.Light).isLight) return; was.push([o, o.visible, o.frustumCulled]); o.visible = true; o.frustumCulled = false; });   // not the lights: another number of them would mean other shaders
    renderer.shadowMap.needsUpdate = true;
    refl.render(renderer, scene, camera, garden.pondCenter.y, water.u.uTexMat.value); composer.render();
    for (const [o, v, f] of was) { o.visible = v; o.frustumCulled = f; }
  } catch (err) { console.warn('shader pre-compile skipped:', err); }
  warmed = true;
  renderer.setRenderTarget(null);
  applyTier(tierName, tierWhy);
  // auto: measure what a frame really costs here and start at the right tier and resolution instead of finding out while playing
  if (requested === 'auto' && adaptive.enabled && !document.hidden) {
    const gl = renderer.getContext(), px = new Uint8Array(4), one = (): number => { const t = performance.now(); composer.render(); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return performance.now() - t; };   // reading a pixel back waits for the GPU
    const cost = (): number => { one(); one(); let m = 1e9; for (let i = 0; i < 7; i++) m = Math.min(m, one()); return m; };           // the fastest one: what else the computer is doing just now must not decide
    try {
      setLoad(98, 'Measuring this device…');
      let ms = cost(), got = adaptive.startFrom(ms, tier.budgetMs, tier.minScale); const first = tierName, at = ORDER.indexOf(first);
      if (got === 'higher' && at > 0 && detected.why !== 'mobile device' && !detected.why.startsWith('too slow')) {
        applyTier(ORDER[at - 1], ''); ms = cost(); if (adaptive.startFrom(ms, tier.budgetMs, tier.minScale) === 'lower' || adaptive.scale < 1) { applyTier(first, tierWhy); adaptive.startFrom(cost(), tier.budgetMs, tier.minScale); }
      } else for (let n = at + 1; got === 'lower' && n < ORDER.length; n++) { applyTier(ORDER[n], ''); applyShading(); ms = cost(); got = adaptive.startFrom(ms, tier.budgetMs, tier.minScale); }
      tierWhy = `measured ${ms.toFixed(1)} ms a frame on this device`; applyRes();
    } catch (err) { console.info('start-up measurement skipped:', err); }
  }
  journey?.begin();                            // the saved stage, or the first one
  setLoad(100, 'Ready');
  if (loadEl) { loadEl.style.opacity = '0'; setTimeout(() => loadEl.remove(), 600); }
  window.__READY__ = true;
}

main().catch((e) => {
  console.error(e);
  const i = document.getElementById('info');
  if (i) i.textContent = 'Startup error: ' + (e as Error).message;
});
