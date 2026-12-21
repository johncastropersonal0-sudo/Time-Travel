/**
 * Data-pack schema. Two kinds of pack drive the game, both plain data:
 *  - EraDataPack (modern / edo / meiji / future .pack.ts): how one era looks, moves and reads.
 *  - JourneyPack (journey.pack.ts): the stages in order, their clues and machines, and how gates are built between eras.
 * Packs are validated when opened (validator.ts) and merged with SAFE_DEFAULTS, so a broken or partial pack can never leave the
 * scene half-configured. `npm run test:packs` checks every built-in pack and every reference in it.
 */
export type PackId = 'modern' | 'edo' | 'meiji' | 'future' | (string & {});
export interface Text { en: string; ja: string }

/** places on the mountain that packs may refer to (built in World.ts) */
export const LANDMARK_IDS = ['entrance', 'romon', 'honden', 'senbon', 'okusha', 'yotsutsuji', 'summit', 'koi', 'lookout'] as const;
export type LandmarkId = (typeof LANDMARK_IDS)[number];

// ====================== era pack ======================
export const GATE_KEEPS = ['all', 'every3rd', 'skipSecondOfThree'] as const;
export type GateKeep = (typeof GATE_KEEPS)[number];
export const PROP_FAMILIES = ['modern', 'edo', 'meiji'] as const;
export const RAIL_KINDS = ['steel', 'wood', 'iron'] as const;
export const VALLEY_KINDS = ['city', 'rural', 'rail', 'ruins'] as const;
export const MOTE_KINDS = ['none', 'dust', 'fireflies', 'ash', 'spores'] as const;
export type MoteKind = (typeof MOTE_KINDS)[number];
export const PLUME_KINDS = ['none', 'hearth', 'chimney', 'mist'] as const;
export type PlumeKind = (typeof PLUME_KINDS)[number];
export const TRAIN_KINDS = ['none', 'electric', 'steam'] as const;
export type TrainKind = (typeof TRAIN_KINDS)[number];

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
  /** which gates stand at all in this era (a gate count change between two eras is animated, see JourneyPack.gateBuild) */
  keep: GateKeep;
  /** gates stand in the ruined poses of src/data/gates.json */
  ruined: boolean;
}

export interface Overgrowth {
  weeds: number; ferns: number; moss: number; vines: number;             // coverage 0..1 (fraction of the full instance budget)
  targetScale: number;                                                   // final plant scale multiplier
  /** how much of the vines and blossoms (0..1) the gate posts and beams get, on top of `vines` (lanterns and stair edges keep their full share) */
  gateVines: number;
  windScale: number;                                                     // extra sway on the overgrowth layer
}

export interface PropsPack {
  family: (typeof PROP_FAMILIES)[number];
  lamps: 'lit' | 'dead';
  rails: (typeof RAIL_KINDS)[number];
  signs: boolean;
  valley: (typeof VALLEY_KINDS)[number];
}

/** one painted skyline ring around the valley; opacity 0 switches it off */
export interface SkylineLayer { texture: string; distance: number; height: number; parallax: number; tint: number; opacity: number }
export interface BackdropPack { far: SkylineLayer; near: SkylineLayer; haze: { color: number; amount: number } }

/** everything that moves by itself while the era is showing; nothing here costs anything while another era is showing */
export interface AmbiencePack {
  leaves: { amount: number; scale: number; colors: [number, number, number, number] };
  motes: { kind: MoteKind; day: number; night: number };                 // specks in the air around the player, share of the budget by day / after dark
  plumes: { kind: PlumeKind; amount: number; color: number };            // smoke, steam or mist rising from the valley
  train: TrainKind;                                                      // on the valley line
  lights: { amount: number; color: number; beacon: boolean };            // windows in the valley after dark; red beacon on the tower
  flicker: { depth: number; speed: number };                             // lamps along the path
  sway: number;                                                          // hanging lanterns and beams in the wind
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
  /** 0..1: how far nature has taken over (drives plant growth and cracks) */
  decay: number;
  backdrop: BackdropPack;
  ambience: AmbiencePack;
  /** short note per landmark (E). Facts are stated cautiously; era scenery is an artistic reconstruction, see WORLD_NOTES.md */
  notes: Record<LandmarkId, Text>;
}

