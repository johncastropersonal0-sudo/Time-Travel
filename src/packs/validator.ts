import {
  CLUE_PROPS, ENDING_MEMORIES, GATE_KEEPS, GATE_ODDS, HELP_STEPS, LANDMARK_IDS, MOODS, MOTE_KINDS, PLUME_KINDS, PROP_FAMILIES, PUZZLE_KINDS, RAIL_KINDS, solveSluice, SAFE_BUILD, SAFE_DEFAULTS, TRAIN_KINDS, VALLEY_KINDS,
  type CluePack, type EraDataPack, type JourneyPack, type NamePack, type HomePack, type LandmarkId, type MachinePack, type Place, type PuzzlePack, type Say, type SkylineLayer, type StagePack, type Text,
} from './schema';

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Reads typed fields out of unknown data. Every field that is missing or wrong is replaced by the given default and reported; nothing throws. */
class Reader {
  readonly issues: string[] = [];
  num(path: string, v: unknown, d: number, lo: number, hi: number): number {
    if (typeof v === 'number' && Number.isFinite(v)) { if (v < lo || v > hi) this.issues.push(`${path} clamped to [${lo}, ${hi}]`); return Math.min(hi, Math.max(lo, v)); }
    this.issues.push(v === undefined ? `${path} missing` : `${path} is not a finite number`);
    return d;
  }
  hex(path: string, v: unknown, d: number): number { return this.num(path, v, d, 0, 0xffffff); }
  str(path: string, v: unknown, d: string): string { if (typeof v === 'string' && v.trim()) return v.trim(); this.issues.push(`${path} missing or empty`); return d; }
  bool(path: string, v: unknown, d: boolean): boolean { if (typeof v === 'boolean') return v; this.issues.push(`${path} missing or not boolean`); return d; }
  pick<T extends string>(path: string, v: unknown, list: readonly T[], d: T): T {
    if (typeof v === 'string' && (list as readonly string[]).includes(v)) return v as T;
    this.issues.push(`${path} must be one of ${list.join('|')}`); return d;
  }
  sub(path: string, v: unknown): Obj { if (isObj(v)) return v; this.issues.push(`${path} missing`); return {}; }
  list(path: string, v: unknown): unknown[] { if (Array.isArray(v)) return v; this.issues.push(`${path} is not a list`); return []; }
  text(path: string, v: unknown, d: Text = { en: '', ja: '' }): Text { const t = this.sub(path, v); return { en: this.str(`${path}.en`, t.en, d.en), ja: this.str(`${path}.ja`, t.ja, d.ja) }; }
}

export interface ValidationResult {
  /** fully merged pack (always structurally valid when `usable`) */
  pack: EraDataPack;
  /** human-readable description of every field that was missing/invalid and replaced */
  issues: string[];
  /** false only when the input is not an object or has no usable id: callers must fall back to the last known-good pack */
  usable: boolean;
}

