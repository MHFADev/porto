/**
 * Deterministic infinite world generation.
 * Everything derives from (worldSeed, tileX, tileY) via fast integer
 * hashing + value noise, so any coordinate always regenerates the exact
 * same terrain, biome and decorations - the world is endless yet stable.
 */

export const TILE = 16;
export const CHUNK = 16;
export const WORLD_SEED = 20261126;

export function hash2(x, y, seed = WORLD_SEED) {
  let h = seed ^ Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function smooth(t) { return t * t * (3 - 2 * t); }
export function valueNoise(x, y, seed) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = smooth(x - xi), yf = smooth(y - yi);
  const a = hash2(xi, yi, seed), b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed), d = hash2(xi + 1, yi + 1, seed);
  return a + (b - a) * xf + (c - a) * yf + (a - b - c + d) * xf * yf;
}
export function fbm(x, y, seed, octaves = 3) {
  let v = 0, amp = 0.55, freq = 1, norm = 0;
  for (let i = 0; i < octaves; i++) { v += valueNoise(x * freq, y * freq, seed + i * 101) * amp; norm += amp; amp *= 0.5; freq *= 2.1; }
  return v / norm;
}

/**
 * BIOMES (v1.3 Deep Color overhaul): every surface is a multi-step
 * hue-shifted ramp, deep jewel shadows -> warm bright crests, blended
 * per-pixel with ordered dithering in the chunk baker. No flat fills.
 * ground/dirt/shore: 7/3/3-step ramps (dark -> light).
 * waterRamp: 5 steps (shallow -> abyss).
 */
export const BIOMES = {
  meadow:   { id: 'meadow', name: 'Whispering Meadow', ground: ['#2a5a38', '#316a3d', '#3a7a44', '#468c4c', '#559f53', '#68b45a', '#82c966'], dirt: ['#4a2c26', '#5c3a30', '#6f483a'], shore: ['#6b4a30', '#825f3d', '#9c774e'], accent: '#84b865', waterRamp: ['#3f9ad6', '#2f7fc4', '#256aa8', '#1d4d80', '#142f57'], enemy: 'slime', boss: 'kingslime', weather: ['clear', 'clear', 'rain', 'fireflies'] },
  badlands: { id: 'badlands', name: 'Amber Badlands', ground: ['#7a3f1c', '#8f5226', '#a8642f', '#bf763a', '#d18a48', '#e0a05c', '#eeb877'], dirt: ['#5e3016', '#74401f', '#8a522a'], shore: ['#caa06a', '#dbb47e', '#ecd09c'], accent: '#ffc94d', waterRamp: ['#4fb3c4', '#3d94a8', '#2f7585', '#1f545e', '#14383f'], enemy: 'scorpion', boss: 'matriarch', weather: ['clear', 'clear', 'embers', 'embers'] },
  tundra:   { id: 'tundra', name: 'Frostpeak Tundra', ground: ['#8fa8c4', '#a8bed6', '#bfd4ea', '#d3e6f5', '#e2f1fc', '#eef9ff', '#ffffff'], dirt: ['#5e6b80', '#74839a', '#8d9cb5'], shore: ['#c4d6ea', '#dcebf8', '#eef9ff'], accent: '#9fd8ff', waterRamp: ['#6fc4ff', '#57b7ff', '#3d94d8', '#2a6cb0', '#1d4d80'], enemy: 'wolf', boss: 'frostalpha', weather: ['clear', 'snow', 'snow', 'blizzard'] },
  mire:     { id: 'mire', name: 'Twilight Mire', ground: ['#16241c', '#1d3023', '#26402e', '#2f5238', '#3d6b47', '#527f57', '#6f9a6d'], dirt: ['#1c1a24', '#28222f', '#372e3d'], shore: ['#3d5c3a', '#527a4a', '#6f9a5e'], accent: '#4ef2ff', waterRamp: ['#2f8a80', '#2a6e6a', '#1f5450', '#173f42', '#0f2b30'], enemy: 'witch', boss: 'witchqueen', weather: ['clear', 'rain', 'fireflies', 'fireflies'] },
  void:     { id: 'void', name: 'Void Rift', ground: ['#120c1e', '#180f2a', '#1f1436', '#281b47', '#33235c', '#402d75', '#523f96'], dirt: ['#2a1240', '#38195c', '#4a247a'], shore: ['#4a1c66', '#5e2485', '#7a33a8'], accent: '#c792ff', waterRamp: ['#5e2a94', '#4a2a7a', '#381f5e', '#281447', '#180c2e'], enemy: 'anomaly', boss: 'boss', weather: ['clear', 'embers', 'voidstorm', 'voidstorm'] },
};

