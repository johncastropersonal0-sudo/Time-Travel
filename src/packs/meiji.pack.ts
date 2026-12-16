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
  gates: { keep: 'skipSecondOfThree', states: { intact: 1, weathered: 0, fractured: 0, tilted: 0, fallen: 0 }, tiltMaxDeg: 0, sagMeters: 0, offsetMeters: 0, clearance: 1 },
  overgrowth: { weeds: 0, ferns: 0, moss: 0, vines: 0, targetScale: 1, windScale: 1 },
  props: { family: 'meiji', lamps: 'lit', rails: 'iron', signs: false, valley: 'rail' },
};
