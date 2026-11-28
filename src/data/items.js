/** Item, gear, affix, recipe and building data for Aetheria Pixels. */

export const RARITIES = {
  common:   { name: 'Bronze',   color: '#eda963', mult: 1.0,  affixes: 0, weight: 560 },
  uncommon: { name: 'Silver',   color: '#e8ecf5', mult: 1.25, affixes: 1, weight: 270 },
  rare:     { name: 'Gold',     color: '#ffd24d', mult: 1.6,  affixes: 2, weight: 115 },
  mythic:   { name: 'Platinum', color: '#8ff2e0', mult: 2.2,  affixes: 3, weight: 42 },
  astral:   { name: 'Diamond',  color: '#a8dcff', mult: 3.1,  affixes: 4, weight: 13 },
};
export const RARITY_ORDER = ['common', 'uncommon', 'rare', 'mythic', 'astral'];

export const ITEMS = {
  wood:      { name: 'Oak Wood', icon: 'icon_wood', desc: 'Sturdy timber from meadow oaks.' },
  pinewood:  { name: 'Pine Wood', icon: 'ai_pine', desc: 'Resin-scented tundra pine.' },
  stone:     { name: 'Stone', icon: 'icon_stone', desc: 'Rough building stone.' },
  copper_ore:{ name: 'Copper Ore', icon: 'icon_ore', desc: 'Warm-toned raw copper.' },
  iron_ore:  { name: 'Iron Ore', icon: 'ai_ironore', desc: 'Heavy raw iron.' },
  gold_ore:  { name: 'Gold Ore', icon: 'ai_goldore', desc: 'Raw gold, soft and bright.' },
  copper_bar:{ name: 'Copper Bar', icon: 'ai_bar_cu', desc: 'Smelted copper ingot.' },
  iron_bar:  { name: 'Iron Bar', icon: 'ai_bar_fe', desc: 'Smelted iron ingot.' },
  gold_bar:  { name: 'Gold Bar', icon: 'icon_bar', desc: 'Smelted gold ingot.' },
  berry:     { name: 'Wild Berry', icon: 'icon_berry', heal: 12, desc: 'Sweet snack. Restores 12 HP.' },
  honey:     { name: 'Honey', icon: 'icon_honey', heal: 25, desc: 'Golden and soothing. Restores 25 HP.' },
  honeycomb: { name: 'Honeycomb', icon: 'icon_honeycomb', desc: 'Waxy comb from a wild hive. Crafting material.' },
  royal_jelly: { name: 'Royal Jelly', icon: 'icon_royal_jelly', heal: 80, buff: { stat: 'speed', mult: 1.25, secs: 15 }, desc: 'Food of queens. Restores 80 HP and quickens your step.' },
  thorn_stinger: { name: 'Thorn Stinger', icon: 'icon_thorn_stinger', desc: 'A hornet’s barbed sting. Sells well; crafting material.' },
  antidote:  { name: 'Antidote', icon: 'icon_antidote', cure: true, desc: 'Cures bee and hornet poison instantly.' },
  herb:      { name: 'Glow Herb', icon: 'icon_herb', desc: 'Bioluminescent mire herb.' },
  seed:      { name: 'Golden Seed', icon: 'ai_seed', desc: 'Rare seed dropped by ancient trees.' },
  crystal:   { name: 'Cryo Crystal', icon: 'icon_crystal', desc: 'A crystal that hums with cold.' },
  mushroom:  { name: 'Spirit Shroom', icon: 'icon_mushroom', heal: 22, desc: 'Restores 22 HP and clears the mind.' },
  fish:      { name: 'Pixel Trout', icon: 'icon_fish', heal: 16, desc: 'Restores 16 HP.' },
  spirit_koi:{ name: 'Spirit Koi', icon: 'ai_koi', desc: 'A shimmering koi from spirit ponds.' },
  astral_shard:{ name: 'Astral Shard', icon: 'ai_astral', desc: 'A fragment of the Void Rift.' },
  slime_gel: { name: 'Slime Gel', icon: 'ai_gel', desc: 'Bouncy alchemy ingredient.' },
  scorpion_shell:{ name: 'Scorpion Shell', icon: 'icon_generic', desc: 'Tough amber chitin.' },
  wolf_pelt: { name: 'Frost Wolf Pelt', icon: 'icon_generic', desc: 'Warm, snow-white pelt.' },
  witch_hat: { name: 'Bog Witch Hat', icon: 'icon_generic', desc: 'Smells of swamp and secrets.' },
  potion_hp: { name: 'Health Potion', icon: 'flask_hp', heal: 60, desc: 'Restores 60 HP.' },
  potion_swift:{ name: 'Swift Potion', icon: 'flask_swift', buff: { stat: 'speed', mult: 1.35, secs: 90 }, desc: '+35% move speed for 90s.' },
  potion_might:{ name: 'Might Potion', icon: 'flask_might', buff: { stat: 'damage', mult: 1.4, secs: 90 }, desc: '+40% damage for 90s.' },
  potion_luck:{ name: 'Luck Potion', icon: 'flask_luck', buff: { stat: 'luck', mult: 1.8, secs: 120 }, desc: 'Better drops for 120s.' },
  star_petal:{ name: 'Star Petal', icon: 'icon_starpetal', heal: 30, desc: 'A petal that fell from the sky. Restores 30 HP.' },
  rune_shard:{ name: 'Rune Shard', icon: 'icon_rune', desc: 'A stone fragment humming with old magic.' },
  ember_shard:{ name: 'Ember Shard', icon: 'icon_ember', desc: 'Warm to the touch, forever.' },
  ice_rose:  { name: 'Ice Rose', icon: 'icon_rose', desc: 'A rose frozen mid-bloom. Never wilts.' },
  moon_petal:{ name: 'Moon Petal', icon: 'icon_lotus', desc: 'It glows faintly at night.' },
  elixir_star:{ name: 'Starlight Elixir', icon: 'flask_elixir', heal: 120, buff: { stat: 'luck', mult: 1.6, secs: 120 }, desc: 'Restores 120 HP and blesses your luck for 120s.' },
  potion_fury:{ name: 'Fury Draught', icon: 'flask_fury', buff: { stat: 'damage', mult: 1.6, secs: 75 }, desc: '+60% damage for 75s. Tastes like embers.' },
  gem:       { name: 'Aether Gem', icon: 'icon_gem', desc: 'Currency of wandering merchants.' },
};

