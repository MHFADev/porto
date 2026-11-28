/**
 * Six independent Mastery Skills (Lv. 1 to infinity) with milestone
 * perks, plus the Astral Ascension prestige loop and Constellation.
 */

export const SKILL_DEFS = {
  combat:   { name: 'Combat', icon: '⚔', desc: 'Crits, combo speed, dash & elemental overload.' },
  mining:   { name: 'Mining', icon: '⛏', desc: 'Ore yield, double drops, seismic shockwaves.' },
  foraging: { name: 'Foraging & Woodcutting', icon: '🌲', desc: 'Move speed, golden seeds, bigger harvests.' },
  fishing:  { name: 'Fishing & Spirit-Catching', icon: '🎣', desc: 'Rare catches, spirit koi, sunken chests.' },
  smithing: { name: 'Smithing & Crafting', icon: '🔨', desc: 'Better rarity rolls, cheaper crafting.' },
  arcane:   { name: 'Arcane Automation', icon: '✦', desc: 'Faster, wider machines & stronger potions.' },
};

export function xpForLevel(level) { return Math.floor(40 * Math.pow(level, 1.55)); }

export class Skills {
  constructor() {
    this.data = {};
    for (const id of Object.keys(SKILL_DEFS)) this.data[id] = { xp: 0, level: 1 };
    this.onLevelUp = null; // (skillId, level) => void
  }
  addXP(id, amount) {
    const s = this.data[id]; if (!s) return 0;
    s.xp += amount;
    let leveled = 0;
    while (s.xp >= xpForLevel(s.level)) { s.xp -= xpForLevel(s.level); s.level++; leveled++; }
    if (leveled && this.onLevelUp) this.onLevelUp(id, s.level);
    return leveled;
  }
  level(id) { return this.data[id] ? this.data[id].level : 1; }
  progress(id) { const s = this.data[id]; return { xp: s.xp, need: xpForLevel(s.level), level: s.level }; }
  totalLevel() { return Object.values(this.data).reduce((a, s) => a + s.level, 0); }

  // ---- milestone perks (every 10 levels unlocks the next tier) ----
  perkTier(id) { return Math.floor(this.level(id) / 10); }
  critChance() { return 0.05 + this.perkTier('combat') * 0.02; }
  dashCooldown() { return Math.max(0.7, 1.6 - this.perkTier('combat') * 0.15); }
  oreYieldMult() { return 1 + this.perkTier('mining') * 0.15; }
  doubleDropChance() { return this.perkTier('mining') * 0.06; }
  seismicChance() { return this.perkTier('mining') * 0.05; }
  moveSpeedMult() { return 1 + this.perkTier('foraging') * 0.04; }
  goldenSeedChance() { return 0.01 + this.perkTier('foraging') * 0.01; }
  rareFishChance() { return 0.08 + this.perkTier('fishing') * 0.05; }
  rarityBonus() { return this.perkTier('smithing') * 6; } // shifts rarity weights
  craftDiscount() { return Math.min(0.4, this.perkTier('smithing') * 0.07); }
  machineSpeedMult() { return 1 + this.perkTier('arcane') * 0.18; }
  machineRadiusBonus() { return this.perkTier('arcane'); }

  serialize() { return JSON.parse(JSON.stringify(this.data)); }
  load(obj) { if (obj) for (const id of Object.keys(SKILL_DEFS)) if (obj[id]) this.data[id] = { xp: obj[id].xp || 0, level: obj[id].level || 1 }; }
}

export const CONSTELLATION = [
  { id: 'might', name: 'Star of Might', desc: '+8% damage per point', max: 5, stat: 'damagePct', per: 0.08 },
  { id: 'vigor', name: 'Star of Vigor', desc: '+15 max HP per point', max: 5, stat: 'maxHp', per: 15 },
  { id: 'greed', name: 'Star of Greed', desc: '+10% gold per point', max: 5, stat: 'goldPct', per: 0.10 },
  { id: 'wisdom', name: 'Star of Wisdom', desc: '+8% skill XP per point', max: 5, stat: 'xpPct', per: 0.08 },
  { id: 'swiftness', name: 'Star of Swiftness', desc: '+4% move speed per point', max: 5, stat: 'speedPct', per: 0.04 },
  { id: 'fortune', name: 'Star of Fortune', desc: '+6% rare drop luck per point', max: 5, stat: 'luckPct', per: 0.06 },
];

/** Simple, cool rank ladders (v2.9.1). World ranks name each ascension
 * tier; mastery ranks title every 10 skill levels. */
export const WORLD_RANKS = ['Dawn', 'Ember', 'Tempest', 'Eclipse', 'Void', 'Astral', 'Eternal'];
export function worldRankName(tier) {
  if (tier <= WORLD_RANKS.length) return WORLD_RANKS[Math.max(0, tier - 1)];
  return 'Eternal ' + (tier - WORLD_RANKS.length + 1);
}
export const MASTERY_RANKS = ['Novice', 'Adept', 'Expert', 'Master', 'Grandmaster', 'Legend'];
export function masteryRank(level) {
  return MASTERY_RANKS[Math.min(MASTERY_RANKS.length - 1, Math.floor(level / 10))];
}

export class Ascension {
  constructor() { this.worldTier = 1; this.stars = 0; this.nodes = {}; }
  canAscend(totalLevel) { return totalLevel >= 60; }
  requirement() { return 60; }
  ascend(totalLevel) {
    if (!this.canAscend(totalLevel)) return null;
    const gained = 2 + Math.floor(this.worldTier / 2);
    this.worldTier++; this.stars += gained;
    return gained;
  }
  buyNode(id) {
    const def = CONSTELLATION.find((c) => c.id === id);
    if (!def) return false;
    const cur = this.nodes[id] || 0;
    if (cur >= def.max || this.stars < 1) return false;
    this.stars--; this.nodes[id] = cur + 1;
    return true;
  }
  bonus(stat) {
    let v = 0;
    for (const def of CONSTELLATION) if (def.stat === stat) v += (this.nodes[def.id] || 0) * def.per;
    return v;
  }
  serialize() { return { worldTier: this.worldTier, stars: this.stars, nodes: { ...this.nodes } }; }
  load(o) { if (o) { this.worldTier = o.worldTier || 1; this.stars = o.stars || 0; this.nodes = o.nodes || {}; } }
}