/** Validates `raw` against the era-pack schema and merges it over `base`. */
export function validatePack(raw: unknown, base: EraDataPack = SAFE_DEFAULTS): ValidationResult {
  if (!isObj(raw)) return { pack: base, issues: ['pack is not an object'], usable: false };
  if (typeof raw.id !== 'string' || !raw.id.trim()) return { pack: base, issues: ['pack has no string id'], usable: false };
  const r = new Reader();

  const a = r.sub('atmosphere', raw.atmosphere), ab = base.atmosphere;
  const hexA = (k: keyof typeof ab): number => r.hex(`atmosphere.${k}`, a[k], ab[k] as number), numA = (k: keyof typeof ab, lo: number, hi: number): number => r.num(`atmosphere.${k}`, a[k], ab[k] as number, lo, hi);
  const g = r.sub('gates', raw.gates), o = r.sub('overgrowth', raw.overgrowth), ob = base.overgrowth, p = r.sub('props', raw.props), pb = base.props;
  const bd = r.sub('backdrop', raw.backdrop), bb = base.backdrop, hz = r.sub('backdrop.haze', bd.haze);
  const layer = (k: 'far' | 'near'): SkylineLayer => {
    const l = r.sub(`backdrop.${k}`, bd[k]), d = bb[k], at = `backdrop.${k}`;
    return { texture: r.str(`${at}.texture`, l.texture, d.texture), distance: r.num(`${at}.distance`, l.distance, d.distance, 200, 3000), height: r.num(`${at}.height`, l.height, d.height, 10, 600),
      parallax: r.num(`${at}.parallax`, l.parallax, d.parallax, 0, 1), tint: r.hex(`${at}.tint`, l.tint, d.tint), opacity: r.num(`${at}.opacity`, l.opacity, d.opacity, 0, 1) };
  };
  const m = r.sub('ambience', raw.ambience), mb = base.ambience, lv = r.sub('ambience.leaves', m.leaves), mo = r.sub('ambience.motes', m.motes), pl = r.sub('ambience.plumes', m.plumes), li = r.sub('ambience.lights', m.lights), fl = r.sub('ambience.flicker', m.flicker);
  const lc = r.list('ambience.leaves.colors', lv.colors);
  const n = r.sub('notes', raw.notes), notes = {} as Record<LandmarkId, Text>;
  for (const id of LANDMARK_IDS) notes[id] = r.text(`notes.${id}`, n[id], base.notes[id]);
  for (const k of Object.keys(n)) if (!(LANDMARK_IDS as readonly string[]).includes(k)) r.issues.push(`notes.${k} is not a landmark`);
  const rr = Array.isArray(raw.range) && raw.range.length === 2 ? raw.range : null;
  if (!rr) r.issues.push('range missing');

  const pack: EraDataPack = {
    id: raw.id.trim(),
    anchorYear: r.num('anchorYear', raw.anchorYear, base.anchorYear, 1, 9999),
    range: [r.num('range[0]', rr?.[0], base.range[0], 1, 9999), r.num('range[1]', rr?.[1], base.range[1], 1, 9999)],
    yearLabel: r.str('yearLabel', raw.yearLabel, base.yearLabel),
    enTitle: r.str('enTitle', raw.enTitle, base.enTitle), jpTitle: r.str('jpTitle', raw.jpTitle, base.jpTitle),
    locationLabel: r.str('locationLabel', raw.locationLabel, base.locationLabel), elevationLabel: r.str('elevationLabel', raw.elevationLabel, base.elevationLabel),
    enNote: r.str('enNote', raw.enNote, base.enNote), jpNote: r.str('jpNote', raw.jpNote, base.jpNote),
    atmosphere: {
      sunColor: hexA('sunColor'), sunIntensity: numA('sunIntensity', 0, 6), sunElevation: numA('sunElevation', 3, 80),
      hemiSky: hexA('hemiSky'), hemiGround: hexA('hemiGround'), hemiIntensity: numA('hemiIntensity', 0, 3),
      fogColor: hexA('fogColor'), fogDensity: numA('fogDensity', 0, 0.05), mist: numA('mist', 0, 4), heightFog: numA('heightFog', 0, 1),
      skyTurbidity: numA('skyTurbidity', 1, 20), skyRayleigh: numA('skyRayleigh', 0, 6), exposure: numA('exposure', 0.2, 2), envIntensity: numA('envIntensity', 0, 3),
      windSway: numA('windSway', 0, 3), aoDefault: r.bool('atmosphere.aoDefault', a.aoDefault, ab.aoDefault),
      lampColor: hexA('lampColor'), lampIntensity: numA('lampIntensity', 0, 20), glowColor: hexA('glowColor'),
    },
    gates: { keep: r.pick('gates.keep', g.keep, GATE_KEEPS, base.gates.keep), ruined: r.bool('gates.ruined', g.ruined, base.gates.ruined) },
    overgrowth: {
      weeds: r.num('overgrowth.weeds', o.weeds, ob.weeds, 0, 1), ferns: r.num('overgrowth.ferns', o.ferns, ob.ferns, 0, 1),
      moss: r.num('overgrowth.moss', o.moss, ob.moss, 0, 1), vines: r.num('overgrowth.vines', o.vines, ob.vines, 0, 1), gateVines: r.num('overgrowth.gateVines', o.gateVines, ob.gateVines, 0, 1),
      targetScale: r.num('overgrowth.targetScale', o.targetScale, ob.targetScale, 0.3, 3), windScale: r.num('overgrowth.windScale', o.windScale, ob.windScale, 0, 3),
    },
    props: {
      family: r.pick('props.family', p.family, PROP_FAMILIES, pb.family), lamps: r.pick('props.lamps', p.lamps, ['lit', 'dead'] as const, pb.lamps),
      rails: r.pick('props.rails', p.rails, RAIL_KINDS, pb.rails), signs: r.bool('props.signs', p.signs, pb.signs), valley: r.pick('props.valley', p.valley, VALLEY_KINDS, pb.valley),
    },
    decay: r.num('decay', raw.decay, base.decay, 0, 1),
    backdrop: { far: layer('far'), near: layer('near'), haze: { color: r.hex('backdrop.haze.color', hz.color, bb.haze.color), amount: r.num('backdrop.haze.amount', hz.amount, bb.haze.amount, 0, 1) } },
    ambience: {
      leaves: { amount: r.num('ambience.leaves.amount', lv.amount, mb.leaves.amount, 0, 1), scale: r.num('ambience.leaves.scale', lv.scale, mb.leaves.scale, 0.2, 2),
        colors: [0, 1, 2, 3].map((i) => r.hex(`ambience.leaves.colors[${i}]`, lc[i], mb.leaves.colors[i])) as [number, number, number, number] },
      motes: { kind: r.pick('ambience.motes.kind', mo.kind, MOTE_KINDS, mb.motes.kind), day: r.num('ambience.motes.day', mo.day, mb.motes.day, 0, 1), night: r.num('ambience.motes.night', mo.night, mb.motes.night, 0, 1) },
      plumes: { kind: r.pick('ambience.plumes.kind', pl.kind, PLUME_KINDS, mb.plumes.kind), amount: r.num('ambience.plumes.amount', pl.amount, mb.plumes.amount, 0, 1), color: r.hex('ambience.plumes.color', pl.color, mb.plumes.color) },
      train: r.pick('ambience.train', m.train, TRAIN_KINDS, mb.train),
      lights: { amount: r.num('ambience.lights.amount', li.amount, mb.lights.amount, 0, 1), color: r.hex('ambience.lights.color', li.color, mb.lights.color), beacon: r.bool('ambience.lights.beacon', li.beacon, mb.lights.beacon) },
      flicker: { depth: r.num('ambience.flicker.depth', fl.depth, mb.flicker.depth, 0, 0.8), speed: r.num('ambience.flicker.speed', fl.speed, mb.flicker.speed, 0.1, 20) },
      sway: r.num('ambience.sway', m.sway, mb.sway, 0, 2),
    },
    notes,
  };
  return { pack, issues: r.issues, usable: true };
}