export const CAVE_BIOME = { id: 'cave', name: 'The Sunken Deep', ground: ['#17130f', '#1d1812', '#241d16', '#2c241b', '#352b20', '#3f3325', '#4a3b2a'], dirt: ['#241a12', '#2e2117', '#3a2a1c'], shore: ['#241d16', '#2c241b', '#352b20'], accent: '#4ef2ff', waterRamp: ['#1d2b3a', '#182433', '#131c29', '#0e141f', '#090d14'], enemy: 'slime', boss: null, weather: ['clear'] };

/**
 * Depth mode: while the player is inside a cave, the same generator
 * serves cavern terrain instead of the surface. The cave lives at far
 * coordinates; its layout derives from the entrance's seed, so the same
 * entrance always opens into the same cave. Walls are an fbm threshold
 * (organic caverns, wide chambers where the noise dips), with a forced
 * clearing around the entry anchor.
 */
let DEPTH = null;
export function setDepth(d) { DEPTH = d; }
export function isDepth() { return !!DEPTH; }
export function depthInfo() { return DEPTH; }
export function caveWallAt(tx, ty) {
  if (!DEPTH) return false;
  const dax = tx - DEPTH.ax, day = ty - DEPTH.ay;
  if (dax * dax + day * day < 20) return false;
  return fbm(tx * 0.055, ty * 0.055, DEPTH.seed, 3) > 0.52;
}

/** Surface altitude in metres-ish: negative in the lowlands, high on ridges. */
export function altitudeAt(tx, ty) {
  return Math.round((elevationAt(tx, ty) - 0.34) * 160);
}

/** Biome at a world tile, from large-scale temperature/moisture noise. */
export function biomeAt(tx, ty) {
  if (DEPTH) return CAVE_BIOME;
  const temp = fbm(tx * 0.004, ty * 0.004, 777, 3);
  const moist = fbm(tx * 0.003333 + 40, ty * 0.003333 - 25, 31337, 3);
  const weird = fbm(tx * 0.002667 - 90, ty * 0.002667 + 60, 555, 2);
  if (weird > 0.72) return BIOMES.void;
  if (temp < 0.36) return BIOMES.tundra;
  if (temp > 0.62 && moist < 0.52) return BIOMES.badlands;
  if (moist > 0.60) return BIOMES.mire;
  return BIOMES.meadow;
}

/** Elevation drives ponds/lakes: low = water. */
export function elevationAt(tx, ty) {
  return fbm(tx * 0.02, ty * 0.02, 4242, 3);
}
export function isWater(tx, ty) {
  if (DEPTH) return false;
  return elevationAt(tx, ty) < 0.34;
}

/**
 * Ground tile descriptor (AAA Bible Section 4: NO checkerboard).
 * The shade band comes from large-scale continuous macro noise, so the
 * terrain forms organic patches instead of alternating tiles. Worn dirt
 * patches and sandy shore rings are separate noise/edge layers.
 */
