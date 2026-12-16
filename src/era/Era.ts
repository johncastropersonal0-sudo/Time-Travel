import { packFogDensity } from '../materials/HeightFog';
import { neutralMod, type WeatherMod } from '../world/Weather';
import * as THREE from 'three';
import { ERA_BITS, setEraBlend, sharedUniforms, type EraId } from '../materials/Weathering';
import type { EraProp } from '../world/EraProps';
import type { Colliders } from '../core/Colliders';
import { ERA_COUNT, ERA_ORDER, getOpenPack, markKnownGood, openDataPack, packAt, type PackState } from '../packs/registry';

/** Anything that can compact its instances to the gates present in the given era bits. */
export interface EraGatePresence {
  applyEras?(bits: number): void;
  /** static pose of the ruined gates for an era (assembled for 0-2, collapsed for 3) */
  settle?(era: number): void;
  /** timelapse step: gates fall into / rewind out of their 2126 poses */
  animate?(a: number, b: number, mix: number, origin: THREE.Vector3, reach: number, cam: THREE.Vector3): void;
}

/**
 * Applies/lerps scene lighting, fog, exposure, sky, wind and lantern colours between the `atmosphere` blocks of two
 * era Data Packs. Reads the packs live, so a re-opened pack changes the look at the next transition.
 */
export class LightingRig {
  private ca = new THREE.Color(); private cb = new THREE.Color();
  /** current interpolated sun elevation (degrees) and wind strength; main.ts reads these every frame */
  sunElev = 17; wind = 0.6;
  /** sun elevation used for the SKY dome only (can go below the horizon at twilight while the light itself stays above it) */
  skyElev = 17;
  /** weather modifiers (src/world/Weather.ts) layered on top of the era pack; main.ts calls `reapply()` while they ease */
  weather: WeatherMod = neutralMod();
  reapply(): void { this.apply(...this.last); }
  /** 0 outside .. 1 inside a hall (smoothed by main.ts) and how ruined the hall is; dims sun/sky/env and lifts exposure so interiors read as lamp-lit rooms */
  private inside = 0; private ruin = 0; private last: [EraId, EraId, number] = [0, 0, 0];
  setInterior(k: number, ruin: number): void {
    if (Math.abs(k - this.inside) < 0.002 && Math.abs(ruin - this.ruin) < 0.002) return;
    this.inside = k; this.ruin = ruin; this.apply(...this.last);
  }
  constructor(
    private scene: THREE.Scene, private sun: THREE.DirectionalLight, private hemi: THREE.HemisphereLight,
    private renderer: THREE.WebGLRenderer, private skyU: Record<string, { value: number }>,
    private lamps: THREE.PointLight[], private glow: THREE.MeshStandardMaterial,
  ) {}
  private col(target: THREE.Color, a: number, b: number, t: number): void { target.setHex(a).lerp(this.cb.setHex(b), t); }
  apply(a: EraId, b: EraId, t: number): void {
    this.last = [a, b, t];
    const A = packAt(a).atmosphere, B = packAt(b).atmosphere, L = THREE.MathUtils.lerp;
    const W = this.weather;
    this.col(this.sun.color, A.sunColor, B.sunColor, t); this.sun.color.lerp(W.sunTint, W.sunTintK);
    this.sun.intensity = L(A.sunIntensity, B.sunIntensity, t) * W.sunMul * (1 - this.inside * (0.86 - 0.5 * this.ruin));
    const elev = L(A.sunElevation, B.sunElevation, t);
    this.sunElev = THREE.MathUtils.clamp(elev + W.elevAdd, 4, 80);
    this.skyElev = THREE.MathUtils.clamp(elev + W.skyElevAdd, -8, 80);
    this.col(this.hemi.color, A.hemiSky, B.hemiSky, t); this.col(this.hemi.groundColor, A.hemiGround, B.hemiGround, t);
    this.hemi.color.lerp(W.hemiTint, W.hemiTintK); this.hemi.groundColor.lerp(W.hemiTint, W.hemiTintK * 0.4);
    this.hemi.intensity = L(A.hemiIntensity, B.hemiIntensity, t) * W.hemiMul * (1 - this.inside * (0.55 - 0.25 * this.ruin));
    const fog = this.scene.fog as THREE.FogExp2;
    this.col(fog.color, A.fogColor, B.fogColor, t); fog.color.lerp(W.fogTint, W.fogTintK);
    fog.density = packFogDensity(L(A.fogDensity * (1 + A.mist), B.fogDensity * (1 + B.mist), t) * W.fogMul * (1 - 0.6 * this.inside), L(A.heightFog, B.heightFog, t));
    this.renderer.toneMappingExposure = L(A.exposure, B.exposure, t) * W.exposureMul * (1 + 0.3 * this.inside);
    this.scene.environmentIntensity = L(A.envIntensity, B.envIntensity, t) * W.envMul * (1 - this.inside * (0.78 - 0.45 * this.ruin));
    this.skyU.turbidity.value = L(A.skyTurbidity, B.skyTurbidity, t) + W.turbAdd;
    this.skyU.rayleigh.value = L(A.skyRayleigh, B.skyRayleigh, t) * (this.weather.sunMul < 0.15 ? 2.2 : 1);
    this.wind = L(A.windSway, B.windSway, t);
    this.col(this.ca, A.lampColor, B.lampColor, t);
    for (const l of this.lamps) { l.color.copy(this.ca); l.intensity = L(A.lampIntensity, B.lampIntensity, t) * W.lampMul; }
    this.col(this.glow.emissive, A.glowColor, B.glowColor, t);
  }
}

