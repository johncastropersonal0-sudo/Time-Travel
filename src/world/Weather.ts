import * as THREE from 'three';
import { mulberry32 } from '../core/noise';
import { sharedUniforms } from '../materials/Weathering';

/**
 * Weather and time-of-day cycle (key V), independent of the historical era. Each state is a set of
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
export type WeatherId = 'overcast' | 'morning' | 'golden' | 'sunset' | 'twilight' | 'rain' | 'night' | 'sunbeams' | 'goldenfog' | 'mossruin' | 'dawn' | 'noon' | 'moonlit';
export const WEATHER_ORDER: WeatherId[] = ['overcast', 'dawn', 'morning', 'noon', 'golden', 'sunset', 'twilight', 'moonlit', 'rain', 'sunbeams', 'goldenfog', 'mossruin'];
/** what falls or hangs in the air on top of the light. 'auto' follows the era: Edo has thin mist, Meiji showers, today is clear, 2126 drifts with spores */
export type SkyId = 'auto' | 'clear' | 'mist' | 'rain' | 'snow' | 'drift';
export const SKY_ORDER: SkyId[] = ['auto', 'clear', 'mist', 'rain', 'snow', 'drift'];
export const SKY_LABEL: Record<SkyId, [string, string]> = { auto: ['By era', '時代に合わせる'], clear: ['Clear', '晴れ'], mist: ['Mist', '霧'], rain: ['Rain', '雨'], snow: ['Snow', '雪'], drift: ['Drifting spores', '漂う胞子'] };

export interface WeatherMod {
  sunMul: number; sunTint: THREE.Color; sunTintK: number; elevAdd: number; skyElevAdd: number;
  hemiMul: number; hemiTint: THREE.Color; hemiTintK: number;
  fogTint: THREE.Color; fogTintK: number; fogMul: number;
  exposureMul: number; envMul: number; turbAdd: number; rayAdd: number; lampMul: number;
  /** 0..1 cloud cover of the sky dome (grey, no sun glare) */
  cloud: number;
  /** compass angle of the sun, or of the moon at night (degrees; 158 is the low sun the eras were composed for) */
  azim: number;
  /** 0 day .. 1 full night: moon, stars, cold colours, pools of lantern light */
  dark: number;
  /** colour strength of the finished picture */
  sat: number;
}
type NumKey = Exclude<keyof WeatherMod, 'sunTint' | 'hemiTint' | 'fogTint'>;
const NUM: NumKey[] = ['sunMul', 'sunTintK', 'elevAdd', 'skyElevAdd', 'hemiMul', 'hemiTintK', 'fogTintK', 'fogMul', 'exposureMul', 'envMul', 'turbAdd', 'rayAdd', 'lampMul', 'cloud', 'azim', 'dark', 'sat'];
export const neutralMod = (): WeatherMod => ({
  sunMul: 1, sunTint: new THREE.Color(1, 1, 1), sunTintK: 0, elevAdd: 0, skyElevAdd: 0, hemiMul: 1, hemiTint: new THREE.Color(1, 1, 1), hemiTintK: 0,
  fogTint: new THREE.Color(1, 1, 1), fogTintK: 0, fogMul: 1, exposureMul: 1, envMul: 1, turbAdd: 0, rayAdd: 0, lampMul: 1, cloud: 0, azim: 158, dark: 0, sat: 1,
});

interface Target extends Omit<WeatherMod, 'sunTint' | 'hemiTint' | 'fogTint'> {
  sunTint: number; hemiTint: number; fogTint: number;
  wet: number; rain: number; snow: number; drift: number; birds: number; flies: number; soft: number;
  en: string; ja: string; kelvin: string;
}
const AIR = ['wet', 'rain', 'snow', 'drift', 'birds', 'flies', 'soft'] as const;
const T = (o: Partial<Target> & { en: string; ja: string; kelvin: string }): Target => ({
  sunMul: 1, sunTint: 0xffffff, sunTintK: 0, elevAdd: 0, skyElevAdd: 0, hemiMul: 1, hemiTint: 0xffffff, hemiTintK: 0, fogTint: 0xffffff, fogTintK: 0, fogMul: 1,
  exposureMul: 1, envMul: 1, turbAdd: 0, rayAdd: 0, lampMul: 1, cloud: 0, azim: 158, dark: 0, sat: 1, wet: 0, rain: 0, snow: 0, drift: 0, birds: 1, flies: 1, soft: 1, ...o,
});

