import { packFogDensity } from '../materials/HeightFog';
import { neutralMod, type WeatherMod } from '../world/Weather';
import * as THREE from 'three';
import { ERA_BITS, setEraBlend, sharedUniforms, type EraId } from '../materials/Weathering';
import type { EraProp } from '../world/EraProps';
import type { Colliders } from '../core/Colliders';
import { ERA_ORDER, GATE_BUILD, getOpenPack, markKnownGood, openDataPack, packAt, type PackState } from '../packs/registry';

/** the share of the fog written in the era packs and the weathers that is drawn: the owner found the full amount far too thick */
const CLEAR_AIR = 0.5;

/** colour grade per era slot (0 modern, 1 Edo, 2 Meiji, 3 2126) and of the night: tint of the shadows, tint of the highlights, colour strength. Small steps around the warm look of the benchmark pictures */
interface Grade { lo: [number, number, number]; hi: [number, number, number]; sat: number }
const GRADES: Grade[] = [
  { lo: [1.02, 0.95, 0.86], hi: [1.12, 1.0, 0.8], sat: 1.24 },
  { lo: [1.05, 0.95, 0.83], hi: [1.14, 1.0, 0.77], sat: 1.2 },      // lamp oil and old paper
  { lo: [0.99, 0.96, 0.91], hi: [1.08, 1.0, 0.87], sat: 1.13 },     // softer, a little silver
  { lo: [0.96, 0.99, 0.86], hi: [1.07, 1.03, 0.8], sat: 1.27 },     // greener shadows
];
const NIGHT_GRADE: Grade = { lo: [0.88, 0.95, 1.12], hi: [1.12, 1.0, 0.84], sat: 1.1 };

/** Anything that can compact its instances to the gates present in the given era bits. */
export interface EraGatePresence {
  applyEras?(bits: number): void;
  /** a time travel from era a to era b starts at `origin` */
  begin?(a: number, b: number, origin: THREE.Vector3): void;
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
  /** brightness of the pooled lamp lights before their flicker (main.ts) */
  lampLevel = 5;
  /** sun elevation used for the SKY dome only (can go below the horizon at twilight while the light itself stays above it) */
  skyElev = 17;
  /** weather modifiers (src/world/Weather.ts) layered on top of the era pack; main.ts calls `reapply()` while they ease */
  weather: WeatherMod = neutralMod();
  reapply(): void { this.apply(...this.last); }
  /** grade of the finished picture (FinishPass reads it) */
  readonly grade = { lo: new THREE.Vector3(1.02, 0.95, 0.86), hi: new THREE.Vector3(1.12, 1, 0.8), sat: 1.24 };
  private gv = new THREE.Vector3();
  /** developer panel only: the fog switched off */
  noFog = false;
  /** dev only: no sunlight, no sun in the sky, no sun shafts */
  noSun = false;
  /** 0..1: the air is cleared for a view of the far mountain (the ending's morning window) */
  clear = 0;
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
    const sunI = L(A.sunIntensity, B.sunIntensity, t) * W.sunMul * (1 - this.inside * (0.86 - 0.5 * this.ruin));
    this.sun.intensity = this.noSun ? 0 : sunI;
    const elev = L(A.sunElevation, B.sunElevation, t);
    this.sunElev = THREE.MathUtils.clamp(elev + W.elevAdd, 4, 80);
    this.skyElev = this.noSun ? 70 : THREE.MathUtils.clamp(elev + W.skyElevAdd, -8, 80);   // no sun: the glare leaves the horizon, the sky stays bright
    this.col(this.hemi.color, A.hemiSky, B.hemiSky, t); this.col(this.hemi.groundColor, A.hemiGround, B.hemiGround, t);
    this.hemi.color.lerp(W.hemiTint, W.hemiTintK); this.hemi.groundColor.lerp(W.hemiTint, W.hemiTintK * 0.4);
    this.hemi.intensity = L(A.hemiIntensity, B.hemiIntensity, t) * W.hemiMul * (1 - this.inside * (0.55 - 0.25 * this.ruin)) + (this.noSun ? sunI * 0.5 : 0);   // the light the sun gave comes from the whole sky instead, so nothing goes dark
    const fog = this.scene.fog as THREE.FogExp2;
    this.col(fog.color, A.fogColor, B.fogColor, t); fog.color.lerp(W.fogTint, W.fogTintK);
    fog.density = this.noFog ? 0 : packFogDensity(CLEAR_AIR * L(A.fogDensity * (1 + A.mist), B.fogDensity * (1 + B.mist), t) * W.fogMul * (1 - 0.6 * this.inside) * (1 - 0.7 * this.clear), L(A.heightFog, B.heightFog, t));
    this.renderer.toneMappingExposure = L(A.exposure, B.exposure, t) * W.exposureMul * (1 + 0.3 * this.inside);
    this.scene.environmentIntensity = L(A.envIntensity, B.envIntensity, t) * W.envMul * (1 - this.inside * (0.78 - 0.45 * this.ruin));
    this.skyU.turbidity.value = L(A.skyTurbidity, B.skyTurbidity, t) + W.turbAdd;
    this.skyU.rayleigh.value = L(A.skyRayleigh, B.skyRayleigh, t) * (this.weather.sunMul < 0.15 ? 2.2 : 1);
    this.wind = L(A.windSway, B.windSway, t);
    const g = this.grade, G0 = GRADES[a], G1 = GRADES[b], dk = W.dark * (1 - 0.7 * this.inside);
    g.lo.set(...G0.lo).lerp(this.gv.set(...G1.lo), t).lerp(this.gv.set(...NIGHT_GRADE.lo), dk); g.hi.set(...G0.hi).lerp(this.gv.set(...G1.hi), t).lerp(this.gv.set(...NIGHT_GRADE.hi), dk);
    g.sat = L(L(G0.sat, G1.sat, t), NIGHT_GRADE.sat, dk) * W.sat;
    this.col(this.ca, A.lampColor, B.lampColor, t);
    for (const l of this.lamps) l.color.copy(this.ca);
    this.lampLevel = L(A.lampIntensity, B.lampIntensity, t) * W.lampMul;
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

/**
 * Single owner of era state: 'idle' or 'transitioning', never two timelapses at once. A transition is one number, `uEraMix` 0 -> 1, over
 * `gateBuild.seconds`: every fragment and overgrowth instance switches according to its distance from the origin (Weathering.ts), gates are
 * built or taken down (GateBuild.ts), and lighting, fog, wind and lantern colour lerp between the two packs' atmospheres. Because all of it
 * follows from that number, asking for another era half-way is safe: back to the era it came from turns the timelapse round, any other era
 * is started as soon as this one has landed.
 */
export class EraTransitionManager {
  era: EraId = 0;
  target: EraId = 0;
  progress = 0;
  /** 1 when the target era lies later in history, -1 when it lies earlier */
  dir: 1 | -1 = 1;
  state: 'idle' | 'transitioning' = 'idle';
  /** load state of the pack being opened for the current/last travel */
  packState: PackState = 'ready';
  onCommit?: (e: EraId) => void;
  private t = 0;
  private back = false;
  private queued: EraId | null = null;
  private corner = new THREE.Vector3();
  private origin = new THREE.Vector3();