// ====================== journey pack ======================
/** `along` metres up the path from the landmark, `side` metres to the right of it (negative: left) */
export interface Place { landmark: LandmarkId; along: number; side: number }
/** moods of the fire guardian (src/story/Guardian.ts draws them) */
export const MOODS = ['calm', 'happy', 'worried', 'sad', 'angry'] as const;
export type Mood = (typeof MOODS)[number];
/** something the guardian says, in a mood; `you`: said by the player, while the guardian listens in that mood; `mom`: said by the mother in the ending */
export interface Say extends Text { mood: Mood; you?: boolean; mom?: boolean }
export const CLUE_PROPS = ['ema', 'scroll', 'letter', 'relic'] as const;
export interface CluePack {
  id: string; prop: (typeof CLUE_PROPS)[number]; place: Place;
  title: Text; text: Text;
  /** where to look, shown until it is found */
  hint: Text;
  /** what the guardian says when asked: three steps, each more exact than the last */
  help: Text[];
  /** what it tells you, kept in the corner of the screen once found */
  mark: string;
}
export type PuzzlePack =
  /** turn every drum to the right face */
  | { kind: 'dials'; options: string[]; prefix: string; start: number[]; answer: number[] }
  /** strike the bells in the right order; a wrong one starts over */
  | { kind: 'sequence'; options: string[]; answer: number[] }
  /** put back the pieces the clues gave you: one socket per clue */
  | { kind: 'parts'; options: string[] }
  /** turn every wooden piece (a quarter turn at a time) until the shadows they throw join into one picture; `answer` is the turn that is right */
  | { kind: 'tiles'; turns: number; start: number[]; answer: number[] }
  /** levers that move wooden sluice boards: lever i flips every gate in `links[i]` (open <-> shut); water reaches everything when all gates are open. `start`: 1 open */
  | { kind: 'sluice'; links: number[][]; start: number[] }
  /** the telegraph plays a pattern of short (0) and long (1) taps; tap it back in full (nothing is judged before the last tap) */
  | { kind: 'telegraph'; pattern: number[] }
  /** broken pieces lie around, and blue ghosts show how things once stood: carry each piece (E) to the place it belongs (E); `answer[i]` is the place of piece i */
  | { kind: 'restore'; pieces: Text[]; answer: number[] }
  /** a gate that repeats: each round shows the road ahead; `rounds[i]` is 0 when nothing is wrong (go on) or 1..GATE_ODDS for the thing that does not belong (turn back). All of them right in a row opens the last gate, with `name` carved on it */
  | { kind: 'gate'; rounds: number[]; name: Text }
  /** a single pull, no clues needed */
  | { kind: 'pull' };
export type PuzzleKind = PuzzlePack['kind'];
/** the fewest levers (each pulled once, in index order) that open every gate, or null when it cannot be done */
export function solveSluice(links: readonly (readonly number[])[], start: readonly number[]): number[] | null {
  let best: number[] | null = null;
  for (let m = 0; m < 1 << links.length; m++) {
    const gate = [...start], pulled: number[] = [];
    links.forEach((l, i) => { if (m >> i & 1) { pulled.push(i); for (const g of l) gate[g] ^= 1; } });
    if (gate.every((g) => g === 1) && (!best || pulled.length < best.length)) best = pulled;
  }
  return best;
}
/** how many things that do not belong the gate knows how to show: a vending machine, a power pole, a drone, a glowing sign */
export const GATE_ODDS = 4;
export const PUZZLE_KINDS: readonly PuzzleKind[] = ['dials', 'sequence', 'parts', 'tiles', 'sluice', 'telegraph', 'restore', 'gate', 'pull'];
/** `help`: as for a clue; the last step gives the answer */
export interface MachinePack { id: string; place: Place; title: Text; text: Text; hint: Text; help: Text[]; puzzle: PuzzlePack }
export const HELP_STEPS = 3;
export interface StagePack {
  id: string;
  era: PackId;
  title: Text; intro: Text;
  /** R returns here, and a reloaded page starts here */
  checkpoint: Place;
  clues: CluePack[];
  machine: MachinePack;
  /** said while the machine runs */
  solved: Text;
  /** the piece of the lost memory this stage gives back: the fire guardian tells it once the machine is solved, and time moves on after that */
  memory: Say[];
  /** stage that follows; when it lies in another era the machine starts the time travel */
  next: string;
}

/** Gates that exist in only one of the two eras are raised in build order going forward and taken down in exactly the reverse order going back. */
export interface GateBuildPack {
  /** seconds the whole time travel lasts */
  seconds: number;
  /** share of the timelapse one gate takes, and the share by which the farthest gate starts later */
  duration: number; spread: number;
  /** distance (m) over which the start times are spread, and random extra delay per gate */
  spreadMeters: number; jitter: number;
  /** metres around the player in which parts raise dust and knock */
  effectMeters: number;
}
/** what is said in the opening of a new game: while it is still black, lying on the ground, and after getting up */
export interface OpeningPack { dark: Say[]; lying: Say[]; risen: Say[] }
/** what the fire guardian says: in the opening, when a saved journey goes on, and after a wrong answer (first, second, third time) */
export interface GuardianPack { opening: OpeningPack; back: Say[]; wrong: Say[] }
/** the ending after the fifth memory: waking at home, the mother, the guardian's farewell on the window, and the last screen (src/story/Ending.ts) */
export interface EndingPack {
  wake: Say[]; mom: Say[];
  /** what the guardian writes in the mist of the window */ write: Text;
  title: Text; closing: Text;
  /** the five memories, one line each, in the order they were given back */ memories: Text[];
  credits: Text[]; walk: Text; again: Text;
}