export const GEAR_BASES = {
  sword:  { name: 'Sword', icon: 'icon_sword_t2', slot: 'weapon', stat: 'damage', tiers: [
    { mat: 'wood', label: 'Wooden', base: 6, cost: { wood: 6 } },
    { mat: 'copper_bar', label: 'Copper', base: 10, cost: { copper_bar: 4, wood: 2 } },
    { mat: 'iron_bar', label: 'Iron', base: 16, cost: { iron_bar: 4, wood: 2 } },
    { mat: 'gold_bar', label: 'Golden', base: 24, cost: { gold_bar: 4, crystal: 1 } },
    { mat: 'astral_shard', label: 'Astral', base: 38, cost: { astral_shard: 4, gold_bar: 2 } },
  ]},
  pickaxe:{ name: 'Pickaxe', icon: 'icon_pickaxe_t2', slot: 'pick', stat: 'minePower', tiers: [
    { mat: 'wood', label: 'Wooden', base: 1, cost: { wood: 5 } },
    { mat: 'copper_bar', label: 'Copper', base: 2, cost: { copper_bar: 3, wood: 2 } },
    { mat: 'iron_bar', label: 'Iron', base: 3, cost: { iron_bar: 3, wood: 2 } },
    { mat: 'gold_bar', label: 'Golden', base: 4, cost: { gold_bar: 3, crystal: 1 } },
    { mat: 'astral_shard', label: 'Astral', base: 6, cost: { astral_shard: 3, gold_bar: 2 } },
  ]},
  axe:    { name: 'Axe', icon: 'icon_axe_t2', slot: 'axe', stat: 'chopPower', tiers: [
    { mat: 'wood', label: 'Wooden', base: 1, cost: { wood: 5 } },
    { mat: 'copper_bar', label: 'Copper', base: 2, cost: { copper_bar: 3, wood: 2 } },
    { mat: 'iron_bar', label: 'Iron', base: 3, cost: { iron_bar: 3, wood: 2 } },
    { mat: 'gold_bar', label: 'Golden', base: 4, cost: { gold_bar: 3, crystal: 1 } },
    { mat: 'astral_shard', label: 'Astral', base: 6, cost: { astral_shard: 3, gold_bar: 2 } },
  ]},
  ring:   { name: 'Ring', icon: 'icon_ring_t1', slot: 'ring', stat: 'luck', tiers: [
    { mat: 'copper_bar', label: 'Copper', base: 0.05, cost: { copper_bar: 2 } },
    { mat: 'iron_bar', label: 'Iron', base: 0.09, cost: { iron_bar: 2 } },
    { mat: 'gold_bar', label: 'Golden', base: 0.15, cost: { gold_bar: 2, crystal: 1 } },
    { mat: 'astral_shard', label: 'Astral', base: 0.25, cost: { astral_shard: 2, gold_bar: 1 } },
  ]},
};