/**
 * Validates the journey. Cosmetic problems are repaired and reported; a stage that could not be played (no such era, a puzzle without an
 * answer, a `next` that leads nowhere) makes the whole journey unusable, and the game then simply runs without stages.
 */
export function validateJourney(raw: unknown, eraIds: readonly string[]): { pack: JourneyPack | null; issues: string[] } {
  if (!isObj(raw)) return { pack: null, issues: ['journey is not an object'] };
  const r = new Reader(), broken: string[] = [], b = r.sub('gateBuild', raw.gateBuild), B = SAFE_BUILD;
  const place = (at: string, v: unknown): Place => {
    const o = r.sub(at, v);
    if (!(LANDMARK_IDS as readonly unknown[]).includes(o.landmark)) broken.push(`${at}.landmark "${String(o.landmark)}" does not exist`);
    return { landmark: o.landmark as LandmarkId, along: r.num(`${at}.along`, o.along, 0, -200, 300), side: r.num(`${at}.side`, o.side, 0, -40, 40) };
  };
  /** a missing step repeats where to look */
  const help = (at: string, v: unknown, where: unknown): Text[] => { const l = r.list(at, v); return Array.from({ length: HELP_STEPS }, (_, i) => r.text(`${at}[${i}]`, l[i] ?? where)); };
  const say = (at: string, v: unknown): Say[] => r.list(at, v).map((x, i) => ({ ...r.text(`${at}[${i}]`, x), mood: r.pick(`${at}[${i}].mood`, (isObj(x) ? x : {}).mood, MOODS, 'calm'), you: isObj(x) && x.you === true, mom: isObj(x) && x.mom === true }));
  const ids = new Set<string>();
  const id = (at: string, v: unknown): string => { const s = r.str(`${at}.id`, v, at); if (ids.has(s)) broken.push(`${at}.id "${s}" is used twice`); ids.add(s); return s; };
  const puzzle = (at: string, v: unknown, clues: number): PuzzlePack => {
    const o = r.sub(at, v), kind = r.pick(`${at}.kind`, o.kind, PUZZLE_KINDS, 'pull');
    if (kind !== o.kind) broken.push(`${at}.kind is unknown`);
    if (kind === 'pull') return { kind };
    if (kind === 'tiles') {
      const turns = r.num(`${at}.turns`, o.turns, 4, 2, 8), idx = (k: 'answer' | 'start'): number[] => r.list(`${at}.${k}`, o[k]).map(Number), answer = idx('answer'), start = idx('start');
      const bad = (l: number[]): boolean => l.some((i) => !Number.isInteger(i) || i < 0 || i >= turns);
      if (!answer.length || bad(answer) || start.length !== answer.length || bad(start)) broken.push(`${at}.start and answer do not fit ${turns} turns`);
      else if (start.every((s, i) => s === answer[i])) broken.push(`${at} starts solved`);
      return { kind, turns, start, answer };
    }
    if (kind === 'restore') {
      const pieces = r.list(`${at}.pieces`, o.pieces).map((t, i) => r.text(`${at}.pieces[${i}]`, t)), answer = r.list(`${at}.answer`, o.answer).map(Number);
      if (pieces.length < 2 || pieces.length > 6 || answer.length !== pieces.length || [...answer].sort().some((v, i) => v !== i)) broken.push(`${at} needs 2 to 6 pieces, each with its own place`);
      else if (answer.every((v, i) => v === i)) r.issues.push(`${at}: piece i belongs to place i; list the pieces in another order than the places`);
      return { kind, pieces, answer };
    }
    if (kind === 'telegraph') {
      const pattern = r.list(`${at}.pattern`, o.pattern).map(Number);
      if (pattern.length < 4 || pattern.length > 10 || pattern.some((v) => v !== 0 && v !== 1) || !pattern.includes(0) || !pattern.includes(1)) broken.push(`${at}.pattern needs 4 to 10 taps, short (0) and long (1) both`);
      return { kind, pattern };
    }
    if (kind === 'gate') {
      const rounds = r.list(`${at}.rounds`, o.rounds).map(Number), name = r.text(`${at}.name`, o.name);
      if (rounds.length < 3 || rounds.length > 8 || rounds.some((v) => !Number.isInteger(v) || v < 0 || v > GATE_ODDS) || !rounds.includes(0) || rounds.every((v) => v === 0)) broken.push(`${at}.rounds needs 3 to 8 views, some with nothing wrong (0) and some with one of the ${GATE_ODDS} odd things`);
      return { kind, rounds, name };
    }
    if (kind === 'sluice') {
      const links = r.list(`${at}.links`, o.links).map((l, i) => r.list(`${at}.links[${i}]`, l).map(Number)), start = r.list(`${at}.start`, o.start).map(Number), n = start.length;
      if (n < 2 || n > 8 || links.length !== n || start.some((v) => v !== 0 && v !== 1) || links.some((l) => !l.length || l.some((g) => !Number.isInteger(g) || g < 0 || g >= n))) broken.push(`${at} needs 2 to 8 gates with a lever each, which flip gates that exist`);
      else { const s = solveSluice(links, start); if (!s) broken.push(`${at} cannot be solved`); else if (s.length < 3) broken.push(`${at} is solved with ${s.length} pulls: too easy`); }
      return { kind, links, start };
    }
    const options = r.list(`${at}.options`, o.options).map(String);
    if (options.length < 2) broken.push(`${at} needs at least two options`);
    if (kind === 'parts') { if (options.length !== clues) broken.push(`${at} has ${options.length} sockets for ${clues} clues`); return { kind, options }; }
    const idx = (k: 'answer' | 'start'): number[] => r.list(`${at}.${k}`, o[k]).map(Number), answer = idx('answer');
    const bad = (l: number[]): boolean => l.some((i) => !Number.isInteger(i) || i < 0 || i >= options.length);
    if (!answer.length || bad(answer)) broken.push(`${at}.answer does not match its options`);
    if (kind === 'sequence') return { kind, options, answer };
    const start = idx('start');
    if (start.length !== answer.length || bad(start)) broken.push(`${at}.start does not match its answer`);
    if (start.every((s, i) => s === answer[i])) broken.push(`${at} starts solved`);
    return { kind, options, prefix: typeof o.prefix === 'string' ? o.prefix : '', start, answer };
  };
  const stages: StagePack[] = r.list('stages', raw.stages).map((v, i) => {
    const at = `stages[${i}]`, s = r.sub(at, v), era = r.str(`${at}.era`, s.era, '');
    if (!eraIds.includes(era)) broken.push(`${at}.era "${era}" does not exist`);
    const clues: CluePack[] = r.list(`${at}.clues`, s.clues).map((cv, k) => {
      const ca = `${at}.clues[${k}]`, c = r.sub(ca, cv);
      return { id: id(ca, c.id), prop: r.pick(`${ca}.prop`, c.prop, CLUE_PROPS, 'ema'), place: place(`${ca}.place`, c.place), title: r.text(`${ca}.title`, c.title), text: r.text(`${ca}.text`, c.text), hint: r.text(`${ca}.hint`, c.hint), help: help(`${ca}.help`, c.help, c.hint), mark: r.str(`${ca}.mark`, c.mark, '?') };
    });
    const ma = `${at}.machine`, mr = r.sub(ma, s.machine);
    const machine: MachinePack = { id: id(ma, mr.id), place: place(`${ma}.place`, mr.place), title: r.text(`${ma}.title`, mr.title), text: r.text(`${ma}.text`, mr.text), hint: r.text(`${ma}.hint`, mr.hint), help: help(`${ma}.help`, mr.help, mr.hint), puzzle: puzzle(`${ma}.puzzle`, mr.puzzle, clues.length) };
    return { id: id(at, s.id), era, title: r.text(`${at}.title`, s.title), intro: r.text(`${at}.intro`, s.intro), checkpoint: place(`${at}.checkpoint`, s.checkpoint), clues, machine, solved: r.text(`${at}.solved`, s.solved), memory: say(`${at}.memory`, s.memory), next: r.str(`${at}.next`, s.next, '') };
  });
  if (!stages.length) broken.push('no stages');
  else {                                                                  // following `next` from the first stage has to visit every stage and come back
    const seen = new Set<string>(); let cur: StagePack | undefined = stages[0];
    while (cur && !seen.has(cur.id)) { seen.add(cur.id); const nx: string = cur.next; cur = stages.find((s) => s.id === nx); if (!cur) broken.push(`next "${nx}" does not exist`); }
    for (const s of stages) if (!seen.has(s.id)) broken.push(`stage "${s.id}" is never reached`);
  }
  const num = (k: keyof typeof B, lo: number, hi: number): number => r.num(`gateBuild.${k}`, b[k], B[k], lo, hi);
  const gateBuild = { seconds: num('seconds', 1, 20), duration: num('duration', 0.05, 0.6), spread: num('spread', 0, 0.8), spreadMeters: num('spreadMeters', 10, 2000), jitter: num('jitter', 0, 0.3), effectMeters: num('effectMeters', 0, 120) };
  const end = gateBuild.duration + gateBuild.spread + gateBuild.jitter;
  if (end > 0.98) { r.issues.push(`gateBuild: the last gate would not be finished in time (${end.toFixed(2)}); spread shortened`); gateBuild.spread = Math.max(0, 0.98 - gateBuild.duration - gateBuild.jitter); }
  const f = r.sub('finale', raw.finale), gu = r.sub('guardian', raw.guardian), op = r.sub('guardian.opening', gu.opening);
  const guardian = { opening: { dark: say('guardian.opening.dark', op.dark), lying: say('guardian.opening.lying', op.lying), risen: say('guardian.opening.risen', op.risen) }, back: say('guardian.back', gu.back), wrong: say('guardian.wrong', gu.wrong) };
  const en = r.sub('ending', raw.ending), memories = r.list('ending.memories', en.memories).map((m, i) => r.text(`ending.memories[${i}]`, m));
  if (memories.length !== ENDING_MEMORIES) broken.push(`ending.memories needs exactly ${ENDING_MEMORIES} lines (one for each memory)`);
  const ending = {
    wake: say('ending.wake', en.wake), mom: say('ending.mom', en.mom), write: r.text('ending.write', en.write), title: r.text('ending.title', en.title), closing: r.text('ending.closing', en.closing), memories,
    credits: r.list('ending.credits', en.credits).map((m, i) => r.text(`ending.credits[${i}]`, m)), walk: r.text('ending.walk', en.walk), again: r.text('ending.again', en.again),
  };
  const nm = r.sub('name', raw.name), nb = r.sub('name.box', nm.box), ne = r.sub('name.errors', nm.errors);
  const name: NamePack = {
    key: r.str('name.key', nm.key, 'fushimi.name'), maxLength: Math.round(r.num('name.maxLength', nm.maxLength, 16, 4, 32)), fallback: r.text('name.fallback', nm.fallback), mark: r.str('name.mark', nm.mark, '光'),
    box: { title: r.text('name.box.title', nb.title), placeholder: r.text('name.box.placeholder', nb.placeholder), ok: r.text('name.box.ok', nb.ok), skip: r.text('name.box.skip', nb.skip), privacy: r.text('name.box.privacy', nb.privacy) },
    errors: { empty: r.text('name.errors.empty', ne.empty), long: r.text('name.errors.long', ne.long) }, slip: say('name.slip', nm.slip), none: say('name.none', nm.none),
  };
  const hm = r.sub('home', raw.home), home: HomePack = { spots: r.list('home.spots', hm.spots).map((s, i) => { const o = r.sub(`home.spots[${i}]`, s), t = { id: r.str(`home.spots[${i}].id`, o.id, ''), title: r.text(`home.spots[${i}].title`, o.title), text: r.text(`home.spots[${i}].text`, o.text) }; if (!t.id || !t.title.en || !t.title.ja || !t.text.en || !t.text.ja) broken.push(`home.spots[${i}] needs an id and a title and text in English and Japanese`); return t; }) };
  const pack: JourneyPack = { id: r.str('id', raw.id, 'journey'), gateBuild, guardian, stages, finale: { title: r.text('finale.title', f.title), text: r.text('finale.text', f.text) }, ending, name, home };
  return { pack: broken.length ? null : pack, issues: [...broken, ...r.issues] };
}
