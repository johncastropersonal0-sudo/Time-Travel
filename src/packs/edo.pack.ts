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
  gates: { keep: 'every3rd', states: { intact: 0, weathered: 1, fractured: 0, tilted: 0, fallen: 0 }, tiltMaxDeg: 0, sagMeters: 0, offsetMeters: 0, clearance: 1 },
  overgrowth: { weeds: 0, ferns: 0, moss: 0, vines: 0, targetScale: 1, windScale: 1 },
  props: { family: 'edo', lamps: 'lit', rails: 'wood', signs: true, valley: 'rural' },
};