export const AFFIXES = [
  { id: 'chain',   name: 'Chain Lightning', fmt: '+{v}% Chain Lightning on Hit', stat: 'chainChance', min: 6, max: 30, slots: ['weapon', 'ring'] },
  { id: 'ore',     name: 'Ore Seeker', fmt: '+{v}% Ore Yield', stat: 'oreYield', min: 8, max: 40, slots: ['pick', 'ring'] },
  { id: 'timber',  name: 'Timber Fury', fmt: '+{v}% Wood Yield', stat: 'woodYield', min: 8, max: 40, slots: ['axe', 'ring'] },
  { id: 'vamp',    name: 'Vampiric', fmt: '{v}% Vampiric Soul Strike', stat: 'vampiric', min: 2, max: 10, slots: ['weapon'] },
  { id: 'meteor',  name: 'Meteor Finisher', fmt: '{v}% Meteor Finisher Chance', stat: 'meteorChance', min: 2, max: 9, slots: ['weapon'] },
  { id: 'crit',    name: 'Deadeye', fmt: '+{v}% Critical Chance', stat: 'critChance', min: 3, max: 15, slots: ['weapon', 'ring'] },
  { id: 'swift',   name: 'Swiftwind', fmt: '+{v}% Move Speed', stat: 'speedPct', min: 3, max: 12, slots: ['ring', 'axe', 'pick'] },
  { id: 'greed',   name: 'Greedy', fmt: '+{v}% Gold from Monsters', stat: 'goldPct', min: 10, max: 45, slots: ['ring', 'weapon'] },
  { id: 'xp',      name: 'Sage', fmt: '+{v}% Skill XP Gain', stat: 'xpPct', min: 5, max: 25, slots: ['ring', 'pick', 'axe', 'weapon'] },
  { id: 'tough',   name: 'Stoneskin', fmt: '+{v} Max HP', stat: 'maxHp', min: 8, max: 45, slots: ['ring'] },
];

/**
 * ELEMENTS (v1.2): 20 elemental identities in the style of classic
 * fantasy blade collections. Any sword can be INFUSED with one element
 * (craft panel); the 20 named BLADES below carry a stronger fixed proc.
 * kind: dot | slow | chain | drain | burst | extra | wisp | gold
 */
