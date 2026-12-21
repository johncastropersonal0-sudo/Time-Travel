import * as THREE from 'three';
import { mulberry32 } from '../core/noise';
import { sharedUniforms } from '../materials/Weathering';

/**
 * Weather and time-of-day cycle (key V), independent of the historical era. Each of the six states is a set of
 * MODIFIERS applied on top of whatever the active era pack already sets (so Edo stays Edo in the rain). The current
 * modifiers ease toward the target state (~2.5 s time constant; wetness dries more slowly), and `LightingRig.apply`
 * reads them. Rain is one instanced line-segment layer animated entirely in the vertex shader.
 *
 *  1 Overcast Daylight  6200 K diffused skylight, soft shadows, light mist
 *  2 Soft Morning Light low warm-pink/gold sun, cool valley fill, ground mist
 *  3 Golden Hour        3600 K warm directional sun, long shadows, vermilion bounce
 *  4 Sunset             amber-crimson horizon, early lantern glow
 *  5 Misty Twilight     12000 K indigo ambient, dense valley fog, 2200 K lantern glow
 *  6 Rain -> Post-rain  streaks and ripples, uWetness 0.9; after ~55 s clears to sunbeams with uWetness 0.65
 */
export type WeatherId = 'overcast' | 'morning' | 'golden' | 'sunset' | 'twilight' | 'rain' | 'night' | 'sunbeams' | 'goldenfog' | 'mossruin';
export const WEATHER_ORDER: WeatherId[] = ['overcast', 'morning', 'golden', 'sunset', 'twilight', 'rain', 'sunbeams', 'goldenfog', 'mossruin'];

export interface WeatherMod {
  sunMul: number; sunTint: THREE.Color; sunTintK: number; elevAdd: number; skyElevAdd: number;
  hemiMul: number; hemiTint: THREE.Color; hemiTintK: number;
  fogTint: THREE.Color; fogTintK: number; fogMul: number;
  exposureMul: number; envMul: number; turbAdd: number; rayAdd: number; lampMul: number;
  /** 0..1 cloud cover of the sky dome (grey, no sun glare) */
  cloud: number;
}
export const neutralMod = (): WeatherMod => ({
  sunMul: 1, sunTint: new THREE.Color(1, 1, 1), sunTintK: 0, elevAdd: 0, skyElevAdd: 0, hemiMul: 1, hemiTint: new THREE.Color(1, 1, 1), hemiTintK: 0,
  fogTint: new THREE.Color(1, 1, 1), fogTintK: 0, fogMul: 1, exposureMul: 1, envMul: 1, turbAdd: 0, rayAdd: 0, lampMul: 1, cloud: 0,
});

interface Target extends Omit<WeatherMod, 'sunTint' | 'hemiTint' | 'fogTint'> {
  sunTint: number; hemiTint: number; fogTint: number;
  wet: number; rain: number; birds: number; flies: number; soft: number;
  en: string; ja: string; kelvin: string;
}
const T = (o: Partial<Target> & { en: string; ja: string; kelvin: string }): Target => ({
  sunMul: 1, sunTint: 0xffffff, sunTintK: 0, elevAdd: 0, skyElevAdd: 0, hemiMul: 1, hemiTint: 0xffffff, hemiTintK: 0, fogTint: 0xffffff, fogTintK: 0, fogMul: 1,
  exposureMul: 1, envMul: 1, turbAdd: 0, rayAdd: 0, lampMul: 1, cloud: 0, wet: 0, rain: 0, birds: 1, flies: 1, soft: 1, ...o,
});

