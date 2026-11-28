/**
 * villagers.js — ambient village NPCs (v2.7).
 * Every village/city near the player gets a small cast of villagers who
 * stroll between the houses, pause, and turn to face the player when
 * approached. They can be greeted with E (main.js handles the toast).
 * Pure ambience: no save data, no combat. Cast and homes are seeded per
 * settlement, so a village always has the same familiar faces.
 */
import { CHUNK, TILE, settlementAt, mulberry32, isWater } from '../world/generator.js';
import { villageBuildings, villageSolidAt } from '../world/villages.js';

// One cast of four per biome — different faces, clothes and names per land.
export const VILLAGER_CASTS = {
  meadow: [
    { kind: 'villager0', name: 'Bram' }, { kind: 'villager1', name: 'Sari' },
    { kind: 'villager2', name: 'Elder Koro' }, { kind: 'villager3', name: 'Lila' },
  ],
  badlands: [
    { kind: 'villager4', name: 'Karim' }, { kind: 'villager5', name: 'Zahra' },
    { kind: 'villager6', name: 'Elder Dune' }, { kind: 'villager7', name: 'Sef' },
  ],
  tundra: [
    { kind: 'villager8', name: 'Bjorn' }, { kind: 'villager9', name: 'Freya' },
    { kind: 'villager10', name: 'Elder Skarde' }, { kind: 'villager11', name: 'Pip' },
  ],
  mire: [
    { kind: 'villager12', name: 'Morga' }, { kind: 'villager13', name: 'Fen' },
    { kind: 'villager14', name: 'Elder Willow' }, { kind: 'villager15', name: 'Bibi' },
  ],
  void: [
    { kind: 'villager16', name: 'Vex' }, { kind: 'villager17', name: 'Lyra' },
    { kind: 'villager18', name: 'Elder Omen' }, { kind: 'villager19', name: 'Nix' },
  ],
};
export const VILLAGER_DEFS = VILLAGER_CASTS.meadow;

const CHUNK_PX = CHUNK * TILE;

export class Villagers {
  constructor() {
    this.list = [];
    this.scanT = 0;
  }

  _frontPoint(b, rng) {
    // stand on the cleared plot in front of a house, never inside it
    return { x: b.x + (rng() * 26 - 13), y: b.y + 17 + rng() * 13 };
  }

  _plazaPoint(cx, cy, rng) {
    return { x: cx * CHUNK_PX + CHUNK_PX / 2 + (rng() * 96 - 48), y: cy * CHUNK_PX + CHUNK_PX / 2 + 12 + rng() * 44 };
  }

  _ensureSettlement(cx, cy, st) {
    const key = cx + ',' + cy;
    const want = st.kind === 'city' ? 8 : 5;
    const mine = this.list.filter(v => v.homeKey === key);
    if (mine.length >= want) return;
    const rng = mulberry32((Math.floor(st.seed * 0xffffffff) ^ 0x7117) >>> 0);
    const builds = villageBuildings(cx, cy);
    const cast = VILLAGER_CASTS[st.biome] || VILLAGER_CASTS.meadow;
    const startIdx = Math.floor(rng() * cast.length);
    for (let i = mine.length; i < want; i++) {
      const def = cast[(startIdx + i) % cast.length];
      const start = builds.length ? this._frontPoint(builds[Math.floor(rng() * builds.length)], rng) : this._plazaPoint(cx, cy, rng);
      const home = builds.length ? builds[Math.floor(rng() * builds.length)] : null;
      this.list.push({
        kind: def.kind, name: def.name, homeKey: key, hcx: cx, hcy: cy,
        x: start.x, y: start.y, tx: start.x, ty: start.y,
        moving: false, face: 1, waitT: 1 + rng() * 3, seed: rng() * 10, talked: 0,
        hp: 60, maxHp: 60, home: home ? { x: home.x, y: home.y + 17 } : null,
        indoors: false, hurtT: 0, fleeT: 0, downT: 0,
      });
    }
  }

