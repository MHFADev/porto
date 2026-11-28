/**
 * critters.js — ambient wildlife (v2.5, Flow-generated sprites).
 * Butterflies flutter around the player over meadow grass and flee when
 * approached; frogs sit by the water and hop away in little arcs.
 * Pure decoration: no combat, no interaction, no save data.
 */
import { TILE, biomeAt, isWater } from '../world/generator.js';

const MAX_BFLY = 5, MAX_FROG = 3;

export class Critters {
  constructor() {
    this.list = [];
    this.spawnT = 0;
  }

  _spawnPos(player, minR, maxR) {
    const a = Math.random() * Math.PI * 2;
    const r = minR + Math.random() * (maxR - minR);
    return { x: player.x + Math.cos(a) * r, y: player.y + Math.sin(a) * r };
  }

  update(dt, player) {
    // cull anything that fell too far behind
    this.list = this.list.filter(c => Math.hypot(c.x - player.x, c.y - player.y) < 360);
    this.spawnT -= dt;
    if (this.spawnT <= 0) {
      this.spawnT = 0.8;
      const bflies = this.list.filter(c => c.kind === 'bfly').length;
      const frogs = this.list.filter(c => c.kind === 'frog').length;
      if (bflies < MAX_BFLY) {
        const p = this._spawnPos(player, 110, 230);
        const tx = Math.floor(p.x / TILE), ty = Math.floor(p.y / TILE);
        if (!isWater(tx, ty) && biomeAt(tx, ty).id === 'meadow') {
          this.list.push({ kind: 'bfly', x: p.x, y: p.y, ax: p.x, ay: p.y, seed: Math.random() * 10, t: Math.random() * 10, ang: Math.random() * Math.PI * 2 });
        }
      }
      if (frogs < MAX_FROG) {
        // frogs live on land tiles that touch water
        for (let tries = 0; tries < 6; tries++) {
          const p = this._spawnPos(player, 90, 240);
          const tx = Math.floor(p.x / TILE), ty = Math.floor(p.y / TILE);
          if (isWater(tx, ty)) continue;
          const nearWater = isWater(tx + 1, ty) || isWater(tx - 1, ty) || isWater(tx, ty + 1) || isWater(tx, ty - 1);
          if (nearWater || biomeAt(tx, ty).id === 'meadow') {
            this.list.push({ kind: 'frog', x: p.x, y: p.y, idleT: 0.5 + Math.random() * 2, hopT: -1, hx: 0, hy: 0, sx: p.x, sy: p.y, face: 1 });
            break;
          }
        }
      }
    }
    for (const c of this.list) {
      c.t = (c.t || 0) + dt;
      if (c.kind === 'bfly') {
        // anchor wanders in lazy circles; the body flutters around it
        c.ang += (Math.sin(c.t * 0.7 + c.seed) * 0.9) * dt;
        let sp = 14;
        const dx = player.x - c.ax, dy = player.y - c.ay;
        const dp = Math.hypot(dx, dy);
        if (dp < 42 && dp > 0.01) { // startled: dart away from the player
          c.ang = Math.atan2(-dy, -dx) + Math.sin(c.t * 9) * 0.4;
          sp = 55;
        }
        c.ax += Math.cos(c.ang) * sp * dt;
        c.ay += Math.sin(c.ang) * sp * dt * 0.7;
        // stay loosely tethered to the player's neighbourhood
        const tox = c.ax - player.x, toy = c.ay - player.y;
        const td = Math.hypot(tox, toy);
        if (td > 250) { c.ax -= tox / td * 30 * dt; c.ay -= toy / td * 30 * dt; }
        c.x = c.ax + Math.sin(c.t * 3.1 + c.seed) * 7;
        c.y = c.ay + Math.cos(c.t * 4.3 + c.seed * 2) * 4;
      } else { // frog
        if (c.hopT >= 0) {
          c.hopT += dt;
          const f = Math.min(1, c.hopT / 0.38);
          c.x = c.sx + (c.hx - c.sx) * f;
          c.y = c.sy + (c.hy - c.sy) * f;
          if (f >= 1) { c.hopT = -1; c.idleT = 1.2 + Math.random() * 2.6; }
        } else {
          c.idleT -= dt;
          const dp = Math.hypot(player.x - c.x, player.y - c.y);
          if (c.idleT <= 0 || dp < 26) {
            // hop away from the player (or in a random direction when calm)
            let ang;
            if (dp < 26 && dp > 0.01) ang = Math.atan2(c.y - player.y, c.x - player.x) + (Math.random() - 0.5) * 0.8;
            else ang = Math.random() * Math.PI * 2;
            const dist = 13 + Math.random() * 10;
            const nx = c.x + Math.cos(ang) * dist, ny = c.y + Math.sin(ang) * dist;
            if (!isWater(Math.floor(nx / TILE), Math.floor(ny / TILE))) {
              c.sx = c.x; c.sy = c.y; c.hx = nx; c.hy = ny; c.hopT = 0;
              c.face = nx >= c.x ? 1 : -1;
            } else c.idleT = 0.5;
          }
        }
      }
    }
  }
}
