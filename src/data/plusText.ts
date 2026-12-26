import type { Mood, Say, Text } from '../packs/schema';

/** New texts of Step 7: what the guardian says about the weather, the echoes of a second journey, and the words around the credits. */
const T = (en: string, ja: string): Text => ({ en, ja }), G = (mood: Mood, en: string, ja: string): Say => ({ mood, en, ja });

export type Sky = 'rain' | 'snow' | 'mist' | 'night' | 'clear';
/** said once per visit, when that weather comes and nothing else is being said; between them only the guardian's mood changes */
export const REMARKS: Record<Sky, Say> = {
  rain: G('worried', 'Rain. I do not melt, but I do complain.', '雨だ。溶けはしないけど、文句は言うよ。'),
  snow: G('happy', 'Snow! Every step you take is a signature.', '雪だ！一歩ごとに、きみの署名が残るね。'),
  mist: G('calm', 'Mist. The gates come one at a time now, the way they were built.', '霧だね。鳥居がひとつずつ現れる。建てられたときと同じように。'),
  night: G('happy', 'Dark enough to see me properly, at last.', 'やっと、わたしがちゃんと見える暗さになった。'),
  clear: G('happy', 'A clear sky. I am nearly invisible and entirely happy.', '晴れたね。わたしはほとんど見えないけど、すごくいい気分。'),
};

/** a second journey over the same mountain: one small golden flame in each era (0 modern, 1 Edo, 2 Meiji, 3 2126) */
export const ECHO = T('An echo', 'こだま');
export const ECHOES: Text[] = [
  T('You came back. The mountain noticed. It moved one stone, so that you would have something new to find.', '帰ってきたね。山は気づいたよ。新しく見つけるものがあるように、石をひとつ動かしておいたんだ。'),
  T('The first carpenter measured with his arm and a length of rope. The gates are all one arm apart, and it is always his.', '最初の大工は、自分の腕と一本の縄で測った。鳥居の間は、どれも腕ひとつ分。いつまでも、その人の腕だ。'),
  T('Every night the wire carries the same two words over the valley. Still here. Still here.', '電線は毎晩、同じ言葉を谷の向こうへ運ぶ。まだここに。まだここに。'),
  T('Nothing here was lost. It was only waiting to be read a second time.', 'ここでは何も失われていない。もう一度読まれるのを、待っていただけ。'),
];
export const ECHO_ALL = T('Four echoes, one voice. It was yours the first time, too.', '四つのこだま、ひとつの声。初めから、きみの声だった。');
export const PLUS = T('The same mountain, a second time. Four golden flames are hidden on it, one in each era.', '同じ山を、もう一度。四つの時代にひとつずつ、金色の炎が隠れている。');

/** around the pack's own credits */
export const ROLL = {
  head: T('Fushimi Inari Taisha · Time Travel', '伏見稲荷大社・時の旅'), chapters: T('The chapters', '章'), kept: T('What you did on the way', '道すがら、あなたがしたこと'),
  thanks: T('For everyone who ever put up a gate', '鳥居を奉納した、すべての人に'), last: T('The last gate carries your name', '最後の鳥居に、あなたの名を'), skip: T('Any key: back', '何かキーを押すと戻ります'), open: T('Credits', 'クレジット'),
};
export const MENU = {
  chapters: T('Chapters', '章をえらぶ'), chaptersHint: T('Your place in the story moves to the chapter you choose.', '物語の続きは、選んだ章からになります。'), memories: T('Memories', '記憶をたどる'), memoriesHint: T('Watch a memory again. Your place in the story stays.', '取り戻した記憶をもう一度。物語の進みは変わりません。'), locked: T('not reached yet', 'まだたどり着いていない'),
};
