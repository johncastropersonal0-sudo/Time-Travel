// Overgrowth, vines, damage and decay settings for the Reclaimed Future (2126) era.
// Edit freely. Read by Props.ts (damage.lanterns), TreeGrowth.ts (vines.onTrees) and Pollen.ts (atmosphere.pollen); other keys are descriptive. See src/assets/README.md.
// "decay" is 0..1 and comes from the era packs (src/packs); every value here is multiplied by it, so growth is gradual.

export const overgrowth = {
  // HARD RULE: trees are never removed, hidden, thinned or shrunk in any era. Overgrowth is added around them.
  trees: { locked: true, addMoss: true, addVines: true, addFerns: true },

  decay: {
    curve: 'smoothstep',        // how decay maps to growth during the time-lapse
    stagger: 0.35,              // 0 = everything grows together, 1 = each plant waits for its own moment
    windScale: 1.4,
  },

  vines: {
    onGatePillars: { perPillar: [2, 4], turns: [2.5, 4.5], thickness: [0.015, 0.03], leafEvery: 0.12 },
    onCrossbeams: { drapePerGate: [1, 3], hangLength: [0.6, 2.2] },
    onLanterns: { perLantern: [1, 2] },
    onTrees: { perTree: [1, 2], height: [3, 9] },
    onStairEdges: 260,
    leafSize: [0.1, 0.22],
    texture: 'vine_leaf_atlas.png',
  },

  plants: {
    // maximum instance counts at decay = 1 (existing budget in Overgrowth.ts: 1900 / 800 / 700 / 260)
    grassTufts: 3000,
    tallGrass: 1200,
    ferns: 1400,
    bushes: 400,
    flowers: 600,
    hangingMoss: 500,
    leafLitter: 800,
    mossPatches: 1200,
    texture: 'grass_fern_atlas.png',
    fadeDistance: [40, 90],     // metres: start fading, fully gone
    cellSize: 96,               // frustum-culling chunk size
  },

  damage: {
    gates: { fractured: 0.15, tilted: 0.25, fallen: 0.15, peelingPaint: 0.8, fadedPaint: 0.6 },
    lanterns: { cracked: 0.5, toppled: 0.25, mossCoverage: 0.8 },
    streetLights: { bent: 0.4, snapped: 0.3, shatteredBulb: 0.8, rust: 0.9 },
    roofs: { holes: 3, sagging: 0.5 },
    paths: { crackDensity: 0.8, grassInCracks: 0.7, mossEdges: 0.9 },
    chippedTips: 0.6,           // kitsune ear/tail chips
  },

  atmosphere: {
    pollen: { count: 350, size: 0.03, drift: 0.25 },
    mist: { density: 0.6, height: 4 },
    lightShafts: { count: 6, strength: 0.5 },
    greenTint: 0.35,
  },
};

export default overgrowth;
