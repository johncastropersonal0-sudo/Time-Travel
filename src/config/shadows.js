// All shadow settings in one place. Read by src/main.ts (presets, near/far, perEra) and src/world/ContactBlobs.ts (contactBlobs); `casters` and `interior` are descriptive. See src/assets/README.md.
// Current values in src/main.ts (VSM, 2048 map, +-38 m, bias -0.0004, normalBias 0.04) equal the "medium" preset.

export const shadowPresets = {
  minimal: { mapSize: 512, frustum: 24, radius: 2, blurSamples: 6, bias: -0.0008, normalBias: 0.06, lanternShadowCasters: 0, canopyShadows: false },
  low:    { mapSize: 1024, frustum: 28, radius: 3, blurSamples: 8,  bias: -0.0006, normalBias: 0.05, lanternShadowCasters: 0, canopyShadows: false },
  medium: { mapSize: 2048, frustum: 38, radius: 5, blurSamples: 16, bias: -0.0004, normalBias: 0.04, lanternShadowCasters: 1, canopyShadows: true },
  high:   { mapSize: 4096, frustum: 46, radius: 6, blurSamples: 24, bias: -0.0003, normalBias: 0.03, lanternShadowCasters: 2, canopyShadows: true },
};

export const shadows = {
  preset: 'medium',
  mapType: 'VSM',                 // VSMShadowMap (PCFSoftShadowMap no longer exists in this three.js)
  sunFollowsPlayer: true,
  sunDistance: 120,
  near: 1, far: 260,

  // Which object classes cast / receive shadows. Grass, ferns and small vines never cast heavy shadows.
  casters: {
    terrain: { cast: false, receive: true },
    torii: { cast: true, receive: true },
    buildings: { cast: true, receive: true },
    kitsune: { cast: true, receive: true },
    lanterns: { cast: true, receive: true },
    trees: { cast: true, receive: true },
    props: { cast: true, receive: true },
    grass: { cast: false, receive: true },
    ferns: { cast: false, receive: true },
    smallVines: { cast: false, receive: true },
    bigVines: { cast: true, receive: true },
  },

  // Cheap fake contact shadows (instanced decals using contact_blob*.png).
  contactBlobs: {
    kitsune: { texture: 'contact_blob.png', radius: 1.0, opacity: 0.55 },
    lantern: { texture: 'contact_blob.png', radius: 0.9, opacity: 0.5 },
    gatePillar: { texture: 'contact_blob_square.png', radius: 0.7, opacity: 0.55 },
    light: { texture: 'contact_blob.png', radius: 0.5, opacity: 0.4 },
    yOffset: 0.02,                // lift above the ground to avoid z-fighting
  },

  // Look per era: crisp for Modern/Edo/Meiji, soft + long + dappled for 2126.
  perEra: {
    modern: { radius: 3, sunElevation: 17, canopyStrength: 0.25, cloudShadows: false },
    edo:    { radius: 3, sunElevation: 17, canopyStrength: 0.3,  cloudShadows: false },
    meiji:  { radius: 3, sunElevation: 17, canopyStrength: 0.3,  cloudShadows: false },
    future: { radius: 7, sunElevation: 13, canopyStrength: 0.7,  cloudShadows: true, cloudSpeed: 0.8 },
  },

  // Interiors use their own setup: at most 1-2 shadow-casting lights plus light shafts through roof holes.
  interior: { maxShadowCasters: 2, mapSize: 1024, shaftStrength: 0.6 },
};

export default shadows;
