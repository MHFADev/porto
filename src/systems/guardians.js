/**
 * guardians.js — village guardians (v2.11, expanded v2.12).
 * Every settlement near the player fields a squad of 1–5 guardians
 * (seeded per village, so a village always fields the same number).
 * Each biome dresses its guardians differently (guard_<biome> frames,
 * Flow-generated; the hero frames are the fallback until art lands).
 * They patrol the plaza, and their first duty is the villagers:
 * a monster menacing a villager is challenged before anything else.
 * Monsters can wear a guardian down — he falls, rests, and rises
 * again at his post. No save data.
 */
import { CHUNK, TILE, settlementAt, isWater, mulberry32 } from '../world/generator.js';
import { villageSolidAt, villageWaystone } from '../world/villages.js';

export const GUARDIAN_NAMES = {
  meadow: ['Aldric', 'Borin', 'Cedric', 'Doran', 'Emric'],
  badlands: ['Rashid', 'Tariq', 'Salim', 'Omar', 'Farid'],
  tundra: ['Haldor', 'Sigrid', 'Bjorn', 'Eirik', 'Torvald'],
  mire: ['Mirela', 'Sylas', 'Wren', 'Alder', 'Fenwick'],
  void: ['Kael', 'Vesper', 'Nyx', 'Orin', 'Thane'],
};

const CHUNK_PX = CHUNK * TILE;
const MAX_HP = 300;
const DMG = 18;
const POST_AGGRO = 320;   // monsters this close to the post are challenged
const LEASH = 400;        // never chase farther than this from the post
const RESPAWN_S = 25;

export class Guardians {
  constructor() {
    this.list = [];
    this.scanT = 0;
    this.thinkT = 0;
  }

  _freeSpot(x, y) {
    // the waystone spot itself can sit inside a house's solid strip —
    // spiral out to the nearest standable ground
    const ok = (nx, ny) => !villageSolidAt(nx, ny) && !isWater(Math.floor(nx / TILE), Math.floor(ny / TILE));
    if (ok(x, y)) return { x, y };
    for (let r = 10; r <= 64; r += 9) {
      for (let a = 0; a < 8; a++) {
        const nx = x + Math.cos(a * Math.PI / 4) * r, ny = y + Math.sin(a * Math.PI / 4) * r;
        if (ok(nx, ny)) return { x: nx, y: ny };
      }
    }
    return { x, y };
  }

  _ensureSettlement(cx, cy, st) {
    const key = cx + ',' + cy;
    if (this.list.some(g => g.homeKey === key)) return;
    const ws = villageWaystone(cx, cy);
    const base = this._freeSpot(
      ws ? ws.x : cx * CHUNK_PX + CHUNK_PX / 2,
      ws ? ws.y + 26 : cy * CHUNK_PX + CHUNK_PX / 2 + 26);
    // squad size is a property of the village: 1–5, seeded by its seed
    const count = st.kind === 'city' ? 3 + Math.floor(st.seed * 3) : 1 + Math.floor(st.seed * 5);
    const names = GUARDIAN_NAMES[st.biome] || GUARDIAN_NAMES.meadow;
    const kind = 'guard_' + (st.biome || 'meadow');
    for (let i = 0; i < count; i++) {
      const ang = (i / count) * Math.PI * 2 + st.seed * 6;
      const post = i === 0 ? base : this._freeSpot(base.x + Math.cos(ang) * 34, base.y + Math.sin(ang) * 22);
      this.list.push({
        kind, name: names[i % names.length], homeKey: key, hcx: cx, hcy: cy, biome: st.biome,
        postX: post.x, postY: post.y, x: post.x, y: post.y, tx: post.x, ty: post.y,
        hp: MAX_HP, maxHp: MAX_HP, face: 1, moving: false, seed: (cx * 31 + cy * 17 + i * 7) % 10,
        atkCd: 0, atkT: 0, hurtT: 0, touchCd: 0, waitT: 2 + i, lastDmgT: 99, downT: 0, target: null,
      });
    }
  }