export const ELEMENTS = {
  shadow:  { name: 'Shadow',   c1: '#dfe8ff', c2: '#5a7bff', c3: '#232c5e', glow: '#5a7bff', kind: 'drain', chance: 0.24, power: 0.4, desc: 'Drains life into you.', cost: { rune_shard: 2, astral_shard: 1 } },
  light:   { name: 'Light',    c1: '#ffffff', c2: '#ffd6ff', c3: '#c792ff', glow: '#ffd6ff', kind: 'burst', chance: 0.2, power: 0.9, desc: 'Bursts with radiant light.', cost: { star_petal: 2, moon_petal: 1 } },
  insect:  { name: 'Insect',   c1: '#e8ffb0', c2: '#7ab648', c3: '#2f7a3d', glow: '#7ab648', kind: 'dot', chance: 0.3, power: 0.3, dotColor: '#7ab648', desc: 'Venom that keeps biting.', cost: { herb: 3, slime_gel: 2 } },
  ghost:   { name: 'Ghostly',  c1: '#ffffff', c2: '#bfe9ff', c3: '#57b7ff', glow: '#bfe9ff', kind: 'extra', chance: 0.22, power: 1.1, desc: 'A spectral second strike.', cost: { rune_shard: 2, crystal: 1 } },
  lava:    { name: 'Lava',     c1: '#fff3a1', c2: '#ff9d5c', c3: '#ff7b29', glow: '#ff7b29', kind: 'dot', chance: 0.3, power: 0.35, dotColor: '#ff9d5c', desc: 'Sets foes ablaze.', cost: { ember_shard: 3 } },
  snow:    { name: 'Snow',     c1: '#ffffff', c2: '#bfe3ff', c3: '#57b7ff', glow: '#bfe3ff', kind: 'slow', chance: 0.3, power: 0.2, slowF: 0.45, slowDur: 1.6, desc: 'Chills enemies to a crawl.', cost: { ice_rose: 2 } },
  storm:   { name: 'Storm',    c1: '#ffffff', c2: '#ffe07d', c3: '#57b7ff', glow: '#ffe07d', kind: 'chain', chance: 0.24, power: 0.7, desc: 'Lightning leaps between foes.', cost: { rune_shard: 1, crystal: 2 } },
  anchor:  { name: 'Anchor',   c1: '#d8fbff', c2: '#4ef2ff', c3: '#1f6e8c', glow: '#4ef2ff', kind: 'burst', chance: 0.22, power: 0.8, desc: 'A tidal shockwave.', cost: { crystal: 2, ice_rose: 1 } },
  summoned:{ name: 'Summoned', c1: '#ffd6ff', c2: '#ff7ad9', c3: '#8a2be2', glow: '#ff7ad9', kind: 'wisp', chance: 0.2, power: 0.55, desc: 'Calls wisps to strike with you.', cost: { rune_shard: 3 } },
  banished:{ name: 'Banished', c1: '#d8ffd0', c2: '#7ee081', c3: '#7a2be0', glow: '#b04dff', kind: 'extra', chance: 0.2, power: 1.5, desc: 'A void-rending strike.', cost: { astral_shard: 2, rune_shard: 1 } },
  delicate:{ name: 'Delicate', c1: '#ffffff', c2: '#ffd6f5', c3: '#e07bc4', glow: '#ffd6f5', kind: 'extra', chance: 0.35, power: 0.8, desc: 'Feather-light, lands often and deep.', cost: { ice_rose: 1, crystal: 2 } },
  aquatic: { name: 'Aquatic',  c1: '#d8fbff', c2: '#57b7ff', c3: '#2f5fd0', glow: '#57b7ff', kind: 'burst', chance: 0.24, power: 0.75, desc: 'Crashes like a wave.', cost: { crystal: 1, ice_rose: 1, iron_bar: 2 } },
  forest:  { name: 'Forest',   c1: '#fff3a1', c2: '#a8d84d', c3: '#2f7a3d', glow: '#a8d84d', kind: 'slow', chance: 0.26, power: 0.25, slowF: 0.2, slowDur: 1.4, desc: 'Roots tangle their feet.', cost: { star_petal: 1, herb: 3 } },
  bone:    { name: 'Bone',     c1: '#ffffff', c2: '#f2e8d8', c3: '#8c3a5a', glow: '#f2e8d8', kind: 'dot', chance: 0.3, power: 0.32, dotColor: '#ff3b5c', desc: 'Wounds that bleed.', cost: { rune_shard: 1, stone: 6 } },
  floral:  { name: 'Floral',   c1: '#fff3a1', c2: '#ffb443', c3: '#e0483e', glow: '#ffb443', kind: 'burst', chance: 0.22, power: 0.85, desc: 'Explodes in thorn and petal.', cost: { star_petal: 2, ember_shard: 1 } },
  musical: { name: 'Musical',  c1: '#ffffff', c2: '#ffd875', c3: '#3d5c9e', glow: '#ffd875', kind: 'slow', chance: 0.18, power: 0.3, slowF: 0, slowDur: 0.9, desc: 'A note that stops them dancing.', cost: { gold_bar: 2, star_petal: 1 } },
  vampire: { name: 'Vampire',  c1: '#ffd6dd', c2: '#ff3b5c', c3: '#5e1428', glow: '#ff3b5c', kind: 'drain', chance: 0.3, power: 0.55, desc: 'Drinks deep.', cost: { rune_shard: 2, ember_shard: 1 } },
  stone:   { name: 'Stone',    c1: '#ffffff', c2: '#d8d8c8', c3: '#5c5c46', glow: '#d8d8c8', kind: 'burst', chance: 0.2, power: 1.0, desc: 'The ground itself cracks.', cost: { stone: 10, gold_bar: 1 } },
  cosmic:  { name: 'Cosmic',   c1: '#ffffff', c2: '#c792ff', c3: '#4ef2ff', glow: '#c792ff', kind: 'burst', chance: 0.2, power: 1.1, desc: 'A small star, briefly.', cost: { astral_shard: 2, moon_petal: 2 } },
  ornate:  { name: 'Ornate',   c1: '#ffffff', c2: '#ffd875', c3: '#5277b8', glow: '#ffd875', kind: 'gold', chance: 0.3, power: 0.6, desc: 'Royalty pays in gold.', cost: { gold_bar: 4 } },
};