export function groundAt(tx, ty) {
  if (DEPTH) {
    const n = fbm(tx * 0.045, ty * 0.045, DEPTH.seed + 7, 3);
    return { biome: CAVE_BIOME, water: false, cave: true, caveWall: caveWallAt(tx, ty), variant: n < 0.4 ? 0 : n < 0.55 ? 1 : n < 0.7 ? 2 : 3, sparkle: hash2(tx, ty, 7) > 0.9, dirt: false, dirtF: 0, shore: false, macro: n, elev: 0.5, depth: 0 };
  }
  const biome = biomeAt(tx, ty);
  const water = isWater(tx, ty);
  const macro = fbm(tx * 0.045, ty * 0.045, 2020, 3);
  const variant = macro < 0.40 ? 0 : macro < 0.50 ? 1 : macro < 0.60 ? 2 : 3;
  const dirtF = fbm(tx * 0.03 + 9, ty * 0.03 - 4, 909, 2);
  const dirt = !water && dirtF > 0.665;
  const elev = elevationAt(tx, ty);
  const shore = !water && elev < 0.372;
  const sparkle = hash2(tx, ty, 7) > 0.86;
  // v1.3 continuous values for dithered ramp baking
  const depth = water ? Math.max(0, Math.min(1, (0.34 - elev) / 0.11)) : 0;
  return { biome, water, variant, sparkle, dirt, dirtF, shore, macro, elev, depth };
}

export const NODE_TYPES = {
  tree:     { sprite: 'oak0', hp: 30, skill: 'foraging', tool: 'axe', drops: { wood: [2, 4] }, name: 'Elder Oak' },
  tree_hive: { sprite: 'tree_hive', hp: 40, skill: 'foraging', tool: 'axe', drops: { wood: [3, 5], honeycomb: [1, 2], honey: [1, 2] }, name: 'Hive Oak' },
  pine:     { sprite: 'snowpine0', hp: 34, skill: 'foraging', tool: 'axe', drops: { pinewood: [2, 4] }, name: 'Frost Pine' },
  deserttree: { sprite: 'dtree_acacia', hp: 30, skill: 'foraging', tool: 'axe', drops: { wood: [2, 4] }, name: 'Desert Tree' },
  swamptree:  { sprite: 'stree_willow', hp: 34, skill: 'foraging', tool: 'axe', drops: { wood: [2, 4], mushroom: [0, 2] }, name: 'Swamp Tree' },
  voidtree: { sprite: 'voidtree0', hp: 44, skill: 'foraging', tool: 'axe', drops: { wood: [2, 3], astral_shard: [0, 1] }, name: 'Voidwood Tree' },
  starflower: { sprite: 'starflower0', hp: 8, skill: 'foraging', tool: 'axe', drops: { star_petal: [1, 2], herb: [0, 1] }, name: 'Starflower' },
  frostbloom: { sprite: 'frostbloom0', hp: 8, skill: 'foraging', tool: 'axe', drops: { ice_rose: [1, 2], herb: [0, 1] }, name: 'Frostbloom' },
  moonlotus: { sprite: 'moonlotus0', hp: 8, skill: 'foraging', tool: 'axe', drops: { moon_petal: [1, 2] }, name: 'Moon Lotus' },
  glowcap:  { sprite: 'glowcap0', hp: 14, skill: 'foraging', tool: 'axe', drops: { mushroom: [1, 3], crystal: [0, 1] }, name: 'Glowcap' },
  runestone: { sprite: 'runestone0', hp: 60, skill: 'mining', tool: 'pick', drops: { rune_shard: [1, 2], stone: [1, 2] }, name: 'Rune Stone' },
  embercrystal: { sprite: 'embercrystal0', hp: 52, skill: 'mining', tool: 'pick', drops: { ember_shard: [1, 3] }, name: 'Ember Crystal' },
  rock:     { sprite: 'rock0', hp: 26, skill: 'mining', tool: 'pick', drops: { stone: [2, 3] }, name: 'Rock' },
  copper:   { sprite: 'ore_copper0', hp: 34, skill: 'mining', tool: 'pick', drops: { copper_ore: [2, 3], stone: [0, 1] }, name: 'Copper Vein' },
  iron:     { sprite: 'ore_iron0', hp: 46, skill: 'mining', tool: 'pick', drops: { iron_ore: [2, 3], stone: [0, 1] }, name: 'Iron Vein' },
  gold:     { sprite: 'ore_gold0', hp: 58, skill: 'mining', tool: 'pick', drops: { gold_ore: [1, 3] }, name: 'Gold Vein' },
  crystal:  { sprite: 'crystal0', hp: 50, skill: 'mining', tool: 'pick', drops: { crystal: [1, 2] }, name: 'Crystal Cluster' },
  cryo:     { sprite: 'cryo0', hp: 50, skill: 'mining', tool: 'pick', drops: { crystal: [1, 3] }, name: 'Cryo Crystal' },
  shard:    { sprite: 'shard0', hp: 66, skill: 'mining', tool: 'pick', drops: { astral_shard: [1, 2] }, name: 'Astral Shard' },
  hitree:   { sprite: 'etree_hi0', hp: 36, skill: 'foraging', tool: 'axe', drops: { wood: [2, 4], pinewood: [0, 2] }, name: 'Highland Tree' },
  lotree:   { sprite: 'etree_lo0', hp: 30, skill: 'foraging', tool: 'axe', drops: { wood: [2, 4], herb: [0, 2] }, name: 'Lowland Tree' },
  bush:     { sprite: 'bush0', hp: 10, skill: 'foraging', tool: 'axe', drops: { berry: [1, 3], herb: [0, 1] }, name: 'Berry Bush' },
  mushroom: { sprite: 'mushroom0', hp: 12, skill: 'foraging', tool: 'axe', drops: { mushroom: [1, 2], herb: [1, 2] }, name: 'Spirit Shroom' },
  cactus:   { sprite: 'cactus0', hp: 20, skill: 'foraging', tool: 'axe', drops: { herb: [1, 2], seed: [0, 1] }, name: 'Amber Cactus' },
  chest:    { sprite: 'chest0', hp: 1, skill: null, tool: null, drops: {}, name: 'Treasure Chest', chest: true },
  waystone: { sprite: 'waystone0', hp: 9999, skill: null, tool: null, drops: {}, name: 'Ancient Waystone', interact: 'waystone' },
  shrine:   { sprite: 'shrine0', hp: 9999, skill: null, tool: null, drops: {}, name: 'Dungeon Shrine', interact: 'shrine' },
  altar:    { sprite: 'altar0', hp: 9999, skill: null, tool: null, drops: {}, name: 'Boss Altar', interact: 'altar' },
};

