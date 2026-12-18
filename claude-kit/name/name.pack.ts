/**
 * STAGED DATA PACK — not wired into the game yet. Claude Code moves these pieces into place during the "player's name" steps
 * (see claude-kit/PROMPT.md), after the user has confirmed the story choice. Nothing here is imported by src/.
 *
 *   NamePack, cleanName, fillName  ->  src/packs/schema.ts   (types and the two pure helpers)
 *   namePack                       ->  src/packs/journey.pack.ts as `journey.name` (and JourneyPack gets `name: NamePack`)
 *   NAME_LINES                     ->  replace the lines in journey.pack.ts that say "Hikaru" today (each says which one)
 *
 * `{name}` is the player's name exactly as kept (one string, used in English and Japanese lines alike); `{mark}` is the small
 * character carved beside it. With no name given, `fallback` is used, so a skipped name plays exactly like the story today.
 * Typechecked by claude-kit/name/check.mjs.
 */
import type { Say, Text } from '../../src/packs/schema';

// ---------------------------------------------------------------------------------------------------------------- types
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

// -------------------------------------------------------------------------------------------------------------- helpers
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

// ----------------------------------------------------------------------------------------------------------------- data
export const namePack: NamePack = {
  key: 'fushimi.name',
  maxLength: 16,
  fallback: { en: 'Hikaru', ja: 'ヒカル' },
  mark: '光',
  box: {
    title: { en: 'Your name', ja: 'きみの名前' },
    placeholder: { en: 'Type your name', ja: '名前を入力' },
    ok: { en: 'This is my name', ja: 'これがわたしの名前' },
    skip: { en: 'I do not remember', ja: '思い出せない' },
    privacy: { en: 'Your name stays in this browser. It is never sent anywhere.', ja: '名前はこのブラウザの中だけに残ります。どこにも送られません。' },
  },
  errors: {
    empty: { en: 'Type a name, or choose “I do not remember”.', ja: '名前を入力するか、「思い出せない」を選んでね。' },
    long: { en: 'A shorter name, please: 16 characters at most.', ja: 'もう少し短く。16文字まで。' },
  },
  slip: [
    { you: true, mood: 'worried', en: '{name}… wait. The letters are coming apart. I cannot hold on to it. I cannot remember anything!', ja: '{name}…まって。文字がほどけていく。つかんでいられない。何も思い出せない！' },
  ],
  none: [
    { you: true, mood: 'worried', en: 'I do not know. I cannot remember my name. I cannot remember anything!', ja: 'わからない。名前が思い出せない。何も思い出せない！' },
  ],
};

/**
 * The lines that say the name today, rewritten with `{name}` / `{mark}`. `was` is the exact English text in journey.pack.ts now,
 * so each replacement can be found and checked; `now` is the new line. Read them to the user before applying (story text).
 */
export const NAME_LINES: { where: string; was: string; now: Say | Text }[] = [
  { where: 'stages[stage-return].memory[1] (the guardian reads the plaque)',
    was: 'Hikaru. 光. It means light. That is your name!',
    now: { mood: 'happy', en: '{name}. And beside it, a small {mark}: light. That is your name!', ja: '{name}。そのそばに、小さな「{mark}」。ひかり。それが、きみの名前！' } },
  { where: 'stages[stage-return].memory[2] (the player)',
    was: 'Hikaru… yes. My name is Hikaru.',
    now: { you: true, mood: 'happy', en: '{name}… yes. My name is {name}.', ja: '{name}…そう。わたしの名前は、{name}。' } },
  { where: 'stages[stage-return].memory[5] (welcome home)',
    was: 'That is your fifth memory. All five are back. Welcome home, Hikaru.',
    now: { mood: 'calm', en: 'That is your fifth memory. All five are back. Welcome home, {name}.', ja: 'それが五つ目の記憶。五つすべて戻った。おかえり、{name}。' } },
  { where: 'ending.mom[0] (the mother)',
    was: 'Good morning, Hikaru. Breakfast is ready, so eat while it is warm.',
    now: { mom: true, mood: 'happy', en: 'Good morning, {name}. Breakfast is ready, so eat while it is warm.', ja: '{name}、おはよう。朝ごはんができたわよ。あったかいうちに食べてね。' } },
  { where: 'ending.memories[4] (the fifth lantern on the last screen)',
    was: 'Your name is Hikaru, the light, and the flame was your guardian.',
    now: { en: 'Your name is {name}, marked with {mark}, the light, and the flame was your guardian.', ja: '名前は{name}。「{mark}」、ひかりの印。あの炎は、きみの火の守り。' } },
];