/** The 20 named legendary blades (Tier VI). Bosses drop their themed
 *  pair (30%); the rest are forged at the craft panel. */
export const BLADES = [
  { id: 'umbral_fang', name: 'Umbral Fang', element: 'shadow', dmg: 52, drop: null, cost: { astral_shard: 3, rune_shard: 2 } },
  { id: 'dawnbringer', name: 'Dawnbringer', element: 'light', dmg: 50, drop: null, cost: { star_petal: 3, moon_petal: 2, gold_bar: 2 } },
  { id: 'chitin_reaper', name: 'Chitin Reaper', element: 'insect', dmg: 48, drop: 'matriarch', cost: null },
  { id: 'wraithveil', name: 'Wraithveil', element: 'ghost', dmg: 54, drop: null, cost: { rune_shard: 2, crystal: 3 } },
  { id: 'magmaheart', name: 'Magmaheart', element: 'lava', dmg: 56, drop: null, cost: { ember_shard: 4, gold_bar: 2 } },
  { id: 'winters_kiss', name: "Winter's Kiss", element: 'snow', dmg: 50, drop: 'frostalpha', cost: null },
  { id: 'tempest_arc', name: 'Tempest Arc', element: 'storm', dmg: 52, drop: null, cost: { rune_shard: 2, crystal: 2, gold_bar: 1 } },
  { id: 'tidecaller', name: 'Tidecaller Anchor', element: 'anchor', dmg: 55, drop: null, cost: { crystal: 2, ice_rose: 1, gold_bar: 2 } },
  { id: 'conjurers_oath', name: "Conjurer's Oath", element: 'summoned', dmg: 53, drop: 'witchqueen', cost: null },
  { id: 'voidbanish', name: 'Voidbanish', element: 'banished', dmg: 60, drop: 'boss', cost: null },
  { id: 'rose_quartz', name: 'Rose Quartz Edge', element: 'delicate', dmg: 47, drop: null, cost: { ice_rose: 2, crystal: 2 } },
  { id: 'abyssal_cleaver', name: 'Abyssal Cleaver', element: 'aquatic', dmg: 57, drop: null, cost: { ice_rose: 1, crystal: 2, iron_bar: 3 } },
  { id: 'verdant_oath', name: 'Verdant Oathblade', element: 'forest', dmg: 49, drop: 'kingslime', cost: null },
  { id: 'bonecarver', name: 'Bonecarver', element: 'bone', dmg: 51, drop: 'matriarch', cost: null },
  { id: 'crimson_bloom', name: 'Crimson Bloom', element: 'floral', dmg: 50, drop: 'kingslime', cost: null },
  { id: 'aria_of_echoes', name: 'Aria of Echoes', element: 'musical', dmg: 48, drop: null, cost: { gold_bar: 3, star_petal: 1 } },
  { id: 'bloodletter', name: 'Bloodletter', element: 'vampire', dmg: 54, drop: 'witchqueen', cost: null },
  { id: 'monolith_edge', name: 'Monolith Edge', element: 'stone', dmg: 58, drop: 'frostalpha', cost: null },
  { id: 'starforge', name: 'Starforge Blade', element: 'cosmic', dmg: 62, drop: 'boss', cost: null },
  { id: 'regalia', name: 'Regalia of Kings', element: 'ornate', dmg: 49, drop: null, cost: { gold_bar: 5, rune_shard: 1 } },
];
export const BLADE_BY_ID = Object.fromEntries(BLADES.map((b) => [b.id, b]));