const BIOME_NODES = {
  meadow:   [['tree', 0.055], ['bush', 0.03], ['starflower', 0.012], ['rock', 0.016], ['copper', 0.010], ['runestone', 0.002]],
  badlands: [['deserttree', 0.028], ['cactus', 0.035], ['rock', 0.03], ['copper', 0.02], ['iron', 0.014], ['embercrystal', 0.010], ['gold', 0.006], ['runestone', 0.002]],
  tundra:   [['pine', 0.05], ['frostbloom', 0.012], ['rock', 0.02], ['cryo', 0.012], ['iron', 0.010]],
  mire:     [['mushroom', 0.04], ['glowcap', 0.02], ['swamptree', 0.035], ['bush', 0.02], ['crystal', 0.008]],
  void:     [['voidtree', 0.03], ['shard', 0.02], ['crystal', 0.016], ['rock', 0.02], ['gold', 0.008], ['runestone', 0.003]],
};

/** Deterministic node placed on a tile, or null. Spawn area is hand-tuned. */
export function nodeAt(tx, ty) {
  if (DEPTH) {
    if (caveWallAt(tx, ty)) return null;
    const r = hash2(tx, ty, 2024);
    if (r < 0.016) return 'glowcap';
    if (r < 0.030) return 'crystal';
    if (r < 0.046) return 'copper';
    if (r < 0.058) return 'iron';
    if (r < 0.066) return 'embercrystal';
    if (r < 0.072) return 'gold';
    if (r < 0.082) return 'rock';
    return null;
  }
  if (isWater(tx, ty)) return null;
  // Moon Lotus blooms on shorelines
  const g = groundAt(tx, ty);
  if (g.shore && hash2(tx, ty, 8181) < 0.05) {
    if (Math.abs(tx - 8) < 2 && Math.abs(ty - 8) < 2) return null;
    return 'moonlotus';
  }
  // guaranteed hook objects right next to spawn (tile 8,8 area)
  if (tx === 10 && ty === 7) return 'tree';
  if (tx === 6 && ty === 10) return 'copper';
  if (tx === 11 && ty === 11) return 'bush';
  const biome = biomeAt(tx, ty);
  const r = hash2(tx, ty, 2024);
  let acc = 0;
  for (const [type, chance] of BIOME_NODES[biome.id]) {
    acc += chance;
    if (r < acc) {
      // keep a clear radius around spawn
      if (Math.abs(tx - 8) < 2 && Math.abs(ty - 8) < 2) return null;
      // elevation dressing: ridges grow highland trees, shores lowland
      // ones — MEADOW ONLY (v2.18 texture fix: the override used to fire
      // in every biome, planting meadow highland/lowland trees inside
      // the tundra, mire, badlands and void)
      if (type === 'tree' && biome.id === 'meadow') {
        const el = elevationAt(tx, ty);
        if (el > 0.52) return 'hitree';
        if (el < 0.40 && hash2(tx, ty, 5150) < 0.5) return 'lotree';
      }
      // rare: a meadow oak that grew around a wild hive (about 1 in 14 oaks)
      if (type === 'tree' && biome.id === 'meadow' && hash2(tx, ty, 9182) < 0.07) return 'tree_hive';
      return type;
    }
  }
  // rare structures, deterministic per tile but sparse
  const s = hash2(tx, ty, 60606);
  if (s > 0.99965) return 'altar';
  if (s > 0.9993) return 'shrine';
  // (v2.13: no wild waystones — a waystone exists only in a village,
  // exactly one per village, at its plaza.)
  if (s > 0.9978) return 'chest';
  return null;
}