  update(dt, player, opts = {}) {
    const night = !!opts.night;
    this.scanT -= dt;
    if (this.scanT <= 0) {
      this.scanT = 1.0;
      const pcx = Math.floor(player.x / CHUNK_PX), pcy = Math.floor(player.y / CHUNK_PX);
      for (let ix = pcx - 1; ix <= pcx + 1; ix++) for (let iy = pcy - 1; iy <= pcy + 1; iy++) {
        const st = settlementAt(ix, iy);
        if (st && (st.kind === 'village' || st.kind === 'city')) this._ensureSettlement(ix, iy, st);
      }
      // cull villagers whose settlement is far behind
      this.list = this.list.filter(v => Math.hypot(v.hcx * CHUNK_PX + CHUNK_PX / 2 - player.x, v.hcy * CHUNK_PX + CHUNK_PX / 2 - player.y) < 640);
      if (this.list.length > 24) this.list.length = 24;
    }
    for (const v of this.list) {
      v.hurtT = Math.max(0, v.hurtT - dt); v.fleeT = Math.max(0, v.fleeT - dt);
      if (v.downT > 0) {
        // knocked down by a monster: rests, then gets back up
        v.downT -= dt;
        if (v.downT <= 0) v.hp = v.maxHp;
        continue;
      }
      if (v.hp > 0 && v.hp < v.maxHp && v.fleeT <= 0) v.hp = Math.min(v.maxHp, v.hp + 2.5 * dt);
      // at night everyone goes home — only the guardians stay out
      if (night && v.home) {
        const hd = Math.hypot(v.home.x - v.x, v.home.y - v.y);
        if (hd > 7) {
          const nx = v.x + (v.home.x - v.x) / hd * 46 * dt, ny = v.y + (v.home.y - v.y) / hd * 46 * dt;
          v.x = nx; v.y = ny; v.moving = true; v.face = v.home.x >= v.x ? 1 : -1; v.indoors = false;
        } else { v.indoors = true; v.moving = false; }
        continue;
      }
      if (!night) v.indoors = false;
      const dp = Math.hypot(player.x - v.x, player.y - v.y);
      if (v.fleeT > 0) {
        // run from the monster that hurt her, toward home if she has one
        const src = v.fleeFrom || player;
        const ax = v.home ? v.home.x : v.x + (v.x - src.x), ay = v.home ? v.home.y : v.y + (v.y - src.y);
        const dx = ax - v.x, dy = ay - v.y, d = Math.hypot(dx, dy);
        if (d > 3) {
          const nx = v.x + dx / d * 52 * dt, ny = v.y + dy / d * 52 * dt;
          if (!villageSolidAt(nx, ny) && !isWater(Math.floor(nx / TILE), Math.floor(ny / TILE))) { v.x = nx; v.y = ny; v.moving = true; v.face = dx >= 0 ? 1 : -1; }
          else v.moving = false;
        } else v.moving = false;
        continue;
      }
      if (!v.moving && dp < 38 && dp > 0.01) v.face = player.x >= v.x ? 1 : -1; // turn to greet you
      if (v.moving) {
        const dx = v.tx - v.x, dy = v.ty - v.y, d = Math.hypot(dx, dy);
        if (d < 3) { v.moving = false; v.waitT = 1.6 + Math.random() * 3.4; }
        else {
          const nx = v.x + dx / d * 17 * dt, ny = v.y + dy / d * 17 * dt;
          if (villageSolidAt(nx, ny) || isWater(Math.floor(nx / TILE), Math.floor(ny / TILE))) {
            v.moving = false; v.waitT = 1.2 + Math.random() * 2;
          } else { v.x = nx; v.y = ny; v.face = dx >= 0 ? 1 : -1; }
        }
      } else {
        v.waitT -= dt;
        if (v.waitT <= 0 && dp > 44) { // don't wander off mid-conversation
          const builds = villageBuildings(v.hcx, v.hcy);
          const rng = Math.random;
          const tgt = builds.length && rng() < 0.72
            ? this._frontPoint(builds[Math.floor(rng() * builds.length)], rng)
            : this._plazaPoint(v.hcx, v.hcy, rng);
          v.tx = tgt.x; v.ty = tgt.y; v.moving = true;
        }
      }
    }
  }

  nearest(x, y, r) {
    let best = null, bd = r;
    for (const v of this.list) {
      const d = Math.hypot(v.x - x, v.y - y);
      if (d < bd) { bd = d; best = v; }
    }
    return best;
  }
}