  constructor(private host: EraHost) { this.setImmediate(0); }

  /** true while a transition (or the on-demand pack open that precedes it) is running */
  get active(): boolean { return this.state === 'transitioning'; }
  /** which way time is running right now: `dir`, or its opposite while a timelapse has been turned round */
  get heading(): 1 | -1 { return this.back ? (this.dir === 1 ? -1 : 1) : this.dir; }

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
    this.era = this.target = e; this.state = 'idle'; this.t = 0; this.progress = 0; this.back = false;
    sharedUniforms.uEraMix.value = 0;
    setEraBlend(e, e);
    this.applyStatic(e);
    sharedUniforms.uWind.value = this.host.rig.wind;
  }

  /** Start the timelapse to era `next`, spreading from `origin`. Returns false when there is nothing to do or it could not start. */
  travelTo(next: EraId, origin: THREE.Vector3): boolean {
    if (this.state !== 'idle') {
      if (next === this.target || next === this.era) { this.back = next === this.era; this.queued = null; } else this.queued = next;
      return true;
    }
    if (next === this.era) return false;
    this.state = 'transitioning'; this.dir = packAt(next).anchorYear >= packAt(this.era).anchorYear ? 1 : -1; this.target = next; this.progress = 0;
    this.back = false; this.origin.copy(origin);
    const id = ERA_ORDER[next], hit = getOpenPack(id);
    if (hit) return this.begin(next, hit.state);           // already open: start this frame
    this.packState = 'idle';
    openDataPack(id).then((r) => { if (this.active && this.target === next) this.begin(next, r.state); }, () => this.abort());
    return true;
  }

  private abort(): void { this.target = this.era; this.state = 'idle'; this.progress = 0; this.queued = null; sharedUniforms.uEraMix.value = 0; }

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
      this.host.torii.begin?.(this.era, next, this.origin);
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
      this.t = Math.min(1, Math.max(0, this.t + (this.back ? -dt : dt) / GATE_BUILD.seconds));
      const k = 0.5 - 0.5 * Math.cos(Math.PI * this.t); // ease in/out
      this.progress = k;
      sharedUniforms.uEraMix.value = k;
      this.host.rig.apply(this.era, this.target, THREE.MathUtils.smoothstep(k, 0.05, 0.6));
      this.host.torii.animate?.(this.era, this.target, k, this.origin, sharedUniforms.uEraReach.value, this.host.camera);
      this.host.interiors?.animate?.(this.era, this.target, k, this.origin, sharedUniforms.uEraReach.value, this.host.camera);
      sharedUniforms.uWind.value = this.host.rig.wind;
      if (this.t >= 1) this.commit(); else if (this.back && this.t <= 0) { this.setImmediate(this.era); this.next(); }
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
    this.next();
  }
  private next(): void { const q = this.queued; this.queued = null; if (q !== null && q !== this.era) this.travelTo(q, this.origin); }

  /** Recovery: shader/runtime failure mid-transition -> restore the last committed era (nothing half-applied). */
  fail(): void {
    const keep = this.era;
    this.target = keep; this.state = 'idle'; this.progress = 0; this.back = false; this.queued = null;
    sharedUniforms.uEraMix.value = 0;
    setEraBlend(keep, keep);
    try { this.applyStatic(keep); sharedUniforms.uWind.value = this.host.rig.wind; } catch { /* nothing more to restore */ }
  }
}