export const WEATHER: Record<WeatherId, Target> = {
  overcast: T({ en: 'Overcast Daylight', ja: '曇天の昼', kelvin: '6200 K', sunMul: 0.4, sunTint: 0xeaf0ff, sunTintK: 0.7, elevAdd: 8, skyElevAdd: 8, hemiMul: 1.25, hemiTint: 0xdfe6ee, hemiTintK: 0.4, fogTint: 0xc6ccce, fogTintK: 0.55, fogMul: 1.5, exposureMul: 1.08, envMul: 1.1, turbAdd: 4, cloud: 0.85, soft: 2.4 }),
  morning: T({ en: 'Soft Morning Light', ja: 'やわらかな朝', kelvin: '3200 K', sunMul: 0.95, sunTint: 0xffb392, sunTintK: 0.75, elevAdd: -9, skyElevAdd: -10, hemiMul: 0.95, hemiTint: 0x9ab4d6, hemiTintK: 0.55, fogTint: 0xe4cdc6, fogTintK: 0.5, fogMul: 1.9, exposureMul: 1.05, envMul: 0.9, turbAdd: 1, cloud: 0.15, soft: 1.4 }),
  // the default state: the era packs were tuned as golden-hour light, so this is a small nudge toward 3600 K rather than a big change
  golden: T({ en: 'Golden Hour', ja: '黄金の刻', kelvin: '3600 K', sunMul: 1.05, sunTint: 0xffc690, sunTintK: 0.3, elevAdd: -2, skyElevAdd: -2, hemiMul: 0.97, hemiTint: 0xe8c9a0, hemiTintK: 0.12, fogTint: 0xe9c497, fogTintK: 0.2, fogMul: 1.05, envMul: 0.95, rayAdd: 0.05, soft: 1 }),
  sunset: T({ en: 'Sunset', ja: '夕焼け', kelvin: '2600 K', sunMul: 0.9, sunTint: 0xff7a3a, sunTintK: 0.92, elevAdd: -12, skyElevAdd: -15, hemiMul: 0.75, hemiTint: 0x8a5262, hemiTintK: 0.6, fogTint: 0xc4553a, fogTintK: 0.6, fogMul: 1.4, exposureMul: 1.0, envMul: 0.7, turbAdd: 3, rayAdd: 0.25, lampMul: 1.7, cloud: 0.2, soft: 0.8, birds: 0.8, flies: 0.3 }),
  twilight: T({ en: 'Misty Twilight', ja: '霧の黄昏', kelvin: '12000 K', sunMul: 0.1, sunTint: 0x6070b8, sunTintK: 1, elevAdd: -14, skyElevAdd: -16, hemiMul: 1.6, hemiTint: 0x4452a0, hemiTintK: 0.85, fogTint: 0x56619f, fogTintK: 0.92, fogMul: 2.3, exposureMul: 1.7, envMul: 0.7, turbAdd: -2, lampMul: 3.4, cloud: 0.55, soft: 2.5, birds: 0, flies: 0 }),
  // not in WEATHER_ORDER: only the memory scenes use it
  night: T({ en: 'Night', ja: '夜', kelvin: '9000 K', sunMul: 0.02, sunTint: 0x4060b0, sunTintK: 1, elevAdd: -40, skyElevAdd: -40, hemiMul: 1.1, hemiTint: 0x1c2858, hemiTintK: 0.9, fogTint: 0x0b1230, fogTintK: 0.95, fogMul: 1.8, exposureMul: 1.5, envMul: 0.35, turbAdd: -2, lampMul: 4, cloud: 0.1, soft: 2, birds: 0, flies: 0 }),
  // mood presets from the reference photos (reference/Main_Images 01, 04, 03)
  sunbeams: T({ en: 'Green Sunbeams', ja: '緑の木漏れ日', kelvin: '5200 K', sunMul: 1.3, sunTint: 0xfff0b0, sunTintK: 0.5, elevAdd: 14, skyElevAdd: 12, hemiMul: 1.05, hemiTint: 0x9fd08a, hemiTintK: 0.45, fogTint: 0xb8d49a, fogTintK: 0.5, fogMul: 1.8, exposureMul: 1.04, envMul: 0.9, turbAdd: 2, rayAdd: 0.6, cloud: 0.1, soft: 1.1 }),
  goldenfog: T({ en: 'Thick Golden Fog', ja: '黄金の濃霧', kelvin: '3400 K', sunMul: 0.6, sunTint: 0xffd98a, sunTintK: 0.8, elevAdd: 4, skyElevAdd: 4, hemiMul: 1.1, hemiTint: 0xcfc08a, hemiTintK: 0.5, fogTint: 0xe6c47a, fogTintK: 0.85, fogMul: 3.4, exposureMul: 1.1, envMul: 0.8, turbAdd: 3, rayAdd: 0.4, cloud: 0.3, birds: 0.5, soft: 2 }),
  mossruin: T({ en: 'Moss & Ruin Gloom', ja: '苔むす廃墟', kelvin: '6500 K', sunMul: 0.35, sunTint: 0xdfeccf, sunTintK: 0.6, elevAdd: 8, skyElevAdd: 8, hemiMul: 1.2, hemiTint: 0x9db890, hemiTintK: 0.5, fogTint: 0x9fb59a, fogTintK: 0.7, fogMul: 2.0, exposureMul: 1.1, envMul: 1.0, turbAdd: 3, cloud: 0.8, wet: 0.55, soft: 2.2 }),
  rain: T({ en: 'Rain', ja: '雨', kelvin: '6800 K', sunMul: 0.2, sunTint: 0xcfd8e6, sunTintK: 0.85, elevAdd: 6, skyElevAdd: 6, hemiMul: 0.95, hemiTint: 0xb5c0cc, hemiTintK: 0.5, fogTint: 0x8e99a2, fogTintK: 0.8, fogMul: 2.3, exposureMul: 1.1, envMul: 0.6, turbAdd: 6, lampMul: 1.4, cloud: 1, wet: 0.9, rain: 1, birds: 0, flies: 0, soft: 2.6 }),
};
/** the clearing phase of the Rain state: sunbeams on wet ground */
const POST_RAIN = T({ en: 'Post-rain Sunbeams', ja: '雨上がりの光', kelvin: '5000 K', sunMul: 1.0, sunTint: 0xffe3b8, sunTintK: 0.6, elevAdd: -3, skyElevAdd: -3, hemiMul: 1.0, hemiTint: 0xcfe0e8, hemiTintK: 0.3, fogTint: 0xd5d8cf, fogTintK: 0.5, fogMul: 1.5, exposureMul: 1.02, envMul: 0.95, turbAdd: 2, rayAdd: 0.35, cloud: 0.35, wet: 0.65, rain: 0, birds: 0.7, flies: 0.6, soft: 1.2 });
const RAIN_SECONDS = 55;

