/**
 * Era Data Pack schema. A pack is plain data describing one era: labels, atmosphere, gate condition, overgrowth and
 * prop families. Packs are validated at open time (validator.ts) and merged with SAFE_DEFAULTS, so a broken or partial
 * pack can never leave the scene half-configured.
 */
export type PackId = 'modern' | 'edo' | 'meiji' | 'future' | (string & {});
export type GateState = 'intact' | 'weathered' | 'fractured' | 'tilted' | 'fallen';
export const GATE_STATES: readonly GateState[] = ['intact', 'weathered', 'fractured', 'tilted', 'fallen'];
export type GateKeep = 'all' | 'every3rd' | 'skipSecondOfThree';
export type PropFamily = 'modern' | 'edo' | 'meiji';
export type RailKind = 'steel' | 'wood' | 'iron';
export type ValleyKind = 'city' | 'rural' | 'rail' | 'ruins';

export interface Atmosphere {
  sunColor: number; sunIntensity: number; sunElevation: number;          // degrees above the horizon
  hemiSky: number; hemiGround: number; hemiIntensity: number;
  fogColor: number; fogDensity: number; mist: number;                    // effective density = fogDensity * (1 + mist)
  heightFog: number;                                                     // 0 = plain distance fog, 1 = aerial haze + valley mist that thins with height
  skyTurbidity: number; skyRayleigh: number;
  exposure: number; envIntensity: number;
  windSway: number;                                                      // global wind strength (vegetation sway)
  aoDefault: boolean;                                                    // ambient occlusion state applied when the era commits
  lampColor: number; lampIntensity: number; glowColor: number;           // lantern light / glow tint
}

export interface GatePack {
  /** which Senbon gates exist at all in this era (spacing/density) */
  keep: GateKeep;
  /** relative weights per condition; normalised at use. Anything but intact/weathered is a "broken" gate. */
  states: Record<GateState, number>;
  tiltMaxDeg: number;      // lean of a 'tilted' gate (about one pillar base)
  sagMeters: number;       // how far a leaning/fractured gate sinks into the ground
  offsetMeters: number;    // lateral shove of a broken gate off its original line
  clearance: number;       // collision radius multiplier for broken gates (<1 = more forgiving, no snagging)
}

export interface Overgrowth {
  weeds: number; ferns: number; moss: number; vines: number;             // coverage 0..1 (fraction of the full instance budget)
  targetScale: number;                                                   // final plant scale multiplier
  windScale: number;                                                     // extra sway on the overgrowth layer
}

export interface PropsPack {
  family: PropFamily;
  lamps: 'lit' | 'dead';
  rails: RailKind;
  signs: boolean;
  valley: ValleyKind;
}

export interface EraDataPack {
  id: PackId;
  anchorYear: number; range: [number, number];
  yearLabel: string;
  enTitle: string; jpTitle: string;
  locationLabel: string; elevationLabel: string;
  enNote: string; jpNote: string;
  atmosphere: Atmosphere;
  gates: GatePack;
  overgrowth: Overgrowth;
  props: PropsPack;
}

/** Known-good baseline (the modern era). Every missing/invalid pack field falls back to these values. */
export const SAFE_DEFAULTS: EraDataPack = {
  id: 'modern',
  anchorYear: 2026, range: [2026, 2026],
  yearLabel: '2026',
  enTitle: 'Modern Day', jpTitle: '現代',
  locationLabel: 'Fushimi Inari Taisha', elevationLabel: 'Elevation',
  enNote: 'The shrine as visitors know it today.', jpNote: '現在の伏見稲荷大社。',
  atmosphere: {
    sunColor: 0xffd6a6, sunIntensity: 1.3, sunElevation: 17,
    hemiSky: 0xa4c0a0, hemiGround: 0x4e3e28, hemiIntensity: 0.62,
    fogColor: 0xc2b89c, fogDensity: 0.0034, mist: 0, heightFog: 0,
    skyTurbidity: 8, skyRayleigh: 1.7,
    exposure: 0.72, envIntensity: 0.6,
    windSway: 0.6, aoDefault: true,
    lampColor: 0xffd9a0, lampIntensity: 4, glowColor: 0xffe2b0,
  },
  gates: { keep: 'all', states: { intact: 1, weathered: 0, fractured: 0, tilted: 0, fallen: 0 }, tiltMaxDeg: 0, sagMeters: 0, offsetMeters: 0, clearance: 1 },
  overgrowth: { weeds: 0, ferns: 0, moss: 0, vines: 0, targetScale: 1, windScale: 1 },
  props: { family: 'modern', lamps: 'lit', rails: 'steel', signs: true, valley: 'city' },
};
