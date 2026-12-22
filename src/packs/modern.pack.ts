import type { EraDataPack } from './schema';

/** Modern Day (present): granite stairs, steel rails, electric lamps, dense Senbon tunnels, Kyoto skyline. */
export const modernPack: EraDataPack = {
  id: 'modern', anchorYear: 2026, range: [2026, 2026], yearLabel: '2026',
  enTitle: 'Modern Day', jpTitle: '現代',
  locationLabel: 'Fushimi Inari Taisha', elevationLabel: 'Elevation',
  enNote: 'The shrine as visitors know it today: cut stone, steel handrails, electric light.', jpNote: '現在の伏見稲荷大社。切石の石段、鋼の手すり、電灯。',
  atmosphere: {
    sunColor: 0xffcf9c, sunIntensity: 1.3, sunElevation: 17, hemiSky: 0xa4b8d8, hemiGround: 0x4c3c30, hemiIntensity: 0.62,
    fogColor: 0xc2b89c, fogDensity: 0.0034, mist: 0, heightFog: 0, skyTurbidity: 8, skyRayleigh: 1.7, exposure: 0.72, envIntensity: 0.6,
    windSway: 0.6, aoDefault: true, lampColor: 0xffd9a0, lampIntensity: 5.5, glowColor: 0xffe2b0,
  },
  gates: { keep: 'all', ruined: false },
  overgrowth: { weeds: 0, ferns: 0, moss: 0, vines: 0, gateVines: 1, targetScale: 1, windScale: 1 },
  props: { family: 'modern', lamps: 'lit', rails: 'steel', signs: true, valley: 'city' },
  decay: 0,
  backdrop: {
    far: { texture: 'skyline_modern_far.png', distance: 900, height: 130, parallax: 0.02, tint: 0x8fa2b4, opacity: 0 },
    near: { texture: 'skyline_modern_near.png', distance: 780, height: 150, parallax: 0.04, tint: 0x6c8196, opacity: 0 },
    haze: { color: 0xb9c7d2, amount: 0.55 },
  },
  ambience: {
    leaves: { amount: 1, scale: 1, colors: [0xc4303a, 0x8c6230, 0x73813f, 0xd98a3a] },
    motes: { kind: 'dust', day: 0.16, night: 0 },
    plumes: { kind: 'none', amount: 0, color: 0xffffff },
    train: 'electric', lights: { amount: 1, color: 0xffe2b8, beacon: true },
    flicker: { depth: 0.04, speed: 9 }, sway: 0,
  },
  notes: {
    entrance: {
      en: 'The approach to Mt. Inari (about 233 m) begins here. Today the stairs are cut stone with modern handrails and signage.',
      ja: '稲荷山（標高約233m）への参道の入口。現在は切石の石段と手すり、案内板が整えられています。',
    },
    romon: {
      en: 'The two-storey Rōmon is traditionally dated to 1589 and attributed to a gift from Toyotomi Hideyoshi.',
      ja: '二層の楼門は天正17年（1589年）、豊臣秀吉の寄進と伝えられます。',
    },
    honden: {
      en: 'The main hall is of Nagare-zukuri style, with a flowing asymmetric roof; the present building is commonly dated to 1499.',
      ja: '本殿は流造。現在の社殿は明応8年（1499年）の再建と伝えられます。',
    },
    senbon: {
      en: 'Each vermilion torii is a donation, with the donor and date written on the back. Thousands now form the tunnels.',
      ja: '朱の鳥居はすべて奉納で、裏面に奉納者と年月が記されます。今では何千基もがトンネルを成します。',
    },
    okusha: {
      en: 'Okusha Hōhaisho: the pair of Omokaru-ishi lanterns. A wish is said to come true if the stone feels lighter than you expected.',
      ja: '奥社奉拝所の「おもかる石」。持ち上げて思ったより軽ければ願いが叶うと言われます。',
    },
    yotsutsuji: {
      en: 'A four-way crossing halfway up the mountain with a view over Kyoto. The skyline here is simplified.',
      ja: '山中ほどの四ツ辻。京都の街を見渡せます。街並みは簡略化しています。',
    },
    summit: {
      en: 'Ichinomine, the highest point of the mountain (about 233 m), with a small shrine at the top of the circuit.',
      ja: '一ノ峰は稲荷山の最高点（約233m）。山巡りの頂に小さな社があります。',
    },
    koi: {
      en: 'The Zen Koi Garden is a fictional addition and is not part of the real shrine.',
      ja: '錦鯉の庭は創作で、実際の神社にはありません。',
    },
    lookout: {
      en: 'The city of Kyoto from the open hillside: office blocks, the viaduct and Kyoto Tower. The lookout itself is a fictional addition.',
      ja: '斜面から望む京都の街。ビルの並び、高架、京都タワー。見晴らし台そのものは創作です。',
    },
  },
};
