import type { EraDataPack } from './schema';

/** Edo period (c. 1603–1867): packed earth, mossy stone, wooden rails, chōchin lanterns, sparse weathered gates. */
export const edoPack: EraDataPack = {
  id: 'edo', anchorYear: 1750, range: [1603, 1867], yearLabel: '~1603–1867',
  enTitle: 'Edo Period', jpTitle: '江戸時代',
  locationLabel: 'Fushimi Inari Taisha', elevationLabel: 'Elevation',
  enNote: 'A pre-industrial mountain: weathered mineral-pigment gates, wooden rails, paper lanterns. (Artistic reconstruction.)', jpNote: '産業化以前の山。色褪せた朱の鳥居、木の手すり、提灯。（想像復元）',
  atmosphere: {
    sunColor: 0xffcc90, sunIntensity: 1.2, sunElevation: 15, hemiSky: 0xa2bc98, hemiGround: 0x4a3822, hemiIntensity: 0.6,
    fogColor: 0xc6b898, fogDensity: 0.0036, mist: 0.1, heightFog: 0, skyTurbidity: 7, skyRayleigh: 1.7, exposure: 0.7, envIntensity: 0.55,
    windSway: 0.7, aoDefault: true, lampColor: 0xffa855, lampIntensity: 5, glowColor: 0xffa24a,
  },
  gates: { keep: 'every3rd', ruined: false },
  overgrowth: { weeds: 0, ferns: 0, moss: 0, vines: 0, gateVines: 1, targetScale: 1, windScale: 1 },
  props: { family: 'edo', lamps: 'lit', rails: 'wood', signs: true, valley: 'rural' },
  decay: 0.12,
  backdrop: {
    far: { texture: 'skyline_edo_far.png', distance: 900, height: 120, parallax: 0.02, tint: 0x9aa8a0, opacity: 0 },
    near: { texture: 'skyline_edo_near.png', distance: 780, height: 140, parallax: 0.04, tint: 0x7a8a80, opacity: 0 },
    haze: { color: 0xcfd0c0, amount: 0.5 },
  },
  ambience: {
    leaves: { amount: 1, scale: 1, colors: [0xb4532a, 0x8c6230, 0x73813f, 0xc98a3c] },
    motes: { kind: 'fireflies', day: 0, night: 0.9 },
    plumes: { kind: 'hearth', amount: 1, color: 0xb9bcc0 },
    train: 'none', lights: { amount: 0.35, color: 0xffa550, beacon: false },
    flicker: { depth: 0.32, speed: 5 }, sway: 1,
  },
  notes: {
    entrance: {
      en: 'Pilgrims climbed packed earth and rough stone. Wooden notice boards and paper lanterns, not electric light, marked the way. (Reconstruction.)',
      ja: '参拝者は土と粗い石の道を登りました。木の高札と提灯が道を示します。（想像復元）',
    },
    romon: {
      en: 'In the Edo period the gate already framed the main precinct; the courtyard around it here is a reconstruction.',
      ja: '江戸時代にも楼門は境内の顔でした。周囲の庭は想像復元です。',
    },
    honden: {
      en: 'Edo-period worshippers offered rice and sake at the hall, where Inari is honoured as a deity of grain and trade.',
      ja: '稲荷は五穀と商売の神。江戸の参拝者も米や酒を供えました。',
    },
    senbon: {
      en: 'Donating gates was spreading by this period, but the tunnels were sparser and the pigment weathered and mossy. (Reconstruction.)',
      ja: 'この頃には鳥居の奉納が広まりつつありましたが、まだまばらで、顔料は風雨で色褪せ苔むしていました。（想像復元）',
    },
    okusha: {
      en: 'Pilgrims of the Edo period came here to pray before continuing the mountain circuit. Stone lanterns stood among moss and cedar.',
      ja: '江戸の参拝者は山巡りの前にここで祈りました。苔と杉の間に石灯籠が立ち並びます。',
    },
    yotsutsuji: {
      en: 'Before the railways, the valley below was villages and rice fields. (Reconstruction.)',
      ja: '鉄道以前、眼下は村と田畑でした。（想像復元）',
    },
    summit: {
      en: 'The summit shrine was reached by steep earthen steps through dense cedar. (Reconstruction.)',
      ja: '山頂の社へは杉の森を抜ける急な土の階段を登りました。（想像復元）',
    },
    koi: {
      en: 'The Zen Koi Garden is a fictional addition and is not part of the real shrine.',
      ja: '錦鯉の庭は創作で、実際の神社にはありません。',
    },
    lookout: {
      en: 'Below lie rice fields, farmsteads and the pagoda of Tō-ji, the tallest thing in sight. (Illustrative; the lookout is fictional.)',
      ja: '眼下には田畑と農家、そしてひときわ高い東寺の塔。（イメージ。見晴らし台は創作）',
    },
  },
};
