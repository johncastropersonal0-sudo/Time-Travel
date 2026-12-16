import { GATE_STATES, SAFE_DEFAULTS, type Atmosphere, type EraDataPack, type GateKeep, type GatePack, type GateState, type Overgrowth, type PropsPack } from './schema';

export interface ValidationResult {
  /** fully merged pack (always structurally valid when `usable`) */
  pack: EraDataPack;
  /** human-readable description of every field that was missing/invalid and replaced */
  issues: string[];
  /** false only when the input is not an object or has no usable id: callers must fall back to the last known-good pack */
  usable: boolean;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/**
 * Validates `raw` against the pack schema and merges it over `base`. Numbers are clamped to sane ranges, strings
 * trimmed, enums checked. Nothing here throws.
 */
export function validatePack(raw: unknown, base: EraDataPack = SAFE_DEFAULTS): ValidationResult {
  const issues: string[] = [];
  if (!isObj(raw)) return { pack: base, issues: ['pack is not an object'], usable: false };
  if (typeof raw.id !== 'string' || !raw.id.trim()) return { pack: base, issues: ['pack has no string id'], usable: false };

  const num = (path: string, v: unknown, d: number, lo: number, hi: number): number => {
    if (typeof v === 'number' && Number.isFinite(v)) { if (v < lo || v > hi) issues.push(`${path} clamped to [${lo}, ${hi}]`); return Math.min(hi, Math.max(lo, v)); }
    if (v !== undefined) issues.push(`${path} is not a finite number`); else issues.push(`${path} missing`);
    return d;
  };
  const str = (path: string, v: unknown, d: string): string => {
    if (typeof v === 'string' && v.trim()) return v.trim();
    issues.push(`${path} missing or empty`); return d;
  };
  const hex = (path: string, v: unknown, d: number): number => num(path, v, d, 0, 0xffffff);
  const bool = (path: string, v: unknown, d: boolean): boolean => { if (typeof v === 'boolean') return v; issues.push(`${path} missing or not boolean`); return d; };
  const pick = <T extends string>(path: string, v: unknown, list: readonly T[], d: T): T => {
    if (typeof v === 'string' && (list as readonly string[]).includes(v)) return v as T;
    issues.push(`${path} must be one of ${list.join('|')}`); return d;
  };
  const sub = (path: string, v: unknown): Record<string, unknown> => { if (isObj(v)) return v; issues.push(`${path} missing`); return {}; };

  const a = sub('atmosphere', raw.atmosphere), ab = base.atmosphere;
  const atmosphere: Atmosphere = {
    sunColor: hex('atmosphere.sunColor', a.sunColor, ab.sunColor), sunIntensity: num('atmosphere.sunIntensity', a.sunIntensity, ab.sunIntensity, 0, 6),
    sunElevation: num('atmosphere.sunElevation', a.sunElevation, ab.sunElevation, 3, 80),
    hemiSky: hex('atmosphere.hemiSky', a.hemiSky, ab.hemiSky), hemiGround: hex('atmosphere.hemiGround', a.hemiGround, ab.hemiGround),
    hemiIntensity: num('atmosphere.hemiIntensity', a.hemiIntensity, ab.hemiIntensity, 0, 3),
    fogColor: hex('atmosphere.fogColor', a.fogColor, ab.fogColor), fogDensity: num('atmosphere.fogDensity', a.fogDensity, ab.fogDensity, 0, 0.05),
    mist: num('atmosphere.mist', a.mist, ab.mist, 0, 4), heightFog: num('atmosphere.heightFog', a.heightFog, ab.heightFog, 0, 1),
    skyTurbidity: num('atmosphere.skyTurbidity', a.skyTurbidity, ab.skyTurbidity, 1, 20), skyRayleigh: num('atmosphere.skyRayleigh', a.skyRayleigh, ab.skyRayleigh, 0, 6),
    exposure: num('atmosphere.exposure', a.exposure, ab.exposure, 0.2, 2), envIntensity: num('atmosphere.envIntensity', a.envIntensity, ab.envIntensity, 0, 3),
    windSway: num('atmosphere.windSway', a.windSway, ab.windSway, 0, 3), aoDefault: bool('atmosphere.aoDefault', a.aoDefault, ab.aoDefault),
    lampColor: hex('atmosphere.lampColor', a.lampColor, ab.lampColor), lampIntensity: num('atmosphere.lampIntensity', a.lampIntensity, ab.lampIntensity, 0, 20),
    glowColor: hex('atmosphere.glowColor', a.glowColor, ab.glowColor),
  };

  const g = sub('gates', raw.gates), gb = base.gates, gs = isObj(g.states) ? g.states : (issues.push('gates.states missing'), {});
  const states = {} as Record<GateState, number>;
  let total = 0;
  for (const k of GATE_STATES) { states[k] = num(`gates.states.${k}`, (gs as Record<string, unknown>)[k], gb.states[k], 0, 1000); total += states[k]; }
  if (total <= 0) { issues.push('gates.states sum to zero; using defaults'); for (const k of GATE_STATES) states[k] = gb.states[k]; }
  const gates: GatePack = {
    keep: pick<GateKeep>('gates.keep', g.keep, ['all', 'every3rd', 'skipSecondOfThree'], gb.keep), states,
    tiltMaxDeg: num('gates.tiltMaxDeg', g.tiltMaxDeg, gb.tiltMaxDeg, 0, 25), sagMeters: num('gates.sagMeters', g.sagMeters, gb.sagMeters, 0, 1),
    offsetMeters: num('gates.offsetMeters', g.offsetMeters, gb.offsetMeters, 0, 2), clearance: num('gates.clearance', g.clearance, gb.clearance, 0.3, 1.5),
  };

  const o = sub('overgrowth', raw.overgrowth), ob = base.overgrowth;
  const overgrowth: Overgrowth = {
    weeds: num('overgrowth.weeds', o.weeds, ob.weeds, 0, 1), ferns: num('overgrowth.ferns', o.ferns, ob.ferns, 0, 1),
    moss: num('overgrowth.moss', o.moss, ob.moss, 0, 1), vines: num('overgrowth.vines', o.vines, ob.vines, 0, 1),
    targetScale: num('overgrowth.targetScale', o.targetScale, ob.targetScale, 0.3, 3), windScale: num('overgrowth.windScale', o.windScale, ob.windScale, 0, 3),
  };

  const p = sub('props', raw.props), pb = base.props;
  const props: PropsPack = {
    family: pick('props.family', p.family, ['modern', 'edo', 'meiji'] as const, pb.family),
    lamps: pick('props.lamps', p.lamps, ['lit', 'dead'] as const, pb.lamps),
    rails: pick('props.rails', p.rails, ['steel', 'wood', 'iron'] as const, pb.rails),
    signs: bool('props.signs', p.signs, pb.signs),
    valley: pick('props.valley', p.valley, ['city', 'rural', 'rail', 'ruins'] as const, pb.valley),
  };

  const rr = Array.isArray(raw.range) && raw.range.length === 2 ? raw.range : null;
  if (!rr) issues.push('range missing');
  const pack: EraDataPack = {
    id: raw.id.trim(),
    anchorYear: num('anchorYear', raw.anchorYear, base.anchorYear, 1, 9999),
    range: [num('range[0]', rr?.[0], base.range[0], 1, 9999), num('range[1]', rr?.[1], base.range[1], 1, 9999)],
    yearLabel: str('yearLabel', raw.yearLabel, base.yearLabel),
    enTitle: str('enTitle', raw.enTitle, base.enTitle), jpTitle: str('jpTitle', raw.jpTitle, base.jpTitle),
    locationLabel: str('locationLabel', raw.locationLabel, base.locationLabel), elevationLabel: str('elevationLabel', raw.elevationLabel, base.elevationLabel),
    enNote: str('enNote', raw.enNote, base.enNote), jpNote: str('jpNote', raw.jpNote, base.jpNote),
    atmosphere, gates, overgrowth, props,
  };
  return { pack, issues, usable: true };
}