export const WEATHER: Record<WeatherId, Target> = {
  dawn: T({ en: 'Dawn', ja: '夜明け', kelvin: '2900 K', sunMul: 0.6, sunTint: 0xff9f84, sunTintK: 0.85, elevAdd: -13, skyElevAdd: -15, hemiMul: 1.0, hemiTint: 0x8a9ad0, hemiTintK: 0.6, fogTint: 0xc9b2c6, fogTintK: 0.6, fogMul: 1.7, exposureMul: 1.15, envMul: 0.75, turbAdd: 1, rayAdd: 0.1, lampMul: 1.6, cloud: 0.1, birds: 1, flies: 0.2, soft: 1.3 }),
  noon: T({ en: 'Noon', ja: '正午', kelvin: '5600 K', sunMul: 1.12, sunTint: 0xfff3df, sunTintK: 0.75, elevAdd: 30, skyElevAdd: 30, hemiMul: 1.15, hemiTint: 0xcfe0ee, hemiTintK: 0.35, fogTint: 0xc9d6da, fogTintK: 0.5, fogMul: 0.95, exposureMul: 0.98, envMul: 1.1, soft: 0.8 }),
  // the moon takes over from the sun: one weak blue light from high up, and the lanterns do the rest
  moonlit: T({ en: 'Night', ja: '夜', kelvin: '4100 K', sunMul: 0.09, sunTint: 0x8fa8e8, sunTintK: 0.95, elevAdd: 24, skyElevAdd: -40, hemiMul: 0.9, hemiTint: 0x2c3a78, hemiTintK: 0.88, fogTint: 0x141c40, fogTintK: 0.94, fogMul: 1.2, exposureMul: 1.5, envMul: 0.38, turbAdd: -2, lampMul: 3.6, cloud: 0.04, azim: 120, dark: 1, soft: 1.6, birds: 0, flies: 0 }),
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

/** the day in hours: which light holds at which hour, and where the sun (at night the moon) stands. Between two rows everything is blended */
const DAY: { h: number; id: WeatherId; az: number }[] = [
  { h: 0, id: 'moonlit', az: 165 }, { h: 4.4, id: 'moonlit', az: 200 }, { h: 5.6, id: 'dawn', az: 40 }, { h: 7.5, id: 'morning', az: 62 }, { h: 12, id: 'noon', az: 109 },
  { h: 16.6, id: 'golden', az: 158 }, { h: 18.2, id: 'sunset', az: 174 }, { h: 19.3, id: 'twilight', az: 186 }, { h: 20.6, id: 'moonlit', az: 120 }, { h: 24, id: 'moonlit', az: 165 },
];
/** what an overlay does to the light below it, at full strength: factors for the first group, shares of a tint, and what falls */
interface Over { sun: number; hemi: number; env: number; fog: number; exposure: number; cloud: number; tint: number; tintK: number; sat: number; wet: number; rain: number; snow: number; drift: number; birds: number; flies: number; soft: number }
const O = (o: Partial<Over>): Over => ({ sun: 1, hemi: 1, env: 1, fog: 1, exposure: 1, cloud: 0, tint: 0xffffff, tintK: 0, sat: 1, wet: 0, rain: 0, snow: 0, drift: 0, birds: 1, flies: 1, soft: 1, ...o });
const OVER: Record<Exclude<SkyId, 'auto' | 'clear'>, Over> = {
  mist: O({ sun: 0.72, fog: 2.1, cloud: 0.3, tint: 0xd8dcd6, tintK: 0.3, sat: 0.94, soft: 1.5, birds: 0.7 }),
  rain: O({ sun: 0.4, hemi: 1.05, env: 0.75, fog: 1.6, exposure: 1.05, cloud: 0.9, tint: 0x8e99a2, tintK: 0.55, sat: 0.9, wet: 0.9, rain: 1, birds: 0.1, flies: 0, soft: 2.2 }),
  snow: O({ sun: 0.55, hemi: 1.15, env: 1, fog: 1.45, cloud: 0.75, tint: 0xd2dae6, tintK: 0.5, sat: 0.86, snow: 1, birds: 0.4, flies: 0, soft: 1.9 }),
  drift: O({ drift: 1, fog: 1.12 }),
};
/** lights that already are a weather of their own; the era's own weather stays out of them */
const OWN: WeatherId[] = ['overcast', 'rain', 'goldenfog', 'mossruin', 'night'];
/** Meiji showers: seconds of a whole round, and from when to when it rains */
const SHOWER = { every: 170, from: 40, to: 105 };

export class Weather {
  id: WeatherId = 'golden';
  /** smoothed modifiers read by the lighting rig */
  readonly mod: WeatherMod = neutralMod();
  wet = 0; rain = 0; snow = 0; drift = 0; birds = 1; flies = 1; soft = 1;
  /** snow lying on the ground (gathers and melts slowly) */
  lying = 0;
  /** hour of the day (0..24) while a clock leads the light; null: one of the fixed lights */
  hour: number | null = null;
  /** hours that pass per second while the clock leads */
  flow = 0;
  sky: SkyId = 'auto';
  /** 'auto' brings each era's own weather; off: 'auto' is the same as clear */
  followEra = true;
  /** share of the ground water that shows on this era (main.ts passes the era in) */
  private era = 0; private mixTo = 0; private mixK = 0;
  private tgt: Target = WEATHER.golden;
  private eff = { ...neutralMod(), wet: 0, rain: 0, snow: 0, drift: 0, birds: 1, flies: 1, soft: 1 };
  private rainT = 0; private showerT = 0;
  private c = new THREE.Color();
  readonly streaks: RainStreaks;
  readonly flakes: SnowFall;
  /** true while a state change is still easing in */
  settling = false;

  constructor() { this.streaks = new RainStreaks(); this.flakes = new SnowFall(); this.set('golden', true); }

  get label(): { en: string; ja: string; kelvin: string } { return this.tgt; }
  next(): WeatherId { const i = WEATHER_ORDER.indexOf(this.id); this.set(WEATHER_ORDER[(i + 1) % WEATHER_ORDER.length]); return this.id; }
  set(id: WeatherId, instant = false): void {
    this.id = id; this.hour = null; this.rainT = 0; this.tgt = WEATHER[id];
    this.settling = true;
    if (instant) this.snap();
  }
  /** let the clock lead: the light of that hour */
  setHour(h: number, instant = false): void { this.hour = ((h % 24) + 24) % 24; this.settling = true; if (instant) this.snap(); }
  setSky(id: SkyId, instant = false): void { this.sky = id; this.showerT = SHOWER.from; this.settling = true; if (instant) this.snap(); }
  /** the era that is showing, or the two that are being blended */
  setEra(from: number, to: number, k: number): void { if (from !== this.era) this.showerT = 0; this.era = from; this.mixTo = to; this.mixK = k; }
  private snap(): void { this.settling = true; this.aim(); this.ease(1e6, 1e6); this.lying = this.snow; this.publish(); }
  private publish(): void { const u = sharedUniforms; u.uWetness.value = this.wet; u.uRain.value = this.rain; u.uSnow.value = this.lying; this.streaks.setAmount(this.rain, this.mod.dark); this.flakes.setAmount(this.snow, this.mod.dark); }

  /** returns true while the modifiers are still moving (the rig then re-applies) */
  update(dt: number): boolean {
    if (this.id === 'rain' && this.hour === null) { this.rainT += dt; this.tgt = this.rainT > RAIN_SECONDS ? POST_RAIN : WEATHER.rain; }
    if (this.hour !== null && this.flow > 0) this.hour = (this.hour + this.flow * dt) % 24;
    this.showerT = (this.showerT + dt) % SHOWER.every;
    this.aim();
    const moved = this.ease(dt, dt);
    this.lying += Math.max(-dt / 14, Math.min(dt / 22, this.snow - this.lying));
    this.publish();
    return moved;
  }

  /** strength of the era's own weather, 0..1 */
  private own(era: number, id: keyof typeof OVER): number {
    if (id === 'mist') return era === 1 ? 0.3 : 0;
    if (id === 'rain') { const t = this.showerT; return era === 2 && t > SHOWER.from && t < SHOWER.to ? 0.72 : 0; }
    return id === 'drift' && era === 3 ? 1 : 0;
  }

  /** where the modifiers are heading: the fixed light or the light of the hour, then what is in the air on top of it */
  private aim(): void {
    const e = this.eff;
    if (this.hour === null) { this.copy(this.tgt, this.tgt, 0); }
    else {
      let i = 1; while (DAY[i].h < this.hour) i++;
      const a = DAY[i - 1], b = DAY[i], k = (this.hour - a.h) / (b.h - a.h), near = k < 0.5 ? a : b;
      this.copy(WEATHER[a.id], WEATHER[b.id], k * k * (3 - 2 * k)); e.azim = a.az + (b.az - a.az) * k;
      this.id = near.id; this.tgt = WEATHER[near.id];
    }
    const auto = this.sky === 'auto', free = !OWN.includes(this.id) || this.hour !== null;
    if (auto ? !(this.followEra && free) : this.sky === 'clear') return;
    for (const id in OVER) {
      const k = id as keyof typeof OVER, w = auto ? this.own(this.era, k) * (1 - this.mixK) + this.own(this.mixTo, k) * this.mixK : k === this.sky ? 1 : 0;
      if (w <= 0) continue;
      const o = OVER[k], m = (v: number): number => 1 + (v - 1) * w;
      e.sunMul *= m(o.sun); e.hemiMul *= m(o.hemi); e.envMul *= m(o.env); e.fogMul *= m(o.fog); e.exposureMul *= m(o.exposure); e.sat *= m(o.sat);
      e.cloud = Math.max(e.cloud, o.cloud * w); e.rayAdd *= 1 - o.cloud * w;
      const tk = o.tintK * w * (1 - 0.8 * e.dark); e.fogTint.lerp(this.c.setHex(o.tint), tk); e.fogTintK += (1 - e.fogTintK) * tk;
      e.wet = Math.max(e.wet, o.wet * w); e.rain = Math.max(e.rain, o.rain * w); e.snow = Math.max(e.snow, o.snow * w); e.drift = Math.max(e.drift, o.drift * w);
      e.birds *= m(o.birds); e.flies *= m(o.flies); e.soft *= m(o.soft);
    }
  }
  private copy(a: Target, b: Target, k: number): void {
    const e = this.eff;
    for (const n of NUM) e[n] = a[n] + (b[n] - a[n]) * k;
    for (const n of AIR) e[n] = a[n] + (b[n] - a[n]) * k;
    e.sunTint.setHex(a.sunTint); e.hemiTint.setHex(a.hemiTint); e.fogTint.setHex(a.fogTint);
    if (k > 0) { e.sunTint.lerp(this.c.setHex(b.sunTint), k); e.hemiTint.lerp(this.c.setHex(b.hemiTint), k); e.fogTint.lerp(this.c.setHex(b.fogTint), k); }
  }

  private ease(dt: number, dtSlow: number): boolean {
    const m = this.mod, t = this.eff, k = 1 - Math.exp(-dt / 2.5), kw = 1 - Math.exp(-dtSlow / (t.wet > this.wet ? 6 : 18)), kr = 1 - Math.exp(-dt / 1.6);
    let d = 0;
    for (const n of NUM) { const v = m[n] + (t[n] - m[n]) * k; m[n] = v; d = Math.max(d, Math.abs(v - t[n])); }
    m.sunTint.lerp(t.sunTint, k); m.hemiTint.lerp(t.hemiTint, k); m.fogTint.lerp(t.fogTint, k);
    for (const n of AIR) { const v = this[n] + (t[n] - this[n]) * (n === 'wet' ? kw : n === 'rain' || n === 'snow' ? kr : k); this[n] = v; if (n !== 'wet') d = Math.max(d, Math.abs(v - t[n])); }
    this.settling = d > 0.002;
    return this.settling;
  }
}

/** snowflakes around the camera: one point cloud that falls and sways in the vertex shader, like the rain */
export class SnowFall {
  readonly points: THREE.Points;
  private u = { uCam: { value: new THREE.Vector3() }, uAmt: { value: 0 }, uLight: { value: 1 }, uPx: { value: 900 }, uTime: sharedUniforms.uTime, uWind: sharedUniforms.uWind };
  private n = 2600;
  constructor() {
    const r = mulberry32(778), seed = new Float32Array(this.n * 4); for (let i = 0; i < seed.length; i++) seed[i] = r();
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.n * 3), 3)); g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, fog: false, uniforms: this.u,
      vertexShader: `attribute vec4 aSeed; uniform vec3 uCam; uniform float uAmt, uTime, uWind, uPx; varying float vA;
void main(){
  vec3 box = vec3(26.0, 16.0, 26.0), p = aSeed.xyz * box;
  p.y -= uTime * (0.8 + 0.7 * aSeed.w); p.x += uTime * uWind * 0.9 + sin(uTime * 0.7 + aSeed.w * 40.0) * 0.5; p.z += cos(uTime * 0.6 + aSeed.x * 40.0) * 0.5;
  vec3 c = uCam + vec3(0.0, 2.5, 0.0); p = mod(p - c + box * 0.5, box) - box * 0.5;
  vec4 mv = viewMatrix * vec4(c + p, 1.0); gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(uPx * (0.014 + 0.016 * aSeed.z) / max(0.1, -mv.z), 1.2, 14.0);
  float r = length(p); vA = smoothstep(0.5, 1.6, r) * (1.0 - smoothstep(9.0, 13.0, r)) * step(aSeed.w, uAmt) * 0.85;
}`,
      fragmentShader: 'uniform float uLight; varying float vA; void main(){ float a = smoothstep(0.5, 0.15, length(gl_PointCoord - 0.5)) * vA; if (a < 0.01) discard; gl_FragColor = vec4(vec3(0.9, 0.94, 1.0) * uLight, a); }',
    }));
    this.points.frustumCulled = false; this.points.visible = false; this.points.name = 'snow'; this.points.renderOrder = 10;
  }
  setAmount(a: number, dark: number): void { this.u.uAmt.value = a; this.u.uLight.value = 1 - 0.72 * dark; this.points.visible = a > 0.01; }
  follow(cam: THREE.Vector3, height: number): void { this.u.uCam.value.copy(cam); this.u.uPx.value = height; }
  setScale(k: number): void { this.points.geometry.setDrawRange(0, Math.max(1, Math.round(this.n * k))); }
}

/** instanced rain streaks around the camera, falling in the vertex shader (wind-slanted); no CPU work per streak */
export class RainStreaks {
  readonly mesh: THREE.LineSegments;
  private u = { uCam: { value: new THREE.Vector3() }, uAmt: { value: 0 }, uLight: { value: 1 }, uTime: sharedUniforms.uTime, uWind: sharedUniforms.uWind };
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
      fragmentShader: 'uniform float uLight; varying float vA; void main(){ gl_FragColor = vec4(vec3(0.78, 0.84, 0.92) * uLight, vA); }',
    });
    this.mesh = new THREE.LineSegments(g, m);
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.name = 'rain'; this.mesh.renderOrder = 10;
  }
  setAmount(a: number, dark = 0): void { this.u.uAmt.value = a; this.u.uLight.value = 1 - 0.75 * dark; this.mesh.visible = a > 0.01; }
  follow(cam: THREE.Vector3): void { this.u.uCam.value.copy(cam); }
  /** quality tier */
  setScale(k: number): void { this.mesh.geometry.setDrawRange(0, Math.max(2, Math.round(this.n * k) * 2)); }
  dispose(): void { this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); }
}