/** Deterministic social landmarks: a few safe hubs break up the endless wilderness. */
export function settlementAt(cx, cy) {
  if (DEPTH) return null;
  const tx = cx * CHUNK + 8, ty = cy * CHUNK + 8;
  const biome = biomeAt(tx, ty);
  if (cx === 0 && cy === 0) return { kind: 'village', name: 'Mossroot Village', biome: biome.id, seed: hash2(cx, cy, 88117) };
  const r = hash2(cx, cy, 88117), names = {
    meadow: ['Thistlewick', 'Mossroot'], badlands: ['Suncairn', 'Amberwatch'],
    tundra: ['Frostmere', 'Pinehollow'], mire: ['Gloamfen', 'Wispstead'], void: ['Starfall', 'Echovale'],
  }[biome.id] || ['Wayfarer'];
  // Ruins are a separate, uncommon POI class and are deterministic by chunk.
  if (r > 0.994) return { kind: 'ruins', name: `${biome.id === 'void' ? 'Astral' : 'Elder'} Ruins`, biome: biome.id, seed: hash2(cx, cy, 88118) };
  if (r > 0.988) return { kind: 'city', name: `${names[0]} Reach`, biome: biome.id, seed: hash2(cx, cy, 88118) };
  if (r > 0.955) return { kind: 'village', name: `${names[1]} ${biome.id === 'badlands' ? 'Outpost' : 'Village'}`, biome: biome.id, seed: hash2(cx, cy, 88118) };
  return null;
}

/** Chest loot table rolled deterministically when a chest is generated. */
export function chestLoot(tx, ty) {
  const rng = mulberry32((tx * 73856093) ^ (ty * 19349663) ^ WORLD_SEED);
  const loot = { gold: 15 + Math.floor(rng() * 40), gems: rng() > 0.55 ? 1 + Math.floor(rng() * 3) : 0, items: {} };
  const pool = ['potion_hp', 'crystal', 'gold_ore', 'iron_bar', 'herb', 'seed', 'star_petal', 'rune_shard', 'ember_shard', 'moon_petal', 'ice_rose'];
  const pick = pool[Math.floor(rng() * pool.length)];
  loot.items[pick] = 1 + Math.floor(rng() * 2);
  if (rng() > 0.8) loot.items['astral_shard'] = 1;
  return loot;
}
