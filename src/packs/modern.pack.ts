import type { EraDataPack } from './schema';

/** Modern Day (present): granite stairs, steel rails, electric lamps, dense Senbon tunnels, Kyoto skyline. */
export const modernPack: EraDataPack = {
  id: 'modern', anchorYear: 2026, range: [2026, 2026], yearLabel: '2026',
  enTitle: 'Modern Day', jpTitle: '現代',
  locationLabel: 'Fushimi Inari Taisha', elevationLabel: 'Elevation',
  enNote: 'The shrine as visitors know it today: cut stone, steel handrails, electric light.', jpNote: '現在の伏見稲荷大社。切石の石段、鋼の手すり、電灯。',
  atmosphere: {
    sunColor: 0xffd6a6, sunIntensity: 1.3, sunElevation: 17, hemiSky: 0xa4c0a0, hemiGround: 0x4e3e28, hemiIntensity: 0.62,
    fogColor: 0xc2b89c, fogDensity: 0.0034, mist: 0, heightFog: 0, skyTurbidity: 8, skyRayleigh: 1.7, exposure: 0.72, envIntensity: 0.6,
    windSway: 0.6, aoDefault: true, lampColor: 0xffd9a0, lampIntensity: 4, glowColor: 0xffe2b0,
  },
  gates: { keep: 'all', states: { intact: 1, weathered: 0, fractured: 0, tilted: 0, fallen: 0 }, tiltMaxDeg: 0, sagMeters: 0, offsetMeters: 0, clearance: 1 },
  overgrowth: { weeds: 0, ferns: 0, moss: 0, vines: 0, targetScale: 1, windScale: 1 },
  props: { family: 'modern', lamps: 'lit', rails: 'steel', signs: true, valley: 'city' },
};