/** Icon key for a gear instance: named blades, elemental aura tiers. */
export function gearIconFor(g) {
  if (!g) return 'icon_generic';
  if (g.blade) return 'blade_' + g.blade;
  if (g.kind === 'ring') return 'icon_ring_t' + Math.min(3, g.tier - 1);
  return `icon_${g.kind}_t${Math.min(4, g.tier - 1)}`;
}

export const RECIPES = [
  { id: 'potion_hp', out: 'potion_hp', count: 1, skill: 'arcane', lvl: 1, cost: { herb: 2, berry: 2 }, label: 'Health Potion' },
  { id: 'antidote', out: 'antidote', count: 1, skill: 'arcane', lvl: 2, cost: { honeycomb: 1, herb: 2 }, label: 'Antidote' },
  { id: 'potion_swift', out: 'potion_swift', count: 1, skill: 'arcane', lvl: 3, cost: { herb: 2, slime_gel: 2 }, label: 'Swift Potion' },
  { id: 'potion_might', out: 'potion_might', count: 1, skill: 'arcane', lvl: 5, cost: { herb: 3, scorpion_shell: 1 }, label: 'Might Potion' },
  { id: 'potion_luck', out: 'potion_luck', count: 1, skill: 'arcane', lvl: 7, cost: { herb: 3, spirit_koi: 1 }, label: 'Luck Potion' },
  { id: 'copper_bar', out: 'copper_bar', count: 1, skill: 'smithing', lvl: 1, cost: { copper_ore: 2 }, label: 'Smelt Copper Bar', smelt: true },
  { id: 'iron_bar', out: 'iron_bar', count: 1, skill: 'smithing', lvl: 2, cost: { iron_ore: 2 }, label: 'Smelt Iron Bar', smelt: true },
  { id: 'gold_bar', out: 'gold_bar', count: 1, skill: 'smithing', lvl: 4, cost: { gold_ore: 2 }, label: 'Smelt Gold Bar', smelt: true },
  { id: 'elixir_star', out: 'elixir_star', count: 1, skill: 'arcane', lvl: 6, cost: { star_petal: 2, moon_petal: 1 }, label: 'Starlight Elixir' },
  { id: 'potion_fury', out: 'potion_fury', count: 1, skill: 'arcane', lvl: 8, cost: { ember_shard: 2, herb: 2 }, label: 'Fury Draught' },
];

