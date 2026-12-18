import type { EraDataPack } from './schema';

/**
 * Reclaimed Future (~2126): fictional. Nature has taken the mountain back; gates lean, split and fall; the old
 * Modern infrastructure (rails, lamp posts, distant towers) survives as unlit ruin under weeds, ferns, moss and vines.
 */
export const futurePack: EraDataPack = {
  id: 'future', anchorYear: 2126, range: [2126, 2126], yearLabel: '~2126',
  enTitle: 'Reclaimed Future', jpTitle: '荒廃・再生の未来',
  locationLabel: 'Fushimi Inari Taisha (imagined)', elevationLabel: 'Elevation',
  enNote: 'An imagined future, not a record: the gates lean and fall, and the forest has climbed over everything people built.', jpNote: '想像上の未来。鳥居は傾き倒れ、森が人の造ったものをすべて覆っています。',
  atmosphere: {
    sunColor: 0xf2d9a8, sunIntensity: 1.0, sunElevation: 13, hemiSky: 0x8fb59a, hemiGround: 0x34402a, hemiIntensity: 0.7,
    fogColor: 0xa5b59d, fogDensity: 0.0036, mist: 0.6, heightFog: 1, skyTurbidity: 6, skyRayleigh: 2.2, exposure: 0.68, envIntensity: 0.5,
    windSway: 1.15, aoDefault: true, lampColor: 0x9fe0c0, lampIntensity: 1.5, glowColor: 0x8fd8b8,
  },
  gates: { keep: 'all', ruined: true },
  overgrowth: { weeds: 1, ferns: 1, moss: 1, vines: 1, gateVines: 0.3, targetScale: 1.25, windScale: 1.4 },
  props: { family: 'modern', lamps: 'dead', rails: 'steel', signs: false, valley: 'ruins' },
  decay: 1,
  backdrop: {
    far: { texture: 'skyline_future_far.png', distance: 900, height: 170, parallax: 0.02, tint: 0x7f9a88, opacity: 0 },
    near: { texture: 'skyline_future_near.png', distance: 780, height: 190, parallax: 0.04, tint: 0x4e6e58, opacity: 0 },
    haze: { color: 0xa7bda8, amount: 0.7 },
  },
  ambience: {
    leaves: { amount: 1, scale: 1.05, colors: [0x73813f, 0x5f7a38, 0x8c7a30, 0xae7638] },
    motes: { kind: 'spores', day: 1, night: 1 },
    plumes: { kind: 'mist', amount: 1, color: 0xc3cfc2 },
    train: 'none', lights: { amount: 0, color: 0x8fd8b8, beacon: false },
    flicker: { depth: 0, speed: 1 }, sway: 0.5,
  },
  notes: {
    entrance: {
      en: 'Imagined future: the stone approach is cracked and green, and the great gate stands beneath a curtain of vine.',
      ja: '想像上の未来。石の参道はひび割れて苔むし、大鳥居は蔦に覆われています。',
    },
    romon: {
      en: 'Imagined future: the Rōmon survives under moss, its lacquer faded to rust; the handrails below it are a green-streaked ruin.',
      ja: '想像上の未来。楼門は苔に覆われ、朱は錆びた色に褪せ、手すりは緑に染まっています。',
    },
    honden: {
      en: 'Imagined future: ferns grow through the courtyard stone and the roofs are thick with moss.',
      ja: '想像上の未来。境内の石の間からシダが伸び、屋根は厚い苔に覆われています。',
    },
    senbon: {
      en: 'Imagined future: the tunnels have broken apart. Gates lean, split and lie in the weeds while vines climb the standing ones.',
      ja: '想像上の未来。鳥居のトンネルは崩れ、傾き、裂け、倒れ、残った柱には蔦が這います。',
    },
    okusha: {
      en: 'Imagined future: the Omokaru-ishi lanterns are furred with moss, and no lamp here has been lit in a long time.',
      ja: '想像上の未来。おもかる石の灯籠は苔に覆われ、長く火が灯されていません。',
    },
    yotsutsuji: {
      en: 'Imagined future: the towers of old Kyoto stand silent in the haze, taken over by green.',
      ja: '想像上の未来。霞の向こうに、緑に呑まれた旧京都の塔が静かに立っています。',
    },
    summit: {
      en: 'Imagined future: the summit steps vanish under fern and moss; the small shrine still stands.',
      ja: '想像上の未来。山頂の石段はシダと苔に隠れ、小さな社だけがまだ立っています。',
    },
    koi: {
      en: 'The Zen Koi Garden is a fictional addition and is not part of the real shrine.',
      ja: '錦鯉の庭は創作で、実際の神社にはありません。',
    },
    lookout: {
      en: 'Imagined future: forest has closed over the streets, and only the tallest ruins still look out of it. The lookout is fictional.',
      ja: '想像上の未来。街路は森に閉ざされ、高い廃墟だけが顔を出しています。見晴らし台は創作です。',
    },
  },
};
