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
  gates: { keep: 'all', states: { intact: 0.2, weathered: 0.25, fractured: 0.15, tilted: 0.25, fallen: 0.15 }, tiltMaxDeg: 9, sagMeters: 0.25, offsetMeters: 0.35, clearance: 0.8 },
  overgrowth: { weeds: 1, ferns: 1, moss: 1, vines: 1, targetScale: 1.25, windScale: 1.4 },
  props: { family: 'modern', lamps: 'dead', rails: 'steel', signs: false, valley: 'ruins' },
};