export const BUILD_DEFS = {
  floor:    { name: 'Wood Floor', icon: 'floor0', cost: { wood: 1 }, desc: 'Cozy wooden flooring.', light: 0 },
  wall:     { name: 'Stone Wall', icon: 'wall0', cost: { stone: 2 }, desc: 'Blocks monsters. Solid cover.', light: 0, solid: true },
  chest:    { name: 'Storage Chest', icon: 'chest0', cost: { wood: 8 }, desc: 'Machines deposit loot here.', light: 0 },
  torch:    { name: 'Torch', icon: 'torch0', cost: { wood: 2, slime_gel: 1 }, desc: 'Warm light against the night.', light: 52 },
  campfire: { name: 'Campfire', icon: 'campfire0', cost: { wood: 6, stone: 4 }, desc: 'Heal nearby. Rest to skip the night.', light: 74 },
  quarry:   { name: 'Auto-Quarry', icon: 'quarrybot0', cost: { iron_bar: 3, stone: 8 }, desc: 'Drone that mines nearby nodes.', light: 0, machine: 'quarry', radius: 5, rate: 6 },
  lumberbot:{ name: 'Lumber Bot', icon: 'lumberbot0', cost: { iron_bar: 3, wood: 8 }, desc: 'Drone that chops nearby trees.', light: 0, machine: 'lumber', radius: 5, rate: 6 },
  smelter:  { name: 'Arcane Smelter', icon: 'smelter0', cost: { iron_bar: 4, stone: 10 }, desc: 'Auto-smelts ore from your bag.', light: 40, machine: 'smelter', rate: 7 },
  cauldron: { name: 'Alchemy Cauldron', icon: 'cauldron0', cost: { iron_bar: 3, crystal: 2 }, desc: 'Auto-brews health potions from herbs.', light: 36, machine: 'cauldron', rate: 11 },
  tesla:    { name: 'Tesla Turret', icon: 'tesla0', cost: { gold_bar: 2, crystal: 2 }, desc: 'Zaps monsters near your base.', light: 44, machine: 'turret', radius: 4.5, rate: 1.1, damage: 14, sfx: 'lightning' },
  flameturret:{ name: 'Flame Turret', icon: 'flameturret0', cost: { gold_bar: 2, scorpion_shell: 3 }, desc: 'Burns monsters near your base.', light: 48, machine: 'turret', radius: 4, rate: 0.9, damage: 18, sfx: 'meteor' },
  waystone: { name: 'Waystone', icon: 'waystone0', cost: { stone: 12, crystal: 3 }, desc: 'Fast-travel anchor. Interact to travel.', light: 58 },
};
export const BUILD_ORDER = ['floor', 'wall', 'chest', 'torch', 'campfire', 'quarry', 'lumberbot', 'smelter', 'cauldron', 'tesla', 'flameturret']; // v2.13: waystone is village-only, not buildable

export const SHOP_STOCK = [
  { item: 'potion_hp', price: 30, cur: 'gold' },
  { item: 'berry', price: 4, cur: 'gold' },
  { item: 'herb', price: 9, cur: 'gold' },
  { item: 'seed', price: 45, cur: 'gold' },
  { item: 'crystal', price: 2, cur: 'gem' },
  { item: 'astral_shard', price: 6, cur: 'gem' },
  { item: 'elixir_star', price: 9, cur: 'gem' },
  { item: 'rune_shard', price: 55, cur: 'gold' },
];
// Per-trader buy prices (v2.8): what each profession charges for its stock.
// The general trader's row mirrors SHOP_STOCK. Traders also pay +50% for
// goods in their specialty (see TRADER_TYPES.buys in systems/traders.js).
export const TRADER_PRICES = {
  general: { potion_hp: 30, berry: 4, herb: 9, seed: 45, crystal: 2, astral_shard: 6, elixir_star: 9, rune_shard: 55 },
  smith: { copper_bar: 18, iron_bar: 28, gold_bar: 55, potion_hp: 34 },
  herbalist: { herb: 7, antidote: 24, potion_hp: 28, mushroom: 11, elixir_star: 8 },
  grocer: { berry: 3, fish: 9, honey: 14, seed: 40, potion_hp: 30 },
  fisher: { fish: 6, spirit_koi: 40, antidote: 26, berry: 4 },
  jeweler: { crystal: 2, astral_shard: 5, rune_shard: 48, gem: 34, elixir_star: 9 },
};
export const PRICE_CUR = { crystal: 'gem', astral_shard: 'gem', elixir_star: 'gem' };

export const SELL_PRICES = { wood: 2, pinewood: 3, stone: 2, copper_ore: 5, iron_ore: 8, gold_ore: 16, copper_bar: 13, iron_bar: 20, gold_bar: 40, berry: 2, herb: 5, seed: 22, crystal: 26, mushroom: 9, fish: 7, spirit_koi: 34, astral_shard: 60, slime_gel: 4, scorpion_shell: 14, wolf_pelt: 18, witch_hat: 22, gem: 30, star_petal: 18, rune_shard: 30, ember_shard: 24, ice_rose: 28, moon_petal: 20, honey: 12, honeycomb: 16, royal_jelly: 48, thorn_stinger: 22, antidote: 20 };