export interface EraHost {
  torii: EraGatePresence;
  /** enterable halls: they cave in / rebuild with the timelapse (same time-space order as the shader blend) */
  interiors?: EraGatePresence; props: EraProp[]; colliders: Colliders; rig: LightingRig;
  /** world bounds (mountain + valley skyline) used to size the spatial spread of a transition */
  box: THREE.Box3;
  /** camera position (gates within ~60 m get the full fall animation) */
  camera: THREE.Vector3;
  /** called when an era commits (e.g. to apply the pack's AO default) */
  onCommit?: (e: EraId) => void;
}

/** Duration of the era timelapse in seconds. */
const TIMELAPSE_SECONDS = 5;

/**
 * Single owner of era state. Transition guard: `state` is 'idle' or 'transitioning'; `travel()` is refused unless
 * idle (this also covers the brief on-demand pack open), so `T`, `B`, year clicks and pack opens can never overlap.
 * A transition is a ~5 s time-space timelapse: one shared `uEraMix` runs 0 -> 1 and every fragment/overgrowth
 * instance switches according to its distance from the origin (see Weathering.ts), while lighting, fog, wind and
 * lantern colour lerp globally between the two packs' atmospheres. `travel(1)` goes forward, `travel(-1)` backward
 * (Modern -> Edo -> Meiji -> Reclaimed Future -> Modern).
 */
export class EraTransitionManager {
  era: EraId = 0;
  target: EraId = 0;
  progress = 0;
  dir: 1 | -1 = 1;
  state: 'idle' | 'transitioning' = 'idle';
  /** load state of the pack being opened for the current/last travel */
  packState: PackState = 'ready';
  onCommit?: (e: EraId) => void;
  private t = 0;
  private corner = new THREE.Vector3();
  private origin = new THREE.Vector3();

  constructor(private host: EraHost) { this.setImmediate(0); }

  /** true while a transition (or the on-demand pack open that precedes it) is running */
  get active(): boolean { return this.state === 'transitioning'; }

  private bits(...e: EraId[]): number { let m = 0; for (const x of e) m |= ERA_BITS[x]; return m; }

  private applyStatic(e: EraId): void {
    this.host.torii.applyEras?.(this.bits(e));
    this.host.torii.settle?.(e);
    this.host.interiors?.settle?.(e);
    for (const p of this.host.props) p.obj.visible = (p.mask & ERA_BITS[e]) !== 0;
    this.host.colliders.setEra(e);
    this.host.rig.apply(e, e, 0);
  }

