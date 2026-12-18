import type { EraDataPack } from './schema';

/** Meiji period (c. 1868–1912): fresh lacquer beside older stone, wrought-iron rails, gas lamps, early rail-era town. */
export const meijiPack: EraDataPack = {
  id: 'meiji', anchorYear: 1895, range: [1868, 1912], yearLabel: '~1868–1912',
  enTitle: 'Meiji Period', jpTitle: '明治時代',
  locationLabel: 'Fushimi Inari Taisha', elevationLabel: 'Elevation',
  enNote: 'Shinto and Buddhism separated, merchants donate: newly lacquered gates, iron rails, gas lamps. (Illustrative.)', jpNote: '神仏分離と商人の寄進。新しい漆の鳥居、鉄の柵、ガス灯。（イメージ）',
  atmosphere: {
    sunColor: 0xffd29a, sunIntensity: 1.25, sunElevation: 16, hemiSky: 0xa5bd9a, hemiGround: 0x4c3a24, hemiIntensity: 0.61,
    fogColor: 0xc0b79a, fogDensity: 0.0036, mist: 0.05, heightFog: 0, skyTurbidity: 9, skyRayleigh: 1.7, exposure: 0.71, envIntensity: 0.57,
    windSway: 0.65, aoDefault: true, lampColor: 0xffd27a, lampIntensity: 4.5, glowColor: 0xffd88a,
  },
  gates: { keep: 'skipSecondOfThree', ruined: false },
  overgrowth: { weeds: 0, ferns: 0, moss: 0, vines: 0, gateVines: 1, targetScale: 1, windScale: 1 },
  props: { family: 'meiji', lamps: 'lit', rails: 'iron', signs: false, valley: 'rail' },
  decay: 0.06,
  backdrop: {
    far: { texture: 'skyline_meiji_far.png', distance: 900, height: 125, parallax: 0.02, tint: 0xa09aa0, opacity: 0 },
    near: { texture: 'skyline_meiji_near.png', distance: 780, height: 145, parallax: 0.04, tint: 0x7e7a82, opacity: 0 },
    haze: { color: 0xcdc6c0, amount: 0.5 },
  },
  ambience: {
    leaves: { amount: 1, scale: 0.85, colors: [0xae7638, 0xe6b8be, 0x73813f, 0xefd0d2] },
    motes: { kind: 'ash', day: 0.22, night: 0.12 },
    plumes: { kind: 'chimney', amount: 1, color: 0x6d6865 },
    train: 'steam', lights: { amount: 0.6, color: 0xffc46a, beacon: false },
    flicker: { depth: 0.18, speed: 11 }, sway: 0,
  },
  notes: {
    entrance: {
      en: 'After the 1868 separation of Shinto and Buddhism the shrine was reorganised; donations began to upgrade the approach with dressed stone and iron. (Illustrative.)',
      ja: '1868年の神仏分離ののち社が再編され、寄進で参道は切石や鉄の柵に改められていきます。（イメージ）',
    },
    romon: {
      en: 'Under the Meiji state-Shinto system the shrine\'s standing changed; the gate itself is far older than the era.',
      ja: '明治の国家神道のもとで社格は変わりましたが、楼門自体はそれより古いものです。',
    },
    honden: {
      en: 'In Meiji times merchant patronage grew, and offerings of lanterns and gates multiplied around the hall.',
      ja: '明治には商人の信仰が広がり、灯籠や鳥居の奉納が増えました。',
    },
    senbon: {
      en: 'Meiji-era patronage filled the path with freshly lacquered gates beside older Edo ones. (Illustrative.)',
      ja: '明治期の寄進で新しく漆を塗った鳥居が増え、古い江戸期のものと並びました。（イメージ）',
    },
    okusha: {
      en: 'Meiji pilgrims found brighter lamps along the path, set among older stone lanterns.',
      ja: '明治の参拝者は、古い石灯籠に混じる明るい灯火を見たことでしょう。',
    },
    yotsutsuji: {
      en: 'Meiji brought rail lines and brick buildings to the edge of the old city. (Illustrative.)',
      ja: '明治になり、旧市街の端に鉄道と煉瓦造の建物が現れました。（イメージ）',
    },
    summit: {
      en: 'Dressed stone steps began to replace earth on the upper path. (Illustrative.)',
      ja: '上の道では、土の道が切石の階段に置き換わり始めます。（イメージ）',
    },
    koi: {
      en: 'The Zen Koi Garden is a fictional addition and is not part of the real shrine.',
      ja: '錦鯉の庭は創作で、実際の神社にはありません。',
    },
    lookout: {
      en: 'Brick chimneys and the smoke of a train: the railway has come to the valley. (Illustrative; the lookout is fictional.)',
      ja: '煉瓦の煙突と汽車の煙。谷に鉄道がやって来ました。（イメージ。見晴らし台は創作）',
    },
  },
};
