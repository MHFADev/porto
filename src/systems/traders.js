/**
 * traders.js — typed village traders (v2.8).
 * Six trader professions, each with its own sprite, stock and sell
 * specialties. One trader works in every village (profession follows the
 * biome); Bram the general trader still wanders the spawn meadow.
 * A trader pays a bonus for goods in their specialty, and their buy
 * prices differ from the general stock — shopping around pays off.
 */
import { CHUNK, TILE, settlementAt, mulberry32 } from '../world/generator.js';
import { villageBuildings, villageSolidAt } from '../world/villages.js';

const CHUNK_PX = CHUNK * TILE;

// stock: items this trader SELLS. buys: item ids they pay +50% for.
export const TRADER_TYPES = {
  general: {
    name: 'General Trader', title: 'Wandering Merchant', sprite: 'trader0',
    stock: ['potion_hp', 'berry', 'herb', 'seed', 'crystal', 'astral_shard', 'elixir_star', 'rune_shard'],
    buys: [],
  },
  smith: {
    name: 'Blacksmith', title: 'Forge & Ore', sprite: 'trader1',
    stock: ['copper_bar', 'iron_bar', 'gold_bar', 'potion_hp'],
    buys: ['copper_ore', 'iron_ore', 'gold_ore', 'copper_bar', 'iron_bar', 'gold_bar', 'ember_shard'],
  },
  herbalist: {
    name: 'Herbalist', title: 'Herbs & Remedies', sprite: 'trader2',
    stock: ['herb', 'antidote', 'potion_hp', 'mushroom', 'elixir_star'],
    buys: ['herb', 'mushroom', 'honey', 'honeycomb', 'royal_jelly', 'moon_petal', 'ice_rose', 'star_petal'],
  },
  grocer: {
    name: 'Grocer', title: 'Food & Provisions', sprite: 'trader3',
    stock: ['berry', 'fish', 'honey', 'seed', 'potion_hp'],
    buys: ['berry', 'fish', 'spirit_koi', 'honey', 'honeycomb'],
  },
  fisher: {
    name: 'Fisher', title: 'Catch & Tackle', sprite: 'trader4',
    stock: ['fish', 'spirit_koi', 'antidote', 'berry'],
    buys: ['fish', 'spirit_koi', 'wolf_pelt'],
  },
  jeweler: {
    name: 'Jeweler', title: 'Gems & Relics', sprite: 'trader5',
    stock: ['crystal', 'astral_shard', 'rune_shard', 'gem', 'elixir_star'],
    buys: ['gem', 'crystal', 'astral_shard', 'rune_shard', 'slime_gel', 'scorpion_shell', 'witch_hat', 'thorn_stinger'],
  },
};

// which profession works a biome's villages
export const BIOME_TRADER = { meadow: 'grocer', badlands: 'smith', tundra: 'fisher', mire: 'herbalist', void: 'jeweler' };

export class Traders {
  constructor() {
    this.list = [];
    this.scanT = 0;
  }

  _ensureSettlement(cx, cy, st) {
    const key = cx + ',' + cy;
    if (this.list.some(t => t.homeKey === key)) return;
    const builds = villageBuildings(cx, cy);
    if (!builds.length) return;
    const rng = mulberry32((Math.floor(st.seed * 0xffffffff) ^ 0x7A11) >>> 0);
    const b = builds[Math.floor(rng() * builds.length)];
    const type = BIOME_TRADER[st.biome] || 'general';
    this.list.push({
      type, def: TRADER_TYPES[type], homeKey: key, name: st.name,
      x: b.x + (rng() * 20 - 10), y: b.y + 22 + rng() * 8,
      seed: rng() * 10, face: 1,
    });
  }

  update(dt, player) {
    this.scanT -= dt;
    if (this.scanT <= 0) {
      this.scanT = 1.0;
      const pcx = Math.floor(player.x / CHUNK_PX), pcy = Math.floor(player.y / CHUNK_PX);
      for (let ix = pcx - 1; ix <= pcx + 1; ix++) for (let iy = pcy - 1; iy <= pcy + 1; iy++) {
        const st = settlementAt(ix, iy);
        if (st && (st.kind === 'village' || st.kind === 'city')) this._ensureSettlement(ix, iy, st);
      }
      this.list = this.list.filter(t => Math.hypot(t.x - player.x, t.y - player.y) < 640);
    }
    for (const t of this.list) {
      const dx = player.x - t.x;
      if (Math.abs(dx) > 4 && Math.hypot(dx, player.y - t.y) < 52) t.face = dx >= 0 ? 1 : -1;
    }
  }

  nearest(x, y, r) {
    let best = null, bd = r;
    for (const t of this.list) {
      const d = Math.hypot(t.x - x, t.y - y);
      if (d < bd) { bd = d; best = t; }
    }
    return best;
  }
}