  setImmediate(e: EraId): void {
    this.era = this.target = e; this.state = 'idle'; this.t = 0; this.progress = 0;
    sharedUniforms.uEraMix.value = 0;
    setEraBlend(e, e);
    this.applyStatic(e);
    sharedUniforms.uWind.value = this.host.rig.wind;
  }

  /** Start the timelapse toward the next (dir = 1) or previous (dir = -1) era. Refused while not idle. */
  travel(dir: 1 | -1, origin: THREE.Vector3): boolean {
    if (this.state !== 'idle') return false;
    const next = ((this.era + (dir === 1 ? 1 : ERA_COUNT - 1)) % ERA_COUNT) as EraId;
    this.state = 'transitioning'; this.dir = dir; this.target = next; this.progress = 0;
    this.origin.copy(origin);
    const id = ERA_ORDER[next], hit = getOpenPack(id);
    if (hit) return this.begin(next, hit.state);           // already open: start this frame
    this.packState = 'idle';
    openDataPack(id).then((r) => { this.packState = r.state; if (!this.begin(next, r.state)) this.abort(); }, () => this.abort());
    return true;
  }

  private abort(): void { this.target = this.era; this.state = 'idle'; this.progress = 0; sharedUniforms.uEraMix.value = 0; }

  private begin(next: EraId, state: PackState): boolean {
    this.packState = state;
    if (state !== 'ready') { console.warn(`[era] pack "${ERA_ORDER[next]}" is ${state}; staying in "${ERA_ORDER[this.era]}"`); this.abort(); return false; }
    try {
      this.t = 0;
      const u = sharedUniforms, b = this.host.box;
      u.uEraMix.value = 0;
      u.uEraOrigin.value.copy(this.origin);
      let maxR = 1;
      for (const x of [b.min.x, b.max.x]) for (const y of [b.min.y, b.max.y]) for (const z of [b.min.z, b.max.z]) maxR = Math.max(maxR, this.origin.distanceTo(this.corner.set(x, y, z)));
      u.uEraReach.value = maxR;
      setEraBlend(this.era, next);
      const both = this.bits(this.era, next);
      this.host.torii.applyEras?.(both);
      for (const p of this.host.props) p.obj.visible = (p.mask & both) !== 0;
      return true;
    } catch (e) {
      console.error('[EraTransitionManager] start failed, restoring', e);
      this.fail();
      return false;
    }
  }

  update(dt: number): void {
    if (this.state !== 'transitioning' || this.packState !== 'ready' || this.target === this.era) return;
    try {
      this.t = Math.min(1, this.t + dt / TIMELAPSE_SECONDS);
      const k = 0.5 - 0.5 * Math.cos(Math.PI * this.t); // ease in/out
      this.progress = k;
      sharedUniforms.uEraMix.value = k;
      this.host.rig.apply(this.era, this.target, THREE.MathUtils.smoothstep(k, 0.05, 0.6));
      this.host.torii.animate?.(this.era, this.target, k, this.origin, sharedUniforms.uEraReach.value, this.host.camera);
      this.host.interiors?.animate?.(this.era, this.target, k, this.origin, sharedUniforms.uEraReach.value, this.host.camera);
      sharedUniforms.uWind.value = this.host.rig.wind;
      if (this.t >= 1) this.commit();
    } catch (e) {
      console.error('[EraTransitionManager] update failed, restoring', e);
      this.fail();
    }
  }

  /** Make the target era the new baseline and end the timelapse. */
  private commit(): void {
    this.setImmediate(this.target);
    markKnownGood(ERA_ORDER[this.era]);
    this.host.onCommit?.(this.era);
    this.onCommit?.(this.era);
  }

  /** Recovery: shader/runtime failure mid-transition -> restore the last committed era (nothing half-applied). */
  fail(): void {
    const keep = this.era;
    this.target = keep; this.state = 'idle'; this.progress = 0;
    sharedUniforms.uEraMix.value = 0;
    setEraBlend(keep, keep);
    try { this.applyStatic(keep); sharedUniforms.uWind.value = this.host.rig.wind; } catch { /* nothing more to restore */ }
  }
}