/** the playable house: one bilingual line for each thing that can be looked at with E (`id` ties it to its place in src/story/HomeLife.ts) */
export interface HomePack { spots: { id: string; title: Text; text: Text }[] }

// ====================== the player's own name ======================
/** the player's own name: asked once in the opening, kept only in this browser (localStorage `key`), never sent anywhere */
export interface NamePack {
  /** localStorage key; the value is the cleaned name as a plain string */
  key: string;
  /** most characters a name may have (user-perceived characters, so 山田 is 2 and an emoji family is 1) */
  maxLength: number;
  /** used when no name was given, and for saved games from before names existed */
  fallback: Text;
  /** the small character carved beside the name on the last gate and on the plaque of the last screen */
  mark: string;
  /** the name box that opens in the opening, after "My name? My name is…" */
  box: { title: Text; placeholder: Text; ok: Text; skip: Text; privacy: Text };
  /** shown under the box when the name cannot be used */
  errors: { empty: Text; long: Text };
  /** said right after a name is typed: the letters come apart and drift away like sparks (replaces the "I do not know" line) */
  slip: Say[];
  /** said instead when the player chose "I do not remember" (today's line, unchanged) */
  none: Say[];
}


/** control characters, zero-width space, direction marks and direction overrides (ZWJ and ZWNJ stay: emoji and many scripts need them) */
const UNSAFE = /[\u0000-\u001f\u007f-\u009f​‎‏‪-‮⁦-⁩﻿]/g;

/** the name as it is kept and shown: NFC, no unsafe characters, single spaces, trimmed, at most `max` user-perceived characters */
export function cleanName(raw: string, max: number): string {
  const s = raw.normalize('NFC').replace(/\s+/g, ' ').replace(UNSAFE, '').replace(/\s+/g, ' ').trim();   // line breaks become spaces first
  const parts = typeof Intl !== 'undefined' && 'Segmenter' in Intl
    ? Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s), (x) => x.segment)
    : Array.from(s);
  return parts.slice(0, max).join('').trim();
}

/** how many user-perceived characters a string has (for the "too long" message while typing) */
export function nameLength(s: string): number {
  return typeof Intl !== 'undefined' && 'Segmenter' in Intl ? Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(s)).length : Array.from(s).length;
}

/** a line with `{name}` and `{mark}` filled in; `name` is the cleaned name, or '' for the fallback */
export function fillName<T extends Text>(line: T, pack: Pick<NamePack, 'fallback' | 'mark'>, name: string): T {
  const en = name || pack.fallback.en, ja = name || pack.fallback.ja;
  return { ...line, en: line.en.replaceAll('{name}', en).replaceAll('{mark}', pack.mark), ja: line.ja.replaceAll('{name}', ja).replaceAll('{mark}', pack.mark) };
}

export const ENDING_MEMORIES = 5;
export interface JourneyPack { id: string; gateBuild: GateBuildPack; guardian: GuardianPack; stages: StagePack[]; finale: { title: Text; text: Text }; ending: EndingPack; name: NamePack; home: HomePack }

// ====================== known-good baseline ======================
const NOTE: Text = { en: 'Fushimi Inari Taisha.', ja: '伏見稲荷大社。' };
/** The modern era. Every missing or invalid field of an era pack falls back to these values. */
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
  gates: { keep: 'all', ruined: false },
  overgrowth: { weeds: 0, ferns: 0, moss: 0, vines: 0, gateVines: 1, targetScale: 1, windScale: 1 },
  props: { family: 'modern', lamps: 'lit', rails: 'steel', signs: true, valley: 'city' },
  decay: 0,
  backdrop: {
    far: { texture: 'skyline_modern_far.png', distance: 900, height: 130, parallax: 0.02, tint: 0x8fa2b4, opacity: 0.9 },
    near: { texture: 'skyline_modern_near.png', distance: 780, height: 150, parallax: 0.04, tint: 0x6c8196, opacity: 0.95 },
    haze: { color: 0xb9c7d2, amount: 0.55 },
  },
  ambience: {
    leaves: { amount: 1, scale: 1, colors: [0xae7638, 0x8c6230, 0x73813f, 0xbf9c50] }, motes: { kind: 'none', day: 0, night: 0 },
    plumes: { kind: 'none', amount: 0, color: 0xffffff }, train: 'none', lights: { amount: 0, color: 0xffffff, beacon: false }, flicker: { depth: 0, speed: 1 }, sway: 0,
  },
  notes: { entrance: NOTE, romon: NOTE, honden: NOTE, senbon: NOTE, okusha: NOTE, yotsutsuji: NOTE, summit: NOTE, koi: NOTE, lookout: NOTE },
};
export const SAFE_BUILD: GateBuildPack = { seconds: 5, duration: 0.3, spread: 0.4, spreadMeters: 160, jitter: 0.06, effectMeters: 38 };