export class Weather {
  id: WeatherId = 'golden';
  /** smoothed modifiers read by the lighting rig */
  readonly mod: WeatherMod = neutralMod();
  wet = 0; rain = 0; birds = 1; flies = 1; soft = 1;
  private tgt: Target = WEATHER.golden;
  private rainT = 0;
  private c = new THREE.Color();
  readonly streaks: RainStreaks;
  /** true while a state change is still easing in */
  settling = false;

  constructor() { this.streaks = new RainStreaks(); this.set('golden', true); }

  get label(): { en: string; ja: string; kelvin: string } { return this.tgt; }
  next(): WeatherId { const i = WEATHER_ORDER.indexOf(this.id); this.set(WEATHER_ORDER[(i + 1) % WEATHER_ORDER.length]); return this.id; }
  set(id: WeatherId, instant = false): void {
    this.id = id; this.rainT = 0; this.tgt = id === 'rain' ? WEATHER.rain : WEATHER[id];
    this.settling = true;
    if (instant) this.snap();
  }
  private snap(): void { this.settling = true; this.ease(1e6, 1e6); }

  /** returns true while the modifiers are still moving (the rig then re-applies) */
  update(dt: number): boolean {
    if (this.id === 'rain') { this.rainT += dt; this.tgt = this.rainT > RAIN_SECONDS ? POST_RAIN : WEATHER.rain; }
    const moved = this.ease(dt, dt);
    sharedUniforms.uWetness.value = this.wet;
    this.streaks.setAmount(this.rain);
    return moved;
  }