  update(dt, S) {
    const player = S.player, combat = S.combat, villagers = S.villagers || [];
    this.scanT -= dt;
    if (this.scanT <= 0) {
      this.scanT = 1.0;
      const pcx = Math.floor(player.x / CHUNK_PX), pcy = Math.floor(player.y / CHUNK_PX);
      for (let ix = pcx - 1; ix <= pcx + 1; ix++) for (let iy = pcy - 1; iy <= pcy + 1; iy++) {
        const st = settlementAt(ix, iy);
        if (st && (st.kind === 'village' || st.kind === 'city')) this._ensureSettlement(ix, iy, st);
      }
      this.list = this.list.filter(g => Math.hypot(g.postX - player.x, g.postY - player.y) < 700);
    }
    this.thinkT -= dt;
    const rethink = this.thinkT <= 0;
    if (rethink) this.thinkT = 0.25;

    for (const g of this.list) {
      if (g.downT > 0) {
        g.downT -= dt;
        if (g.downT <= 0) { g.hp = g.maxHp; g.x = g.postX; g.y = g.postY; g.target = null; }
        continue;
      }
      g.atkCd -= dt; g.touchCd -= dt; g.hurtT = Math.max(0, g.hurtT - dt);
      g.atkT = Math.max(0, g.atkT - dt); g.lastDmgT += dt;

      if (rethink) {
        // FIRST DUTY: a monster that is menacing a villager
        let best = null, bs = -1;
        for (const e of combat.enemies) {
          if (e.hp <= 0) continue;
          const dp = Math.hypot(e.x - g.postX, e.y - g.postY);
          if (dp > POST_AGGRO + 60) continue;
          let score = 1000 - dp;
          if (e.focusV && e.focusV.homeKey === g.homeKey) score += 5000; // actively hunting a villager
          for (const v of villagers) {
            if (v.homeKey !== g.homeKey || v.hp <= 0 || v.indoors) continue;
            const dv = Math.hypot(e.x - v.x, e.y - v.y);
            if (dv < 90) score += 2500 - dv * 10; // closing on a villager
          }
          if (score > bs) { bs = score; best = e; }
        }
        g.target = best;
      }
      const t = g.target;
      if (t && (t.hp <= 0 || Math.hypot(t.x - g.postX, t.y - g.postY) > LEASH)) g.target = null;

      let mx = 0, my = 0, speed = 0;
      if (g.target) {
        const dx = g.target.x - g.x, dy = g.target.y - g.y, d = Math.hypot(dx, dy) || 1;
        g.face = dx >= 0 ? 1 : -1;
        if (d > 26) { mx = dx / d; my = dy / d; speed = 108; }
        else if (g.atkCd <= 0) {
          g.atkCd = 0.75; g.atkT = 0.22;
          combat.damageEnemy(g.target, DMG, { source: 'guardian', dirX: dx / d, dirY: dy / d });
        }
      } else {
        // return to post, then stroll a small beat around it
        const dx = g.tx - g.x, dy = g.ty - g.y, d = Math.hypot(dx, dy);
        if (d > 4) { mx = dx / d; my = dy / d; speed = 84; g.face = dx >= 0 ? 1 : -1; }
        else {
          g.waitT -= dt;
          if (g.waitT <= 0) {
            g.waitT = 2.4 + Math.random() * 3.4;
            const a = Math.random() * Math.PI * 2, r = 12 + Math.random() * 26;
            g.tx = g.postX + Math.cos(a) * r; g.ty = g.postY + Math.sin(a) * r * 0.7;
          }
          // face the player when he is close, like a good sentry
          const dp = Math.hypot(player.x - g.x, player.y - g.y);
          if (dp < 44 && dp > 0.01) g.face = player.x >= g.x ? 1 : -1;
        }
      }
      g.moving = speed > 0;
      if (g.moving) {
        const nx = g.x + mx * speed * dt, ny = g.y + my * speed * dt;
        if (!villageSolidAt(nx, ny) && !isWater(Math.floor(nx / TILE), Math.floor(ny / TILE))) { g.x = nx; g.y = ny; }
        else if (!villageSolidAt(nx, g.y) && !isWater(Math.floor(nx / TILE), Math.floor(g.y / TILE))) g.x = nx;
        else if (!villageSolidAt(g.x, ny) && !isWater(Math.floor(g.x / TILE), Math.floor(ny / TILE))) g.y = ny;
      }

      // monsters fight back: contact damage from anything he is duelling
      if (g.touchCd <= 0) {
        for (const e of combat.enemies) {
          if (e.hp <= 0) continue;
          if (Math.hypot(e.x - g.x, e.y - g.y) < e.radius + 14) {
            const dmg = Math.max(3, Math.round((e.dmg || 8) * 0.5));
            g.hp -= dmg; g.hurtT = 0.16; g.touchCd = 0.7; g.lastDmgT = 0;
            if (g.hp <= 0) {
              g.hp = 0; g.downT = RESPAWN_S; g.target = null;
              if (S.onDown) S.onDown(g);
            }
            break;
          }
        }
      }
      // a guardian mends quickly once the fight is over
      if (g.lastDmgT > 5 && g.hp > 0 && g.hp < g.maxHp) g.hp = Math.min(g.maxHp, g.hp + 11 * dt);
    }
  }

  nearest(x, y, r) {
    let best = null, bd = r;
    for (const g of this.list) {
      if (g.downT > 0) continue;
      const d = Math.hypot(g.x - x, g.y - y);
      if (d < bd) { bd = d; best = g; }
    }
    return best;
  }
}