  private ease(dt: number, dtSlow: number): boolean {
    const m = this.mod, t = this.tgt, k = 1 - Math.exp(-dt / 2.5), kw = 1 - Math.exp(-dtSlow / (t.wet > this.wet ? 6 : 18)), kr = 1 - Math.exp(-dt / 1.6);
    const L = THREE.MathUtils.lerp;
    let d = 0;
    const f = (a: number, b: number, kk: number): number => { const n = L(a, b, kk); d = Math.max(d, Math.abs(n - b)); return n; };
    m.sunMul = f(m.sunMul, t.sunMul, k); m.sunTintK = f(m.sunTintK, t.sunTintK, k); m.elevAdd = f(m.elevAdd, t.elevAdd, k); m.skyElevAdd = f(m.skyElevAdd, t.skyElevAdd, k);
    m.hemiMul = f(m.hemiMul, t.hemiMul, k); m.hemiTintK = f(m.hemiTintK, t.hemiTintK, k);
    m.fogTintK = f(m.fogTintK, t.fogTintK, k); m.fogMul = f(m.fogMul, t.fogMul, k);
    m.exposureMul = f(m.exposureMul, t.exposureMul, k); m.envMul = f(m.envMul, t.envMul, k); m.turbAdd = f(m.turbAdd, t.turbAdd, k); m.rayAdd = f(m.rayAdd, t.rayAdd, k); m.lampMul = f(m.lampMul, t.lampMul, k); m.cloud = f(m.cloud, t.cloud, k);
    m.sunTint.lerp(this.c.setHex(t.sunTint), k); m.hemiTint.lerp(this.c.setHex(t.hemiTint), k); m.fogTint.lerp(this.c.setHex(t.fogTint), k);
    this.wet = f(this.wet, t.wet, kw); this.rain = f(this.rain, t.rain, kr); this.birds = f(this.birds, t.birds, k); this.flies = f(this.flies, t.flies, k); this.soft = f(this.soft, t.soft, k);
    this.settling = d > 0.002;
    return this.settling;
  }
}

/** instanced rain streaks around the camera, falling in the vertex shader (wind-slanted); no CPU work per streak */
export class RainStreaks {
  readonly mesh: THREE.LineSegments;
  private u = { uCam: { value: new THREE.Vector3() }, uAmt: { value: 0 }, uTime: sharedUniforms.uTime, uWind: sharedUniforms.uWind };
  private n = 2600;
  constructor() {
    const r = mulberry32(777), pos = new Float32Array(this.n * 2 * 3), seed = new Float32Array(this.n * 2 * 4);
    for (let i = 0; i < this.n; i++) for (let e = 0; e < 2; e++) { const o = (i * 2 + e); pos[o * 3 + 1] = e; seed[o * 4] = r(); seed[o * 4 + 1] = r(); seed[o * 4 + 2] = r(); seed[o * 4 + 3] = r(); }
    // both ends of a streak share the same seed; recopy the first end's seed to the second
    for (let i = 0; i < this.n; i++) for (let k = 0; k < 4; k++) seed[(i * 2 + 1) * 4 + k] = seed[(i * 2) * 4 + k];
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, uniforms: this.u,
      vertexShader: `attribute vec4 aSeed; uniform vec3 uCam; uniform float uAmt; uniform float uTime; uniform float uWind; varying float vA;
void main(){
  vec3 box = vec3(30.0, 22.0, 30.0);
  float spd = 13.0 + 5.0 * aSeed.w;
  vec3 p = aSeed.xyz * box;
  p.y -= uTime * spd; p.x += uTime * (1.4 + uWind * 2.0); p.z += uTime * 0.6;
  vec3 c = uCam + vec3(0.0, 5.0, 0.0);
  p = mod(p - c + box * 0.5, box) - box * 0.5;
  vec3 slant = normalize(vec3(0.12 + uWind * 0.12, -1.0, 0.05));
  vec3 w = c + p - slant * position.y * (0.5 + 0.35 * aSeed.w);   // position.y = 0 head, 1 tail
  vec4 mv = viewMatrix * vec4(w, 1.0);
  gl_Position = projectionMatrix * mv;
  float near = smoothstep(0.8, 3.0, length(p)) * (1.0 - smoothstep(11.0, 15.0, length(p)));
  vA = uAmt * near * mix(0.55, 0.12, position.y) * step(aSeed.w, uAmt);
}`,
      fragmentShader: 'varying float vA; void main(){ gl_FragColor = vec4(0.78, 0.84, 0.92, vA); }',
    });
    this.mesh = new THREE.LineSegments(g, m);
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.name = 'rain'; this.mesh.renderOrder = 10;
  }
  setAmount(a: number): void { this.u.uAmt.value = a; this.mesh.visible = a > 0.01; }
  follow(cam: THREE.Vector3): void { this.u.uCam.value.copy(cam); }
  /** quality tier */
  setScale(k: number): void { this.mesh.geometry.setDrawRange(0, Math.max(2, Math.round(this.n * k) * 2)); }
  dispose(): void { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
