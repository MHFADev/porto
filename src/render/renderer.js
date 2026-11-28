/**
 * Renderer + VFX: pooled particles, floating texts, jagged lightning,
 * shockwaves, dash ghosts, spring-damped camera shake, weather, and a
 * day/night lighting pass with warm light cut-outs. Camera is snapped
 * to integer pixels so tile seams never tear.
 */
import { TILE, CHUNK, NODE_TYPES, isDepth, depthInfo, groundAt, hash2 } from '../world/generator.js';
import { caveEntranceAt } from '../world/caves.js';
import { villageWaystone , villageLights } from '../world/villages.js';
import { BUILD_DEFS } from '../data/items.js';
import { drawPixelText, pixelTextWidth } from './pixelFont.js';

function makePool(size, factory) {
  const pool = [];
  for (let i = 0; i < size; i++) { const o = factory(); o.active = false; pool.push(o); }
  return pool;
}
function poolGet(pool) { for (const o of pool) if (!o.active) { o.active = true; return o; } return null; }

export class VFX {
  constructor() {
    this.particles = makePool(600, () => ({ x: 0, y: 0, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 1, color: '#fff', size: 2, grav: 0, glow: false, groundY: 0 }));
    this.texts = makePool(120, () => ({ x: 0, y: 0, life: 0, maxLife: 1, str: '', color: '#fff', size: 8, crit: false }));
    this.bolts = []; this.rings = []; this.ghosts = []; this.slashes = [];
    this.shakeX = 0; this.shakeY = 0; this.shakeVx = 0; this.shakeVy = 0;
  }
  burst(x, y, color, n = 10, size = 2, glow = false) {
    for (let i = 0; i < n; i++) {
      const p = poolGet(this.particles); if (!p) return;
      const a = Math.random() * Math.PI * 2, sp = 24 + Math.random() * 70;
      p.x = x; p.y = y; p.vx = Math.cos(a) * sp; p.vy = Math.sin(a) * sp - 20; p.vz = 0;
      p.life = p.maxLife = 0.3 + Math.random() * 0.4; p.color = color; p.size = size; p.grav = 150; p.glow = glow; p.groundY = y + 8;
    }
  }
  debris(x, y, colors, n = 11) {
    for (let i = 0; i < n; i++) {
      const p = poolGet(this.particles); if (!p) return;
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.9, sp = 34 + Math.random() * 66;
      p.x = x; p.y = y; p.vx = Math.cos(a) * sp; p.vy = Math.sin(a) * sp; p.vz = 0;
      p.life = p.maxLife = 0.5 + Math.random() * 0.5;
      p.color = colors[Math.floor(Math.random() * colors.length)];
      p.size = 1 + Math.floor(Math.random() * 3); p.grav = 260; p.glow = false; p.groundY = y + 10;
    }
  }
  smoke(x, y) {
    const p = poolGet(this.particles); if (!p) return;
    p.x = x + (Math.random() - 0.5) * 4; p.y = y; p.vx = (Math.random() - 0.5) * 6; p.vy = -22 - Math.random() * 12;
    p.life = p.maxLife = 1.1; p.color = 'rgba(160,150,180,0.5)'; p.size = 3; p.grav = -14; p.glow = false; p.groundY = 0;
  }
  sparkle(x, y, color = '#ffe9a8') {
    const p = poolGet(this.particles); if (!p) return;
    p.x = x; p.y = y; p.vx = 0; p.vy = -9;
    p.life = p.maxLife = 0.7; p.color = color; p.size = 1; p.grav = 0; p.glow = true; p.groundY = 0;
  }
  slash(x, y, dirX, dirY) {
    // Flow slash sprite (v2.17): a 4-frame arc that ignites, grows,
    // peaks and dissolves, rotated toward the aim. The old particle
    // arc was removed at the owner's request.
    this.slashes.push({ x: x + dirX * 12, y: y + dirY * 12, ang: Math.atan2(dirY, dirX), life: 0.22, maxLife: 0.22, flip: dirX < 0 });
    if (this.slashes.length > 12) this.slashes.shift();
  }
  damageNumber(x, y, val, kind = 'hit') {
    const t = poolGet(this.texts); if (!t) return;
    t.x = x + (Math.random() - 0.5) * 8; t.y = y; t.life = t.maxLife = kind === 'crit' ? 0.95 : 0.7;
    t.str = kind === 'crit' ? val + ' CRIT!' : '' + val;
    t.color = kind === 'crit' ? '#ffc94d' : kind === 'xp' ? '#57b7ff' : kind === 'heal' ? '#7ee081' : '#ffffff';
    t.size = kind === 'crit' ? 9 : 7; t.crit = kind === 'crit';
  }
  text(x, y, str, color = '#fff8e7') {
    const t = poolGet(this.texts); if (!t) return;
    t.x = x; t.y = y; t.life = t.maxLife = 1.4; t.str = str; t.color = color; t.size = 8; t.crit = false;
  }
  lightning(x1, y1, x2, y2) {
    const pts = [{ x: x1, y: y1 }];
    const segs = 6;
    for (let i = 1; i < segs; i++) {
      const f = i / segs;
      pts.push({ x: x1 + (x2 - x1) * f + (Math.random() - 0.5) * 14, y: y1 + (y2 - y1) * f + (Math.random() - 0.5) * 14 });
    }
    pts.push({ x: x2, y: y2 });
    this.bolts.push({ pts, life: 0.16, maxLife: 0.16 });
  }
  shockwave(x, y, color = '#ffffff') { this.rings.push({ x, y, r: 4, life: 0.32, maxLife: 0.32, color }); }
  ghost(x, y, canvas, flip) { this.ghosts.push({ x, y, canvas, flip, life: 0.18, maxLife: 0.18 }); if (this.ghosts.length > 24) this.ghosts.shift(); }
  addShake(dirX, dirY, force) { this.shakeVx += dirX * force; this.shakeVy += dirY * force; }

  update(dt) {
    for (const p of this.particles) {
      if (!p.active) continue;
      p.life -= dt; if (p.life <= 0) { p.active = false; continue; }
      p.vy += p.grav * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (p.groundY && p.y > p.groundY && p.vy > 0) { p.y = p.groundY; p.vy = -p.vy * 0.55; p.vx *= 0.7; }
    }
    for (const t of this.texts) { if (!t.active) continue; t.life -= dt; t.y -= 22 * dt; if (t.life <= 0) t.active = false; }
    for (const b of this.bolts) b.life -= dt;
    this.bolts = this.bolts.filter((b) => b.life > 0);
    for (const r of this.rings) { r.life -= dt; r.r += 130 * dt; }
    this.rings = this.rings.filter((r) => r.life > 0);
    for (const g of this.ghosts) g.life -= dt;
    this.ghosts = this.ghosts.filter((g) => g.life > 0);
    for (const s of this.slashes) s.life -= dt;
    this.slashes = this.slashes.filter((s) => s.life > 0);
    // spring-damped shake
    this.shakeVx += (-this.shakeX * 190 - this.shakeVx * 13) * dt;
    this.shakeVy += (-this.shakeY * 190 - this.shakeVy * 13) * dt;
    this.shakeX += this.shakeVx * dt; this.shakeY += this.shakeVy * dt;
  }
}

// Per-biome tree species (Flow-generated sheets): each tree node picks its
// species deterministically from its tile hash. First entry = the classic
// base sprite, which keeps its sway animation.
const TREE_SPECIES = {
  deserttree: ['dtree_acacia', 'dtree_dead', 'dtree_palm', 'dtree_cactus'],
  swamptree: ['stree_willow', 'stree_shroom', 'stree_mangrove', 'stree_gnarled'],
  pine: ['snowpine0', 'pine_frosty', 'pine_spruce', 'pine_barefrost', 'pine_young'],
  voidtree: ['voidtree0', 'vtree_crystal', 'vtree_shroom', 'vtree_twisted', 'vtree_orb'],
  hitree: ['etree_hi0', 'etree_hi1', 'etree_hi2', 'etree_hi3'],
  lotree: ['etree_lo0', 'etree_lo1', 'etree_lo2', 'etree_lo3'],
};

// Ambient colour grade keyframes across the day fraction (v2.11):
// dawn rose -> morning gold -> neutral noon -> golden afternoon ->
// sunset orange -> dusk violet -> deep blue night -> pre-dawn indigo.
// Adjacent stops are lerped every frame, so phase changes melt.
const AMBIENT_STOPS = [
  [0.00, 255, 190, 118, 0.055], [0.10, 255, 214, 150, 0.035],
  [0.21, 255, 232, 190, 0.018], [0.34, 255, 198, 118, 0.050],
  [0.42, 255, 156, 74, 0.150], [0.47, 255, 118, 58, 0.260],
  [0.52, 126, 62, 152, 0.230], [0.58, 54, 52, 124, 0.150],
  [0.70, 42, 50, 116, 0.150], [0.80, 34, 42, 108, 0.170],
  [0.88, 40, 44, 112, 0.150], [0.93, 96, 66, 132, 0.160],
  [0.97, 255, 140, 88, 0.220], [1.00, 255, 190, 118, 0.055],
];
function ambientAt(frac) {
  const f = ((frac % 1) + 1) % 1;
  for (let i = 0; i < AMBIENT_STOPS.length - 1; i++) {
    const A = AMBIENT_STOPS[i], B = AMBIENT_STOPS[i + 1];
    if (f >= A[0] && f <= B[0]) {
      const t = (f - A[0]) / Math.max(0.0001, B[0] - A[0]);
      return [
        Math.round(A[1] + (B[1] - A[1]) * t), Math.round(A[2] + (B[2] - A[2]) * t),
        Math.round(A[3] + (B[3] - A[3]) * t), A[4] + (B[4] - A[4]) * t,
      ];
    }
  }
  const L = AMBIENT_STOPS[AMBIENT_STOPS.length - 1];
  return [L[1], L[2], L[3], L[4]];
}

export class Renderer {
  constructor(canvas, sprites) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.sprites = sprites;
    // 640x360 gives the art more room to breathe while staying genuinely pixel-perfect.
    // The CSS layer may scale this viewport up, but never stretches individual pixels.
    this.viewW = 640; this.viewH = 360;
    this.camX = 0; this.camY = 0; this.camPX = 0; this.camPY = 0;
    this.offsetX = 0; this.offsetY = 0; this.renderScale = 1; this.dpr = 1;
    this.lightCanvas = document.createElement('canvas');
    this._drawables = [];
    this.weatherP = [];
    // v2.15: weather particles live in WORLD coordinates (spawned around
    // the camera, recycled to the opposite edge as it moves) so rain and
    // snow are part of the world, not a screen-space camera overlay.
    for (let i = 0; i < 130; i++) this.weatherP.push({ wx: 0, wy: 0, s: 0.4 + Math.random() * 0.9, ph: Math.random() * 6.28, seeded: false });
    this.resize();
  }
  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    // Portrait screens swap the view to 360x640 so phones get a tall,
    // full-width world instead of a thin letterboxed strip.
    if (h > w) { this.viewW = 360; this.viewH = 640; } else { this.viewW = 640; this.viewH = 360; }
    this.dpr = dpr;
    this.canvas.width = Math.round(w * dpr); this.canvas.height = Math.round(h * dpr);
    // Uniform scale + letterbox prevents stretched pixels on ultrawide screens.
    this.renderScale = Math.min((w * dpr) / this.viewW, (h * dpr) / this.viewH);
    this.offsetX = Math.round((this.canvas.width - this.viewW * this.renderScale) / 2);
    this.offsetY = Math.round((this.canvas.height - this.viewH * this.renderScale) / 2);
    this.lightCanvas.width = this.viewW; this.lightCanvas.height = this.viewH;
    this.ctx.imageSmoothingEnabled = false;
  }

  /** Convert CSS pointer coordinates into the same letterboxed world viewport used to draw. */
  pointerToWorld(cssX, cssY) {
    const scale = this.renderScale / this.dpr;
    const ox = this.offsetX / this.dpr, oy = this.offsetY / this.dpr;
    return { x: this.camX + (cssX - ox) / scale, y: this.camY + (cssY - oy) / scale };
  }

  render(S) {
    const { ctx } = this;
    const { chunks, combat, buildings, vfx, time } = S;
    const alpha = S.renderAlpha === undefined ? 1 : S.renderAlpha;
    const authPlayer = S.player;
    const prevPlayer = S.prevPlayer || authPlayer;
    const lerp = (a, b, t) => a + (b - a) * t;
    const player = { ...authPlayer, x: lerp(prevPlayer.x, authPlayer.x, alpha), y: lerp(prevPlayer.y, authPlayer.y, alpha) };
    const drawS = player === authPlayer ? S : { ...S, player };
    const authMerchant = S.merchant;
    const prevMerchant = S.prevMerchant || authMerchant;
    const merchant = authMerchant ? { ...authMerchant, x: lerp(prevMerchant.x, authMerchant.x, alpha), y: lerp(prevMerchant.y, authMerchant.y, alpha) } : null;
    this._sun = this._computeSun(S.dayFrac ?? 0.25, !!S.inCave);
    ctx.setTransform(this.renderScale || 1, 0, 0, this.renderScale || 1, this.offsetX, this.offsetY);
    ctx.imageSmoothingEnabled = false;
    const lookX = player.aimX * 18 + (player.moving ? player.aimX * 8 : 0);
    const lookY = player.aimY * 12 + (player.moving ? player.aimY * 5 : 0);
    const targetX = player.x + lookX - this.viewW / 2;
    const targetY = player.y + lookY - this.viewH / 2;
    const camDt = Math.min(0.05, S.renderDt || 1 / 60);
    this.camPX += (targetX - this.camPX) * Math.min(1, camDt * 9);
    this.camPY += (targetY - this.camPY) * Math.min(1, camDt * 9);
    this.camX = Math.round(this.camPX + vfx.shakeX);
    this.camY = Math.round(this.camPY + vfx.shakeY);
    const camX = this.camX, camY = this.camY;
    ctx.fillStyle = '#0a0810'; ctx.fillRect(0, 0, this.viewW, this.viewH);

    // --- ground chunks (one drawImage each) ---
    for (const chunk of chunks.chunks.values()) {
      const sx = chunk.cx * CHUNK * TILE - camX, sy = chunk.cy * CHUNK * TILE - camY;
      if (sx + CHUNK * TILE < 0 || sy + CHUNK * TILE < 0 || sx > this.viewW || sy > this.viewH) continue;
      ctx.drawImage(chunk.canvas, Math.round(sx), Math.round(sy));
    }
    // --- animated ground accents: wind-swaying tufts and flowers drawn from
    // the pixel atlas; they bend away when the hero walks through. Glowing
    // spores pulse in the mire and the void.
    for (const chunk of chunks.chunks.values()) {
      for (const a of chunk.accents) {
        const sx = a.tx * TILE + 8 - camX, sy = a.ty * TILE + 8 - camY;
        if (sx < -10 || sy < -10 || sx > this.viewW + 10 || sy > this.viewH + 10) continue;
        if (a.kind === 'glow') {
          const pulse = 0.5 + 0.5 * Math.sin(time * 2.2 + a.phase);
          const gx = Math.round(sx), gy = Math.round(sy - pulse * 3);
          ctx.globalAlpha = 0.3 + pulse * 0.55; ctx.fillStyle = a.biome === 'void' ? '#e7d4ff' : '#9dfff4';
          ctx.fillRect(gx, gy, 1, 1); ctx.fillRect(gx - 1, gy, 1, 1); ctx.fillRect(gx + 1, gy, 1, 1); ctx.fillRect(gx, gy - 1, 1, 1); ctx.fillRect(gx, gy + 1, 1, 1);
          ctx.globalAlpha = 1;
          continue;
        }
        const wx = a.tx * TILE + 8 + a.ox, wy = a.ty * TILE + 12 + a.oy;
        let bend = 0;
        const pdx = wx - player.x, pdy = wy - player.y;
        if (Math.abs(pdx) < 12 && Math.abs(pdy) < 12) bend = pdx > 0 ? 2 : -2;
        const sway = Math.round(Math.sin(time * 2 + wx * 0.06 + a.phase) * 0.9 + bend * 0.5);
        const flower = a.kind === 'flower';
        const key = flower ? ['decal_flower_pink', 'decal_flower_white', 'decal_flower_blue', 'decal_flower_gold'][a.fv] : 'decal_tuft_' + a.biome;
        const im = this.sprites.get(key);
        const bx = Math.round(wx - camX - im.width / 2), by = Math.round(wy - camY - im.height);
        const split = Math.floor(im.height * 0.55);
        ctx.drawImage(im, 0, split, im.width, im.height - split, bx, by + split, im.width, im.height - split);
        ctx.drawImage(im, 0, 0, im.width, split, bx + sway, by, im.width, split);
      }
      // water glints: tiny animated shimmer lines
      if (chunk.glints) for (const gl of chunk.glints) {
        const on = Math.sin(time * 1.4 + gl.ph) > 0.15; if (!on) continue;
        const gx = gl.x - camX, gy = gl.y - camY;
        if (gx < -12 || gy < -4 || gx > this.viewW + 12 || gy > this.viewH + 4) continue;
        ctx.drawImage(this.sprites.get('glint' + (Math.floor(time * 2.2 + gl.ph) % 3)), Math.round(gx), Math.round(gy));
      }
    }
    // --- fishing ripples ---
    if (S.ripples) for (const r of S.ripples) {
      const sx = r.x - camX, sy = r.y - camY;
      const rad = 3 + ((time * 9 + r.ph) % 9);
      ctx.strokeStyle = 'rgba(190,233,255,0.7)'; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(sx, sy, rad, 0, 6.29); ctx.stroke();
    }

    // --- social landmarks: compact pixel villages/cities around the wilds ---
    for (const chunk of chunks.chunks.values()) {
      if (chunk.settlement) this._drawSettlement(chunk, camX, camY, time);
      if (chunk.poiProps) for (const prop of chunk.poiProps) {
        const sx = Math.round(prop.x - camX), sy = Math.round(prop.y - camY);
        if (sx < -12 || sy < -16 || sx > this.viewW + 12 || sy > this.viewH + 16) continue;
        if (prop.kind === 'sprite' && prop.key) {
          const im = this.sprites.get(prop.key);
          ctx.drawImage(im, sx - Math.floor(im.width / 2), sy - im.height);
          continue;
        } else if (prop.kind === 'lantern') {
          ctx.fillStyle = '#6c4938'; ctx.fillRect(sx, sy - 8, 2, 10);
          ctx.globalAlpha = 0.55 + 0.2 * Math.sin(time * 2.4 + prop.phase); ctx.fillStyle = '#ffd875'; ctx.fillRect(sx - 1, sy - 10 + Math.sin(time * 2.4 + prop.phase), 4, 3); ctx.globalAlpha = 1;
        } else if (prop.kind === 'rubble') {
          ctx.fillStyle = '#75677f'; ctx.fillRect(sx - 4, sy - 3, 8, 4); ctx.fillStyle = '#aa9bb1'; ctx.fillRect(sx - 2, sy - 5, 4, 2);
        } else if (prop.kind === 'crate') {
          ctx.fillStyle = '#765039'; ctx.fillRect(sx - 3, sy - 5, 7, 6); ctx.fillStyle = '#b17b4d'; ctx.fillRect(sx - 2, sy - 3, 5, 1);
        } else { ctx.fillStyle = '#526f50'; ctx.fillRect(sx - 4, sy - 5, 8, 5); ctx.fillStyle = '#89a56b'; ctx.fillRect(sx - 2, sy - 6, 4, 2); }
      }
    }

    this._drawWeatherGround(S, camX, camY, time);

    // --- Y-sorted drawables ---
    const drawables = this._drawables;
    drawables.length = 0;
    for (const chunk of chunks.chunks.values()) for (const node of chunk.nodes.values()) {
      if (node.x - camX < -40 || node.y - camY < -40 || node.x - camX > this.viewW + 40 || node.y - camY > this.viewH + 40) continue;
      drawables.push({ y: node.y + 6, kind: 'node', node });
    }
    for (const b of buildings.buildings) if (b.x - camX > -48 && b.y - camY > -64 && b.x - camX < this.viewW + 48 && b.y - camY < this.viewH + 48) drawables.push({ y: b.y + (b.type === 'floor' ? -999 : 6), kind: 'building', b });
    for (const e of combat.enemies) if (e.hp > 0 && e.x - camX > -64 && e.y - camY > -72 && e.x - camX < this.viewW + 64 && e.y - camY < this.viewH + 48) drawables.push({ y: e.y + 6, kind: 'enemy', e });
    if (merchant && merchant.x - camX > -48 && merchant.y - camY > -64 && merchant.x - camX < this.viewW + 48 && merchant.y - camY < this.viewH + 48) drawables.push({ y: merchant.y + 6, kind: 'merchant', m: merchant });
    for (const v of (S.villagers && S.villagers.list) || []) if (!v.indoors && v.downT <= 0 && v.x - camX > -40 && v.y - camY > -56 && v.x - camX < this.viewW + 40 && v.y - camY < this.viewH + 40) drawables.push({ y: v.y + 6, kind: 'villager', v });
    for (const t of (S.traders && S.traders.list) || []) if (t.x - camX > -40 && t.y - camY > -56 && t.x - camX < this.viewW + 40 && t.y - camY < this.viewH + 40) drawables.push({ y: t.y + 6, kind: 'trader', t });
    const visGuardians = [];
    for (const g of (S.guardians && S.guardians.list) || []) if (g.downT <= 0 && g.x - camX > -40 && g.y - camY > -56 && g.x - camX < this.viewW + 40 && g.y - camY < this.viewH + 40) { drawables.push({ y: g.y + 6, kind: 'guardian', g }); visGuardians.push(g); }
    // nameplate de-overlap (v2.18): guardians patrolling in a bunch used
    // to stack their labels into unreadable mush — assign stacked rows
    visGuardians.sort((a, b2) => a.y - b2.y);
    const placedLabels = [];
    for (const g of visGuardians) {
      let row = 0;
      while (placedLabels.some((p) => Math.abs(p.x - g.x) < 64 && Math.abs(p.ly - (g.y - row * 10)) < 9)) row++;
      g._lrow = row;
      placedLabels.push({ x: g.x, ly: g.y - row * 10 });
    }
    for (const chunk of chunks.chunks.values()) { const ws = villageWaystone(chunk.cx, chunk.cy); if (ws && ws.x - camX > -48 && ws.y - camY > -64 && ws.x - camX < this.viewW + 48 && ws.y - camY < this.viewH + 48) drawables.push({ y: ws.y + 6, kind: 'vstone', ws }); }
    if (!isDepth()) for (const chunk of chunks.chunks.values()) { const ce = caveEntranceAt(chunk.cx, chunk.cy); if (ce && ce.x - camX > -48 && ce.y - camY > -64 && ce.x - camX < this.viewW + 48 && ce.y - camY < this.viewH + 48) drawables.push({ y: ce.y + 6, kind: 'caveent', ce }); }
    if (isDepth()) { const di = depthInfo(); drawables.push({ y: di.ay * TILE + 14, kind: 'caveexit', di }); }
    for (const chunk of chunks.chunks.values()) for (const b of chunk.villageBuildings || []) if (b.x - camX > -56 && b.y - camY > -96 && b.x - camX < this.viewW + 56 && b.y - camY < this.viewH + 48) drawables.push({ y: b.y + 6, kind: 'vbuild', b });
    if (S.critters) for (const c of S.critters.list) if (c.x - camX > -32 && c.y - camY > -32 && c.x - camX < this.viewW + 32 && c.y - camY < this.viewH + 32) drawables.push({ y: c.y + 4, kind: 'critter', c });
    if (!isDepth()) for (const chunk of chunks.chunks.values()) for (const L of villageLights(chunk.cx, chunk.cy)) if (L.x - camX > -48 && L.y - camY > -48 && L.x - camX < this.viewW + 48 && L.y - camY < this.viewH + 48) drawables.push({ y: L.y + 4, kind: 'vlight', L });
    drawables.push({ y: player.y + 6, kind: 'player' });
    drawables.sort((a, b) => a.y - b.y);

    // --- ability meteor fuses share the telegraph language ---
    if (S.meteors) for (const m of S.meteors) {
      const sx = Math.round(m.x - camX), sy = Math.round(m.y - camY);
      const frac = 1 - m.t / m.dur;
      ctx.save();
      ctx.strokeStyle = '#ff9d5c'; ctx.lineWidth = 1; ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.arc(sx, sy, 34, 0, 6.29); ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 0.15 + frac * 0.3; ctx.fillStyle = '#ff9d5c';
      ctx.beginPath(); ctx.arc(sx, sy, 34 * frac, 0, 6.29); ctx.fill();
      ctx.restore(); ctx.globalAlpha = 1;
    }
    // --- boss telegraph danger zone (under entities) ---
    if (combat.telegraph) {
      const tg = combat.telegraph;
      const sx = Math.round(tg.x - camX), sy = Math.round(tg.y - camY);
      const frac = 1 - tg.t / tg.dur;
      ctx.save();
      ctx.strokeStyle = '#ff3b5c'; ctx.lineWidth = 1; ctx.setLineDash([4, 3]);
      ctx.beginPath(); ctx.arc(sx, sy, tg.r, 0, 6.29); ctx.stroke();
      ctx.setLineDash([]);
      ctx.globalAlpha = 0.16 + frac * 0.3; ctx.fillStyle = '#ff3b5c';
      ctx.beginPath(); ctx.arc(sx, sy, tg.r * frac, 0, 6.29); ctx.fill();
      ctx.restore(); ctx.globalAlpha = 1;
    }
    // Per-creature telegraphs are deliberately distinct from the legacy boss marker.
    for (const e of combat.enemies) if (e.hp > 0 && e.skillState === 'telegraph') {
      const sx = Math.round(e.telegraphX - camX), sy = Math.round(e.telegraphY - camY), r = Math.max(8, e.telegraphR || e.skill?.range || 24);
      if (sx < -r || sy < -r || sx > this.viewW + r || sy > this.viewH + r) continue;
      const frac = Math.max(0, Math.min(1, 1 - e.telegraphT / (e.skill?.telegraph || 1)));
      ctx.save(); ctx.strokeStyle = e.skill?.color || '#ff526f'; ctx.lineWidth = 1; ctx.setLineDash([3, 2]);
      ctx.beginPath();
      if (e.skill?.attack === 'pounce' || e.skill?.attack === 'sting') { ctx.moveTo(e.x - camX, e.y - camY); ctx.lineTo(sx, sy); ctx.lineTo(sx + 5, sy - 3); ctx.moveTo(sx, sy); ctx.lineTo(sx - 4, sy - 4); }
      else ctx.arc(sx, sy, r, 0, 6.29);
      ctx.stroke(); ctx.setLineDash([]); ctx.globalAlpha = 0.12 + frac * 0.25; ctx.fillStyle = e.skill?.color || '#ff526f';
      if (e.skill?.attack !== 'pounce' && e.skill?.attack !== 'sting') { ctx.beginPath(); ctx.arc(sx, sy, r * frac, 0, 6.29); ctx.fill(); }
      ctx.globalAlpha = 1; drawPixelText(ctx, `COUNTER: ${String(e.skill?.counter || 'DODGE').toUpperCase()}`, sx, sy - r - 8, { scale: 1, color: e.skill?.color || '#fff', align: 'center' }); ctx.restore();
    }

    for (const d of drawables) {
      if (d.kind === 'node') this._drawNode(d.node, camX, camY, time, player);
      else if (d.kind === 'building') this._drawBuilding(d.b, camX, camY, time);
      else if (d.kind === 'enemy') this._drawEnemy(d.e, camX, camY, time);
      else if (d.kind === 'merchant') this._drawMerchant(d.m, camX, camY, time, player);
      else if (d.kind === 'villager') this._drawVillager(d.v, camX, camY, time, player);
      else if (d.kind === 'trader') this._drawTrader(d.t, camX, camY, time, player);
      else if (d.kind === 'guardian') this._drawGuardian(d.g, camX, camY, time);
      else if (d.kind === 'vstone') this._drawVillageWaystone(d.ws, camX, camY, time);
      else if (d.kind === 'critter') this._drawCritter(d.c, camX, camY, time);
      else if (d.kind === 'vbuild') this._drawVillageBuilding(d.b, camX, camY, time, S.darkness || 0);
      else if (d.kind === 'caveent') this._drawCaveEntrance(d.ce, camX, camY, time);
      else if (d.kind === 'caveexit') this._drawCaveExit(d.di, camX, camY, time);
      else if (d.kind === 'vlight') this._drawVillageLight(d.L, camX, camY, time, S.darkness || 0);
      else if (d.kind === 'player') this._drawPlayer(drawS, camX, camY, time);
    }

    // --- loot orbs & projectiles ---
    for (const o of combat.orbs) {
      if (!o.active) continue;
      const sx = Math.round(o.x - camX), sy = Math.round(o.y - camY + Math.sin(time * 6 + o.x) * 1.5);
      if (sx < -8 || sy < -8 || sx > this.viewW + 8 || sy > this.viewH + 8) continue;
      if (o.kind === 'gear') {
        ctx.fillStyle = '#c792ff'; ctx.fillRect(sx - 3, sy - 3, 6, 6);
        ctx.fillStyle = '#fff8e7'; ctx.fillRect(sx - 1, sy - 3, 2, 2);
        ctx.fillStyle = '#8c4bd0'; ctx.fillRect(sx - 1, sy + 1, 2, 2);
      } else {
        ctx.fillStyle = o.kind === 'gold' ? '#ffc94d' : o.kind === 'gem' ? '#4ef2ff' : '#7ee081';
        ctx.fillRect(sx - 2, sy - 2, 4, 4);
        ctx.fillStyle = '#fff8e7'; ctx.fillRect(sx - 1, sy - 1, 1, 1);
      }
    }
    ctx.globalCompositeOperation = 'lighter';
    for (const p of combat.projectiles) {
      if (!p.active) continue;
      const sx = Math.round(p.x - camX), sy = Math.round(p.y - camY);
      if (p.from === 'enemy' && p.sprite && (this.sprites.has(p.sprite) || this.sprites.anims[p.sprite])) {
        // sprite projectiles: the witch's hex orb, the sprout's seed pod
        let key = p.sprite;
        const seq = this.sprites.anims[p.sprite]?.idle;
        if (seq && seq.length > 1) key = seq[Math.floor(Date.now() / 90) % seq.length];
        if (this.sprites.has(key)) {
          const sz = this.sprites.size(key);
          ctx.drawImage(this.sprites.get(key), sx - Math.round(sz.w / 2), sy - Math.round(sz.h / 2));
          continue;
        }
      }
      if (p.from === 'enemy' && p.element === 'nature' && this.sprites.has('hex_orb')) {
        // the bog witch hurls her swirling hex orb (sliced from her sheet)
        ctx.drawImage(this.sprites.get('hex_orb'), sx - 14, sy - 14);
        continue;
      }
      ctx.fillStyle = p.element === 'flame' ? '#ff9d5c' : p.element === 'void' ? '#c792ff' : '#4ef2ff';
      ctx.fillRect(sx - p.r, sy - p.r, p.r * 2, p.r * 2);
      ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillRect(sx - 1, sy - 1, 2, 2);
    }
    ctx.globalCompositeOperation = 'source-over';

    // --- dash ghosts ---
    for (const g of vfx.ghosts) {
      ctx.globalAlpha = (g.life / g.maxLife) * 0.45;
      ctx.drawImage(g.canvas, Math.round(g.x - camX), Math.round(g.y - camY));
      ctx.globalAlpha = 1;
    }
    // --- slash sprites (Flow) ---
    if (this.sprites && this.sprites.anims.slashfx) {
      const seq = this.sprites.anims.slashfx.idle;
      ctx.globalCompositeOperation = 'lighter';
      for (const s of vfx.slashes) {
        const prog = 1 - s.life / s.maxLife;
        const key = seq[Math.min(seq.length - 1, Math.floor(prog * seq.length))];
        const im = this.sprites.get(key);
        if (!im) continue;
        const sx = Math.round(s.x - camX), sy = Math.round(s.y - camY);
        ctx.save();
        ctx.translate(sx, sy);
        ctx.rotate(s.ang + Math.PI / 2);
        if (s.flip) ctx.scale(1, -1);
        ctx.globalAlpha = prog > 0.75 ? 1 - (prog - 0.75) * 2.4 : 1;
        ctx.drawImage(im, -28, -28);
        ctx.restore();
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';
    }
    // --- particles ---
    for (const p of vfx.particles) {
      if (!p.active) continue;
      const sx = Math.round(p.x - camX), sy = Math.round(p.y - camY);
      if (sx < -6 || sy < -6 || sx > this.viewW + 6 || sy > this.viewH + 6) continue;
      ctx.globalAlpha = Math.max(0, Math.min(1, p.life / p.maxLife + 0.25));
      if (p.glow) ctx.globalCompositeOperation = 'lighter';
      ctx.fillStyle = p.color;
      ctx.fillRect(sx, sy, p.size, p.size);
      if (p.glow) ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 1;
    }
    // --- lightning & shockwaves ---
    ctx.globalCompositeOperation = 'lighter';
    for (const b of vfx.bolts) {
      ctx.globalAlpha = b.life / b.maxLife;
      ctx.strokeStyle = '#4ef2ff'; ctx.lineWidth = 2;
      ctx.beginPath(); b.pts.forEach((pt, i) => { const sx = pt.x - camX, sy = pt.y - camY; i ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy); }); ctx.stroke();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1;
      ctx.beginPath(); b.pts.forEach((pt, i) => { const sx = pt.x - camX, sy = pt.y - camY; i ? ctx.lineTo(sx, sy) : ctx.moveTo(sx, sy); }); ctx.stroke();
    }
    for (const r of vfx.rings) {
      ctx.globalAlpha = (r.life / r.maxLife) * 0.8;
      ctx.strokeStyle = r.color; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.arc(r.x - camX, r.y - camY, r.r, 0, 6.29); ctx.stroke();
    }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';

    // --- build ghost ---
    if (S.buildGhost) {
      const { tx, ty, ok, type } = S.buildGhost;
      const sx = tx * TILE - camX, sy = ty * TILE - camY;
      ctx.globalAlpha = 0.55;
      ctx.drawImage(this.sprites.get(BUILD_DEFS[type].icon), Math.round(sx + 8 - this.sprites.size(BUILD_DEFS[type].icon).w / 2), Math.round(sy + 8 - this.sprites.size(BUILD_DEFS[type].icon).h / 2));
      ctx.globalAlpha = 1;
      ctx.strokeStyle = ok ? '#7ee081' : '#ff6b6b'; ctx.lineWidth = 1;
      ctx.strokeRect(sx + 0.5, sy + 0.5, TILE - 1, TILE - 1);
    }
    // --- interact target highlight ---
    if (S.targetNode) {
      const n = S.targetNode;
      const pulse = 1 + Math.sin(time * 6) * 0.6;
      ctx.strokeStyle = '#ffc94d'; ctx.lineWidth = 1;
      ctx.strokeRect(Math.round(n.x - 10 - camX), Math.round(n.y - 12 - camY), 20, 22);
      ctx.fillStyle = '#ffc94d';
      ctx.fillRect(Math.round(n.x - 1 - camX), Math.round(n.y - 20 - pulse - camY), 2, 2);
    }

    this._drawWeather(S, camX, camY);
    this._drawMotes(S, camX, camY);
    this._drawLighting(drawS, camX, camY);
    this._drawVignette();

    // --- floating texts: crisp PixelFont bitmap glyphs (Bible 7.1) ---
    for (const t of vfx.texts) {
      if (!t.active) continue;
      const sx = Math.round(t.x - camX), sy = Math.round(t.y - camY);
      const scale = t.crit ? 2 : 1;
      ctx.globalAlpha = Math.max(0, Math.min(1, t.life / (t.maxLife * 0.6)));
      drawPixelText(ctx, t.str, sx, sy, { scale, color: t.color, align: 'center' });
      ctx.globalAlpha = 1;
    }
  }

  /** Pixel-exact contact shadow: a stepped ellipse built from 1px rows,
   *  soft outer ring + darker core. No blur, no antialiasing. */
  /** Realistic light model (v2.11): the sun crosses the sky from the
   * 0.92 sunrise to the 0.50 sunset; the moon mirrors it at night.
   * Returns the active body's shadow direction/length/strength — long
   * soft shadows at the horizon, short crisp ones overhead, fading
   * out entirely in the twilight gap, exactly like the real sky. */
  _computeSun(frac, inCave) {
    if (inCave) return { alpha: 0, glow: 0, dirX: 0, dirY: 0, len: 0, isDay: true };
    const DAYLEN = 0.58; // sunrise 0.92 -> sunset 0.50 (wraps midnight)
    const dp = (frac - 0.92 + 1) % 1;
    const isDay = dp < DAYLEN;
    const p = isDay ? dp / DAYLEN : (dp - DAYLEN) / (1 - DAYLEN);
    const elev = Math.sin(Math.PI * p);
    const fade = Math.min(1, elev / 0.14); // shadows dissolve at the horizon
    return {
      isDay, elev,
      dirX: -Math.cos(Math.PI * p),
      dirY: Math.sin(Math.PI * p) * 0.5,
      len: 0.30 + (1 - elev) * 1.25,
      alpha: (isDay ? 0.20 + 0.26 * elev : 0.10 + 0.14 * elev) * fade,
      glow: isDay ? (1 - elev) * 0.16 : 0.045,
    };
  }

  _silhouette(img, moon) {
    if (!img || !img.width) return null;
    let e = this._silCache && this._silCache.get(img);
    if (!e) {
      const mk = (color) => {
        const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
        const g = c.getContext('2d');
        g.drawImage(img, 0, 0);
        g.globalCompositeOperation = 'source-in';
        g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
        return c;
      };
      e = { sun: mk('#0d0a18'), moon: mk('#101c3f') };
      (this._silCache || (this._silCache = new WeakMap())).set(img, e);
    }
    return moon ? e.moon : e.sun;
  }

  /** Project the sprite's own silhouette onto the ground along the
   * active light body's direction — a real cast shadow. */
  _castShadow(img, cx, groundY, camX, camY, dw, dh) {
    const sun = this._sun;
    if (!sun || sun.alpha <= 0.01 || !img) return;
    const sil = this._silhouette(img, !sun.isDay);
    if (!sil) return;
    const w = dw || img.width, h = dh || img.height;
    const L = sun.len, dx = sun.dirX, dy = sun.dirY;
    const gx = cx - camX, gy = groundY - camY;
    const sc = this.renderScale || 1, ox = this.offsetX || 0, oy = this.offsetY || 0;
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = sun.alpha;
    ctx.setTransform(sc, 0, -dx * L * sc, -dy * L * sc, (gx - w / 2 + dx * L * h) * sc + ox, (gy + dy * L * h) * sc + oy);
    ctx.drawImage(sil, 0, 0, w, h);
    ctx.restore();
  }

  _contactShadow(x, footY, w, h, camX = this.camX, camY = this.camY) {
    const ctx = this.ctx;
    const cx = Math.round(x - camX), cy = Math.round(footY - camY);
    const rx = Math.max(3, Math.round(w / 2)), ry = Math.max(2, Math.round(h / 2));
    for (let dy = -ry; dy <= ry; dy++) {
      const f = Math.sqrt(Math.max(0, 1 - (dy * dy) / (ry * ry + 0.01)));
      const hw = Math.round(rx * f);
      if (hw <= 0) continue;
      ctx.fillStyle = 'rgba(14,10,30,0.26)';
      ctx.fillRect(cx - hw, cy + dy, hw * 2, 1);
      const hi = Math.round(hw * 0.68);
      if (hi > 0 && Math.abs(dy) <= ry - 1) { ctx.fillStyle = 'rgba(14,10,30,0.30)'; ctx.fillRect(cx - hi, cy + dy, hi * 2, 1); }
    }
  }

  _drawNode(node, camX, camY, time, player) {
    const def = NODE_TYPES[node.type];
    let baseSprite = def.sprite;
    if (node.type === 'tree') {
      // meadow oaks come in several species (Flow-generated), picked
      // deterministically per tree: classic oak stays the majority
      const h = Math.abs(Math.sin(node.tx * 127.1 + node.ty * 311.7) * 43758.5453) % 1;
      const species = h < 0.40 ? 'oak0' : h < 0.55 ? 'tree_oak2' : h < 0.70 ? 'tree_tall' : h < 0.85 ? 'tree_autumn' : 'tree_blossom';
      if (species === 'oak0' || this.sprites.has(species)) baseSprite = species;
    } else if (TREE_SPECIES[node.type]) {
      const list = TREE_SPECIES[node.type];
      const h = Math.abs(Math.sin(node.tx * 127.1 + node.ty * 311.7) * 43758.5453) % 1;
      const pick = list[Math.floor(h * list.length) % list.length];
      if (pick === def.sprite || this.sprites.has(pick)) baseSprite = pick;
    }
    const skey = this.sprites.variant(baseSprite, time, node.sway * 3);
    const img = this.sprites.get(skey, { flash: node.hitT > 0.05 });
    const sz = this.sprites.size(skey);
    const isTree = node.type === 'tree' || node.type === 'pine' || node.type === 'voidtree' || node.type === 'deserttree' || node.type === 'swamptree' || node.type === 'hitree' || node.type === 'lotree';
    // (v2.18: the old shear sway was removed at the owner's request —
    // trees stand still until real Flow-generated idle frames land.)
    const hitShake = node.hitT > 0 ? Math.round((Math.random() - 0.5) * 2) : 0;
    const dy = 0;
    this._contactShadow(node.x, node.y + 8, Math.min(30, Math.max(12, sz.w * 0.62)), sz.h >= 40 ? 9 : 6, camX, camY);
    if (isTree) this._castShadow(img, node.x, node.y + 8, camX, camY, sz.w, sz.h);
    // canopy occlusion fade (Bible 5.1): never hide the player behind leaves
    let alpha = 1;
    if (isTree && player && player.y < node.y - 2 && player.y > node.y - 52 && Math.abs(player.x - node.x) < 26) alpha = 0.45;
    this.ctx.globalAlpha = alpha;
    this.ctx.drawImage(img, Math.round(node.x - sz.w / 2 + hitShake - camX), Math.round(node.y + 8 - sz.h + dy - camY));
    this.ctx.globalAlpha = 1;
    // crystalline glint: a 3x3 cross sparkle that blinks on fantasy ores
    if ((node.type === 'crystal' || node.type === 'cryo' || node.type === 'shard' || node.type === 'embercrystal') && Math.sin(time * 2.1 + node.sway * 3) > 0.93) {
      const gx = Math.round(node.x - camX), gy = Math.round(node.y - 6 - camY);
      this.ctx.fillStyle = '#ffffff';
      this.ctx.fillRect(gx - 1, gy - 3, 2, 6); this.ctx.fillRect(gx - 3, gy - 1, 6, 2);
    }
    if (node.hp < node.maxHp && node.maxHp < 9000) {
      const w = 18, frac = Math.max(0, node.hp / node.maxHp);
      this.ctx.fillStyle = '#120e16'; this.ctx.fillRect(Math.round(node.x - w / 2 - camX), Math.round(node.y - sz.h - 6 - camY), w, 3);
      this.ctx.fillStyle = '#7ee081'; this.ctx.fillRect(Math.round(node.x - w / 2 - camX), Math.round(node.y - sz.h - 6 - camY), Math.round(w * frac), 3);
    }
  }

  _blit(img, entry, x, y) { this.ctx.drawImage(img, x, y); }

  _drawSettlement(chunk, camX, camY, time) {
    const ctx = this.ctx, ruin = chunk.settlement.kind === 'ruins', city = chunk.settlement.kind === 'city';
    const x = chunk.cx * CHUNK * TILE + 128 - camX, y = chunk.cy * CHUNK * TILE + 128 - camY;
    if (x < -180 || y < -140 || x > this.viewW + 180 || y > this.viewH + 140) return;
    if (ruin) {
      ctx.fillStyle = '#282536'; ctx.fillRect(x - 66, y - 42, 132, 84);
      ctx.fillStyle = '#5e5369'; ctx.fillRect(x - 60, y - 38, 120, 4); ctx.fillRect(x - 60, y + 34, 120, 4);
      for (let i = 0; i < 5; i++) { const px = x - 54 + i * 26, height = 16 + ((i * 13 + chunk.cx * 7 + chunk.cy * 3) % 20); ctx.fillStyle = i % 2 ? '#776a83' : '#625770'; ctx.fillRect(px, y - 34, 7, height); ctx.fillStyle = '#a58dbc'; ctx.fillRect(px + 2, y - 35, 3, 2); }
      ctx.fillStyle = '#c792ff'; ctx.globalAlpha = 0.45 + 0.25 * Math.sin(time * 1.5 + (chunk.settlement.seed || 0) * 9); ctx.fillRect(Math.round(x - 1), Math.round(y - 2), 3, 3); ctx.globalAlpha = 1;
      return;
    }
    // Packed-earth plots: each building stands IN a speckled dirt plot that
    // is wider than its walls and reaches below its base line, so the house
    // reads as planted in cleared village ground, never pasted on grass.
    const dirtSets = {
      badlands: ['#a5713d', '#855a2e', '#c08d52'],
      tundra: ['#8fa2b5', '#71859a', '#aebfd0'],
      mire: ['#4c5a41', '#3a4633', '#5f7052'],
      void: ['#53396e', '#402a56', '#6a4a8a'],
    };
    const dirt = dirtSets[chunk.settlement.biome] || ['#7a5a38', '#5e422a', '#96754c'];
    const blob = (bx, by, rx, ry, a, col) => { ctx.globalAlpha = a; ctx.fillStyle = col; ctx.beginPath(); ctx.ellipse(bx, by, rx, ry, 0, 0, 6.29); ctx.fill(); };
    blob(x, y + 26, city ? 104 : 84, city ? 34 : 27, 0.20, dirt[0]);
    blob(x, y + 26, city ? 78 : 62, city ? 25 : 20, 0.20, dirt[0]);
    for (const b of chunk.villageBuildings || []) {
      const bx = b.x - camX, by = b.y - camY;
      if (bx < -100 || by < -50 || bx > this.viewW + 100 || by > this.viewH + 50) continue;
      const hw = this.sprites.size(b.key).w / 2;
      blob(bx, by - 1, hw + 10, 15, 0.55, dirt[0]);
      blob(bx, by - 1, hw + 5, 11, 0.55, dirt[0]);
      let hsh = (b.seed * 997) % 1;
      const rnd = () => { hsh = (hsh * 9301 + 49297) % 233280; return hsh / 233280; };
      for (let i = 0; i < 22; i++) {
        const px = bx + (rnd() * 2 - 1) * (hw + 7), py = by - 1 + (rnd() * 2 - 1) * 12;
        if (((px - bx) / (hw + 9)) ** 2 + ((py - by + 1) / 14) ** 2 > 1) continue;
        ctx.globalAlpha = 0.5; ctx.fillStyle = i % 3 ? dirt[1] : dirt[2];
        ctx.fillRect(Math.round(px), Math.round(py), i % 4 ? 2 : 3, 2);
      }
    }
    ctx.globalAlpha = 1;
  }

  _drawBuilding(b, camX, camY, time) {
    const def = BUILD_DEFS[b.type];
    const bkey = this.sprites.variant(def.icon, time, b.id || 0);
    const img = this.sprites.get(bkey);
    const sz = this.sprites.size(bkey);
    if (b.type === 'floor') { this.ctx.drawImage(img, Math.round(b.tx * TILE - camX), Math.round(b.ty * TILE - camY)); return; }
    this._contactShadow(b.x, b.y + 8, Math.min(28, sz.w * 0.8), 6, camX, camY);
    this._castShadow(img, b.x, b.y + 8, camX, camY, sz.w, sz.h);
    this.ctx.drawImage(img, Math.round(b.x - sz.w / 2 - camX), Math.round(b.y + 8 - sz.h - camY));
    if (def.machine === 'turret' || def.machine === 'quarry' || def.machine === 'lumber') {
      const bob = Math.round(Math.sin(time * 3 + b.id) * 0.8);
      this.ctx.fillStyle = '#4ef2ff'; this.ctx.fillRect(Math.round(b.x - 1 - camX), Math.round(b.y - sz.h - 3 + bob - camY), 2, 2);
    }
    if (b.type === 'chest' && b.storage && Object.keys(b.storage).length) {
      this.ctx.fillStyle = '#ffc94d';
      this.ctx.fillRect(Math.round(b.x - 1 - camX), Math.round(b.y - sz.h - 5 + Math.sin(time * 4) * 1 - camY), 2, 2);
    }
  }




  /** Weather that touches the ground: rain puddles with shimmer and
   * splash rings; snow that slowly dust​s the land white while it falls
   * and melts away after. Snow cover is a renderer state lerped by dt. */
  _drawWeatherGround(S, camX, camY, time) {
    const { ctx } = this;
    const target = (S.weather === 'snow' || S.weather === 'blizzard') ? 1 : 0;
    this._snowCover = Math.max(0, Math.min(1, (this._snowCover || 0) + (target - (this._snowCover || 0)) * (S.renderDt || 1 / 60) * 0.06));
    const tx0 = Math.floor(camX / TILE) - 1, ty0 = Math.floor(camY / TILE) - 1;
    const tx1 = tx0 + Math.ceil(this.viewW / TILE) + 2, ty1 = ty0 + Math.ceil(this.viewH / TILE) + 2;
    if (S.weather === 'rain') {
      for (let ty = ty0; ty < ty1; ty++) for (let tx = tx0; tx < tx1; tx++) {
        const h = hash2(tx, ty, 9911);
        if (h > 0.09) continue;
        const g = groundAt(tx, ty);
        if (g.water || g.dirt || g.cave) continue;
        const cxp = tx * TILE + 8 - camX, cyp = ty * TILE + 10 - camY;
        const shimmer = 0.26 + 0.07 * Math.sin(time * 2 + h * 40);
        ctx.fillStyle = `rgba(150,195,235,${shimmer.toFixed(3)})`;
        ctx.beginPath(); ctx.ellipse(Math.round(cxp), Math.round(cyp), 5 + h * 22, 2.2, 0, 0, 6.29); ctx.fill();
        ctx.fillStyle = 'rgba(225,242,255,0.35)';
        ctx.fillRect(Math.round(cxp - 3 + h * 10), Math.round(cyp - 1), 3, 1);
      }
      for (let i = 0; i < 16; i++) {
        const cyc = Math.floor(time * 5) + i * 13;
        const hx = hash2(cyc, i, 771), hy = hash2(i, cyc, 772);
        const ph = (time * 5 + i * 0.37) % 1;
        if (ph > 0.4) continue;
        ctx.strokeStyle = `rgba(190,225,250,${(0.5 * (1 - ph / 0.4)).toFixed(3)})`; ctx.lineWidth = 1;
        ctx.beginPath(); ctx.ellipse(Math.round(hx * this.viewW), Math.round(hy * this.viewH), 1 + ph * 5, 0.8 + ph * 1.6, 0, 0, 6.29); ctx.stroke();
      }
    }
    if (this._snowCover > 0.02) {
      const cover = this._snowCover;
      for (let ty = ty0; ty < ty1; ty++) for (let tx = tx0; tx < tx1; tx++) {
        const h = hash2(tx, ty, 9931);
        if (h > 0.6) continue;
        const g = groundAt(tx, ty);
        if (g.water || g.cave) continue;
        const tundra = g.biome.id === 'tundra';
        const a = cover * (tundra ? 0.85 : 0.45);
        const bx = tx * TILE - camX, by = ty * TILE - camY;
        ctx.fillStyle = `rgba(240,248,255,${(a * 0.28).toFixed(3)})`;
        ctx.fillRect(bx, by, TILE, TILE);
        ctx.fillStyle = `rgba(255,255,255,${(a * 0.8).toFixed(3)})`;
        ctx.fillRect(bx + Math.floor(h * 40) % 12, by + Math.floor(h * 71) % 12, 3, 2);
        ctx.fillRect(bx + Math.floor(h * 97) % 10, by + Math.floor(h * 53) % 10, 2, 2);
      }
    }
  }

  /** Cave entrances, dressed by biome: grass hole / timber mine / ice rift. */
  _drawCaveEntrance(ce, camX, camY, time) {
    const { ctx } = this;
    const sx = Math.round(ce.x - camX), sy = Math.round(ce.y - camY);
    this._contactShadow(ce.x, ce.y + 4, 26, 5, camX, camY);
    if (ce.type === 'mine') {
      ctx.fillStyle = '#5d5648'; ctx.fillRect(sx - 14, sy - 6, 9, 7); ctx.fillRect(sx + 6, sy - 7, 10, 8);
      ctx.fillStyle = '#7d7468'; ctx.fillRect(sx - 13, sy - 6, 4, 2); ctx.fillRect(sx + 8, sy - 7, 4, 2);
      ctx.fillStyle = '#0b0705'; ctx.fillRect(sx - 8, sy - 12, 16, 14);
      ctx.fillStyle = '#6b4a2c'; ctx.fillRect(sx - 11, sy - 13, 3, 15); ctx.fillRect(sx + 8, sy - 13, 3, 15); ctx.fillRect(sx - 12, sy - 15, 24, 3);
      ctx.fillStyle = '#8a6b42'; ctx.fillRect(sx - 12, sy - 15, 24, 1);
      const fl = 0.6 + 0.4 * Math.sin(time * 9 + ce.tx);
      ctx.fillStyle = `rgba(255,190,90,${(0.85 * fl).toFixed(3)})`; ctx.fillRect(sx + 10, sy - 8, 2, 2);
    } else if (ce.type === 'icecave') {
      ctx.fillStyle = '#0a1626'; ctx.beginPath(); ctx.ellipse(sx, sy - 3, 11, 7, 0, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#12304a'; ctx.beginPath(); ctx.ellipse(sx, sy - 2, 7, 4, 0, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#dceefc'; ctx.fillRect(sx - 12, sy - 9, 5, 3); ctx.fillRect(sx + 7, sy - 10, 6, 3); ctx.fillRect(sx - 3, sy - 11, 5, 2);
      ctx.fillStyle = '#ffffff'; ctx.fillRect(sx - 8, sy - 7, 1, 3); ctx.fillRect(sx + 2, sy - 8, 1, 4); ctx.fillRect(sx + 8, sy - 6, 1, 2);
      ctx.fillStyle = 'rgba(159,216,255,0.8)'; ctx.fillRect(sx - 4 + Math.round(Math.sin(time * 1.4 + ce.ty) * 2), sy - 4, 1, 1);
    } else {
      ctx.fillStyle = '#060504'; ctx.beginPath(); ctx.ellipse(sx, sy - 1, 12, 5.5, 0, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#12100e'; ctx.beginPath(); ctx.ellipse(sx, sy - 1, 8, 3.5, 0, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#6e6156'; ctx.fillRect(sx - 13, sy - 4, 4, 3); ctx.fillRect(sx + 10, sy - 5, 5, 3); ctx.fillRect(sx - 5, sy - 7, 4, 2); ctx.fillRect(sx + 4, sy + 2, 4, 2);
      ctx.fillStyle = '#8a7d6d'; ctx.fillRect(sx - 12, sy - 4, 2, 1); ctx.fillRect(sx + 11, sy - 5, 2, 1);
      if (ce.biome === 'mire') { ctx.fillStyle = '#9dfff4'; ctx.fillRect(sx - 9, sy - 8, 1, 1); ctx.fillRect(sx + 9, sy - 3, 1, 1); }
    }
    const mote = Math.sin(time * 0.9 + ce.tx * 1.7) * 2;
    ctx.fillStyle = 'rgba(230,225,210,0.5)'; ctx.fillRect(sx - 4 + Math.round(mote), sy - 12, 1, 1); ctx.fillRect(sx + 5 - Math.round(mote), sy - 9, 1, 1);
  }

  /** The cave's way out: a shaft of daylight over the entry clearing. */
  _drawCaveExit(di, camX, camY, time) {
    const { ctx } = this;
    const ex = di.ax * TILE + 8, ey = di.ay * TILE + 8;
    const sx = Math.round(ex - camX), sy = Math.round(ey - camY);
    const grad = ctx.createLinearGradient(0, sy - 52, 0, sy + 2);
    grad.addColorStop(0, 'rgba(255,244,200,0)');
    grad.addColorStop(1, 'rgba(255,244,200,0.34)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.moveTo(sx - 6, sy - 52); ctx.lineTo(sx + 6, sy - 52); ctx.lineTo(sx + 13, sy + 2); ctx.lineTo(sx - 13, sy + 2); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#6e6156';
    ctx.fillRect(sx - 13, sy + 1, 5, 3); ctx.fillRect(sx + 8, sy + 1, 5, 3); ctx.fillRect(sx - 3, sy + 3, 6, 2);
    for (let i = 0; i < 3; i++) {
      const f = (time * 0.4 + i / 3) % 1;
      ctx.fillStyle = `rgba(255,240,190,${(0.75 * (1 - f)).toFixed(3)})`;
      ctx.fillRect(sx + Math.round(Math.sin(f * 6 + i * 2) * 4), Math.round(sy - f * 30), 1, 1);
    }
  }

  _drawVillageBuilding(b, camX, camY, time, darkness) {
    const img = this.sprites.get(b.key);
    const sz = this.sprites.size(b.key);
    const sx = Math.round(b.x - sz.w / 2 - camX), sy = Math.round(b.y - sz.h + 8 - camY);
    this._contactShadow(b.x, b.y + 8, sz.w * 0.98, 4, camX, camY);
    this._castShadow(img, b.x, b.y + 8, camX, camY, sz.w, sz.h);
    this.ctx.drawImage(img, sx, sy);
    // Grass tufts overlapping the baked-in foundation's front edge.
    {
      const ctx = this.ctx, gy = Math.round(b.y - camY);
      const biome = b.key.split('_')[1];
      const tuftCols = { mire: ['#3f6b3a', '#5c8a4a'], badlands: ['#b39b58', '#8f7a3e'], tundra: ['#a8b8a0', '#87997f'], void: ['#7a4fc0', '#9a6ae0'] }[biome] || ['#3e7d32', '#57a047'];
      let hsh = (b.seed * 613) % 1;
      const rnd = () => { hsh = (hsh * 9301 + 49297) % 233280; return hsh / 233280; };
      const tufts = biome === 'tundra' ? 4 : 6;
      for (let i = 0; i < tufts; i++) {
        const txp = sx + 4 + Math.floor(rnd() * (sz.w - 8));
        const th = 3 + Math.floor(rnd() * 3);
        ctx.fillStyle = tuftCols[i % 2];
        ctx.fillRect(txp, gy + 8 - th, 1, th);
        ctx.fillRect(txp - 1, gy + 8 - Math.max(2, th - 1), 1, Math.max(2, th - 1));
        ctx.fillRect(txp + 1, gy + 8 - Math.max(2, th - 2), 1, Math.max(2, th - 2));
      }
      ctx.fillStyle = '#7d7468';
      ctx.fillRect(sx + 2, gy + 7, 3, 2); ctx.fillRect(sx + sz.w - 4, gy + 7, 2, 2);
    }
    // chimney smoke: three puffs rising and fading on a loop
    if (b.chimneyX !== null && b.chimneyX !== undefined) {
      const cxp = b.x + b.chimneyX - camX, cyp = b.y - (sz.h - 6) + 10 - camY;
      for (let k = 0; k < 3; k++) {
        const f = (time * 0.32 + b.seed + k / 3) % 1;
        this.ctx.fillStyle = `rgba(226,222,230,${(0.34 * (1 - f)).toFixed(3)})`;
        this.ctx.beginPath();
        this.ctx.arc(Math.round(cxp + Math.sin(f * 5 + b.seed) * 3 + f * 5), Math.round(cyp - f * 24), 2 + f * 4.5, 0, 6.29);
        this.ctx.fill();
      }
    }
    // windows glow after dark, with a candle-like flicker
    if (darkness > 0.22) {
      const flick = 0.72 + 0.28 * Math.sin(time * 11 + b.seed * 23) * Math.sin(time * 5.3 + b.seed * 7);
      const gx = Math.round(b.x - camX), gy = Math.round(b.y - (sz.h - 6) * 0.42 - camY);
      const grad = this.ctx.createRadialGradient(gx, gy, 1, gx, gy, 17);
      grad.addColorStop(0, `rgba(255,183,84,${(0.30 * flick * Math.min(1, darkness)).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(255,183,84,0)');
      this.ctx.fillStyle = grad;
      this.ctx.fillRect(gx - 17, gy - 17, 34, 34);
    }
  }

  _drawCritter(c, camX, camY, time) {
    if (c.kind === 'bfly') {
      const fr = this.sprites.frameInfo('bfly', 'idle', time * 2.4 + c.seed, {});
      const sz = this.sprites.frameSize('bfly');
      const bob = Math.sin(time * 7 + c.seed * 3) * 1.5;
      this._contactShadow(c.x, c.y + 9, 8, 3, camX, camY);
      this.ctx.drawImage(fr.img, Math.round(c.x - sz.w / 2 - camX), Math.round(c.y - 12 + bob - sz.h / 2 - camY));
    } else { // frog: sits, then hops in an arc with a squash on the way
      const img = this.sprites.get('frog0', { flip: c.face < 0 });
      const sz = this.sprites.size('frog0');
      let lift = 0, squash = 1;
      if (c.hopT >= 0) {
        const f = Math.min(1, c.hopT / 0.38);
        lift = Math.sin(f * Math.PI) * 7;
        squash = 1 - Math.sin(f * Math.PI) * 0.18;
      }
      const dh = Math.max(6, Math.round(sz.h * squash));
      this._contactShadow(c.x, c.y + 6, 13, 4, camX, camY);
      this.ctx.drawImage(img, Math.round(c.x - sz.w / 2 - camX), Math.round(c.y + 6 - lift - dh - camY), sz.w, dh);
    }
  }

  _drawEnemy(e, camX, camY, time) {
    const state = e.skillState === 'telegraph' ? 'windup' : e.skillState === 'recovery' ? 'recovery' : e.attackT > 0 ? 'attack' : e.moving ? 'run' : 'idle';
    // 2-stage damage flash: white first half, crimson second half
    const opts = { flip: e.faceLeft };
    if (e.flashT > 0.065) opts.flash = true; else if (e.flashT > 0) opts.crimson = true;
    const fr = this.sprites.frameInfo(e.kind, state, time + e.x * 0.01, opts);
    const img = fr.img;
    const sz = this.sprites.frameSize(e.kind);
    // regular monsters are drawn down to sensible proportions next to the
    // 30x38 player; bosses keep their full native size (they should loom)
    const VSCALE = { slime: 0.6, scorpion: 0.55, wolf: 0.55, witch: 0.55, bee: 0.7, hornet: 0.7, sprout: 0.7 };
    const vs = (e.boss ? 1 : (VSCALE[e.kind] ?? 1)) * (e.elite ? 1.18 : 1);
    const dw = Math.max(8, Math.round(sz.w * vs)), dh = Math.max(8, Math.round(sz.h * vs));
    let sx = Math.round(e.x - dw / 2 - camX), sy = Math.round(e.y + 8 - dh - camY);
    if (e.flying) sy -= 7 + Math.round(Math.sin(time * 6 + (e.orbitPhase || 0) * 3) * 2); // hover bob
    this._contactShadow(e.x, e.y + 8, e.boss ? 52 : Math.max(14, dw * 0.62), e.boss ? 14 : 6, camX, camY);
    this._castShadow(img, e.x, e.y + 8, camX, camY, dw, dh);
    this.ctx.drawImage(img, sx, sy, dw, dh);
    // elemental status tints (v1.2): frozen/rooted = icy veil, burning = ember veil
    if (e.slowT > 0) {
      this.ctx.fillStyle = e.slowF === 0 ? 'rgba(190,230,255,0.55)' : 'rgba(126,200,255,0.35)';
      this.ctx.fillRect(sx + 2, sy + 2, dw - 4, dh - 4);
      this.ctx.fillStyle = '#e8f6ff';
      this.ctx.fillRect(sx + 3, sy + 2, 2, 2); this.ctx.fillRect(sx + dw - 5, sy + 4, 2, 2);
    } else if (e.burnT > 0) {
      this.ctx.fillStyle = 'rgba(255,120,40,0.22)';
      this.ctx.fillRect(sx + 2, sy + 2, dw - 4, dh - 4);
    }
    // boss crack overlays at phase 2 / 3 (Bible 3.6)
    if (e.boss && e.phase >= 2) {
      this.ctx.fillStyle = 'rgba(9,6,18,0.85)';
      const cx0 = sx + Math.floor(dw * 0.3), cy0 = sy + Math.floor(dh * 0.3);
      this.ctx.fillRect(cx0, cy0, 6, 1); this.ctx.fillRect(cx0 + 5, cy0 + 1, 1, 5); this.ctx.fillRect(cx0 + 5, cy0 + 5, 5, 1);
      if (e.phase >= 3) {
        const dx0 = sx + Math.floor(dw * 0.55), dy0 = sy + Math.floor(dh * 0.55);
        this.ctx.fillRect(dx0, dy0, 1, 6); this.ctx.fillRect(dx0 + 1, dy0 + 3, 5, 1); this.ctx.fillRect(dx0 - 4, dy0 + 6, 5, 1);
        this.ctx.fillStyle = '#de6ef5'; // core leaks through the cracks
        this.ctx.fillRect(cx0 + 5, cy0 + 3, 1, 2); this.ctx.fillRect(dx0, dy0 + 2, 1, 2);
      }
    }
    if (e.elite) { this.ctx.fillStyle = '#e07bff'; this.ctx.fillRect(Math.round(e.x - 1 - camX), sy - 4, 2, 2); }
    if (e.hp < e.maxHp) {
      const w = e.boss ? 60 : 20, frac = Math.max(0, e.hp / e.maxHp);
      this.ctx.fillStyle = '#120e16'; this.ctx.fillRect(Math.round(e.x - w / 2 - camX), sy - 4, w, 3);
      this.ctx.fillStyle = e.boss ? '#b04dff' : '#e0483e'; this.ctx.fillRect(Math.round(e.x - w / 2 - camX), sy - 4, Math.round(w * frac), 3);
    }
  }

  _drawMerchant(m, camX, camY, time, player) {
    const fr = this.sprites.frameInfo(m.sprite || 'merchant', 'idle', time, {});
    const sz = this.sprites.frameSize('merchant');
    this._contactShadow(m.x, m.y + 8, 20, 6, camX, camY);
    this._castShadow(fr.img, m.x, m.y + 8, camX, camY, sz.w, sz.h);
    this.ctx.drawImage(fr.img, Math.round(m.x - sz.w / 2 - camX), Math.round(m.y + 8 - sz.h - camY));
    // diegetic speech bubble (Bible 7.3): anchored above THIS merchant,
    // with a pointer triangle - only when the player is close enough
    if (player && Math.hypot(player.x - m.x, player.y - m.y) < 30) {
      const label = '[E] TRADE';
      const w = pixelTextWidth(label, 1) + 8, h = 13;
      const bx = Math.round(m.x - camX - w / 2), by = Math.round(m.y - sz.h - 16 + Math.sin(time * 3) * 1 - camY);
      const ctx = this.ctx;
      ctx.fillStyle = '#120f1f'; ctx.fillRect(bx - 1, by - 1, w + 2, h + 2);
      ctx.fillStyle = '#d99b43'; ctx.fillRect(bx - 1, by - 1, w + 2, 1); ctx.fillRect(bx - 1, by - 1, 1, h + 2);
      ctx.fillStyle = 'rgba(18,16,32,0.92)'; ctx.fillRect(bx, by, w, h);
      ctx.fillStyle = 'rgba(18,16,32,0.92)';
      ctx.fillRect(bx + Math.floor(w / 2) - 2, by + h + 1, 4, 2); ctx.fillRect(bx + Math.floor(w / 2) - 1, by + h + 3, 2, 1);
      drawPixelText(ctx, label, bx + w / 2, by + 3, { scale: 1, color: '#ffd875', align: 'center' });
    }
  }

  _drawVillager(v, camX, camY, time, player) {
    const fr = this.sprites.frameInfo(v.kind, v.moving ? 'run' : 'idle', time * (v.moving ? 1.7 : 1) + v.seed * 3, { flip: v.face < 0 });
    const sz = this.sprites.frameSize(v.kind);
    this._contactShadow(v.x, v.y + 7, 17, 5, camX, camY);
    this._castShadow(fr.img, v.x, v.y + 7, camX, camY, sz.w, sz.h);
    this.ctx.drawImage(fr.img, Math.round(v.x - sz.w / 2 - camX), Math.round(v.y + 7 - sz.h - camY));
    if (player && Math.hypot(player.x - v.x, player.y - v.y) < 28) {
      const label = '[E] TALK';
      const w = pixelTextWidth(label, 1) + 8, h = 13;
      const bx = Math.round(v.x - camX - w / 2), by = Math.round(v.y - sz.h - 14 + Math.sin(time * 3 + v.seed) * 1 - camY);
      const ctx = this.ctx;
      ctx.fillStyle = '#120f1f'; ctx.fillRect(bx - 1, by - 1, w + 2, h + 2);
      ctx.fillStyle = '#d99b43'; ctx.fillRect(bx - 1, by - 1, w + 2, 1); ctx.fillRect(bx - 1, by - 1, 1, h + 2);
      ctx.fillStyle = 'rgba(18,16,32,0.92)'; ctx.fillRect(bx, by, w, h);
      ctx.fillRect(bx + Math.floor(w / 2) - 2, by + h + 1, 4, 2); ctx.fillRect(bx + Math.floor(w / 2) - 1, by + h + 3, 2, 1);
      drawPixelText(ctx, label, bx + w / 2, by + 3, { scale: 1, color: '#ffd875', align: 'center' });
    }
  }

  _drawTrader(t, camX, camY, time, player) {
    const fr = this.sprites.frameInfo(t.def.sprite, 'idle', time + t.seed * 3, { flip: t.face < 0 });
    const sz = this.sprites.frameSize(t.def.sprite);
    this._contactShadow(t.x, t.y + 7, 18, 5, camX, camY);
    this._castShadow(fr.img, t.x, t.y + 7, camX, camY, sz.w, sz.h);
    this.ctx.drawImage(fr.img, Math.round(t.x - sz.w / 2 - camX), Math.round(t.y + 7 - sz.h - camY));
    if (player && Math.hypot(player.x - t.x, player.y - t.y) < 30) {
      const label = '[E] TRADE';
      const w = pixelTextWidth(label, 1) + 8, h = 13;
      const bx = Math.round(t.x - camX - w / 2), by = Math.round(t.y - sz.h - 14 + Math.sin(time * 3 + t.seed) * 1 - camY);
      const ctx = this.ctx;
      ctx.fillStyle = '#120f1f'; ctx.fillRect(bx - 1, by - 1, w + 2, h + 2);
      ctx.fillStyle = '#d99b43'; ctx.fillRect(bx - 1, by - 1, w + 2, 1); ctx.fillRect(bx - 1, by - 1, 1, h + 2);
      ctx.fillStyle = 'rgba(18,16,32,0.92)'; ctx.fillRect(bx, by, w, h);
      ctx.fillRect(bx + Math.floor(w / 2) - 2, by + h + 1, 4, 2); ctx.fillRect(bx + Math.floor(w / 2) - 1, by + h + 3, 2, 1);
      drawPixelText(ctx, label, bx + w / 2, by + 3, { scale: 1, color: '#ffd875', align: 'center' });
    }
  }

  _drawVillageLight(L, camX, camY, time, darkness) {
    const ctx = this.ctx;
    const sx = Math.round(L.x - camX), sy = Math.round(L.y - camY);
    const lit = darkness > 0.03;
    const flick = 0.82 + Math.sin(time * 11 + L.seed * 7) * 0.1 + Math.sin(time * 23 + L.seed * 3) * 0.08;
    if (L.kind === 'campfire') {
      this._contactShadow(L.x, L.y + 2, 20, 5, camX, camY);
      ctx.fillStyle = '#4a4a52'; ctx.fillRect(sx - 8, sy - 1, 4, 3); ctx.fillRect(sx + 4, sy - 1, 4, 3); ctx.fillRect(sx - 2, sy + 1, 5, 3);
      ctx.fillStyle = '#5e3a22'; ctx.fillRect(sx - 7, sy - 3, 14, 3);
      ctx.fillStyle = '#6e4525'; ctx.fillRect(sx - 5, sy - 5, 10, 2);
      if (lit) {
        ctx.fillStyle = '#ff9d3c'; ctx.fillRect(sx - 2, sy - 10 - Math.round(flick * 2), 4, 7);
        ctx.fillStyle = '#ffd24d'; ctx.fillRect(sx - 1, sy - 8 - Math.round(flick * 2), 2, 4);
        if (Math.sin(time * 3 + L.seed) > 0.55) { ctx.fillStyle = 'rgba(255,180,90,0.85)'; ctx.fillRect(sx + 3, sy - 15 - Math.round(flick * 3), 1, 1); }
      } else {
        ctx.fillStyle = '#8a8a92'; ctx.fillRect(sx - 1, sy - 6, 2, 3);
      }
    } else if (L.kind === 'lamp') {
      this._contactShadow(L.x, L.y + 2, 8, 3, camX, camY);
      ctx.fillStyle = '#241a12'; ctx.fillRect(sx - 1, sy - 22, 3, 22);
      ctx.fillStyle = '#120f1f'; ctx.fillRect(sx - 4, sy - 28, 9, 7);
      ctx.fillStyle = lit ? '#ffd98a' : '#5a6270';
      ctx.fillRect(sx - 2, sy - 26, 5, 4);
      ctx.fillStyle = '#d99b43'; ctx.fillRect(sx - 4, sy - 29, 9, 1);
    } else { // torch on a house front
      ctx.fillStyle = '#4a3220'; ctx.fillRect(sx, sy - 9, 2, 7);
      if (lit) {
        ctx.fillStyle = '#ff9d3c'; ctx.fillRect(sx - 2, sy - 14 - Math.round(flick), 5, 5);
        ctx.fillStyle = '#ffe9a8'; ctx.fillRect(sx, sy - 12 - Math.round(flick), 2, 3);
      } else {
        ctx.fillStyle = '#2b2b33'; ctx.fillRect(sx - 1, sy - 12, 3, 3);
      }
    }
  }

  _drawGuardian(g, camX, camY, time) {
    const opts = { flip: g.face < 0 };
    if (g.hurtT > 0.08) opts.flash = true; else if (g.hurtT > 0) opts.crimson = true;
    const hasArt = this.sprites.anims && this.sprites.anims[g.kind];
    let img;
    if (hasArt) {
      const state = g.atkT > 0 ? 'attack' : g.moving ? 'run' : 'idle';
      img = this.sprites.frameInfo(g.kind, state, time + g.seed * 3, opts).img;
    } else if (g.atkT > 0) {
      const prog = Math.min(1, Math.max(0, 1 - g.atkT / 0.22));
      img = this.sprites.get('hero_attack' + Math.min(3, Math.floor(prog * 4)), opts);
    } else {
      img = this.sprites.frameInfo('player', g.moving ? 'run' : 'idle', time + g.seed * 3, opts).img;
    }
    const sz = hasArt ? this.sprites.frameSize(g.kind) : this.sprites.frameSize('player');
    const dw = sz.w, dh = sz.h; // v2.14: guardians stand the same size as the hero
    const sx = Math.round(g.x - dw / 2 - camX), sy = Math.round(g.y + 8 - dh - camY);
    this._contactShadow(g.x, g.y + 8, 19, 6, camX, camY);
    this._castShadow(img, g.x, g.y + 8, camX, camY, dw, dh);
    this.ctx.drawImage(img, sx, sy, dw, dh);
    // gold nameplate: name + GUARDIAN
    const label = g.name.toUpperCase() + ' - GUARDIAN';
    drawPixelText(this.ctx, label, Math.round(g.x - camX), Math.round(g.y - dh - 13 - (g._lrow || 0) * 10 - camY), { scale: 1, color: '#ffd24d', align: 'center' });
    if (g.hp < g.maxHp) {
      const bx = Math.round(g.x - 16 - camX), by = Math.round(g.y - dh - 9 - camY);
      this.ctx.fillStyle = '#120f1f'; this.ctx.fillRect(bx - 1, by - 1, 34, 5);
      this.ctx.fillStyle = '#3fbf5a'; this.ctx.fillRect(bx, by, Math.round(32 * Math.max(0, g.hp / g.maxHp)), 3);
    }
  }

  _drawVillageWaystone(ws, camX, camY, time) {
    const fr = this.sprites.frameInfo('waystone', 'idle', time, {});
    const sz = this.sprites.frameSize('waystone');
    this._contactShadow(ws.x, ws.y + 2, 30, 6, camX, camY);
    this._castShadow(fr.img, ws.x, ws.y + 2, camX, camY, sz.w, sz.h);
    this.ctx.drawImage(fr.img, Math.round(ws.x - sz.w / 2 - camX), Math.round(ws.y + 2 - sz.h - camY));
    const bob = Math.sin(time * 2.2 + ws.x * 0.05) * 2;
    this.ctx.fillStyle = '#4ef2ff';
    this.ctx.fillRect(Math.round(ws.x - 1 - camX), Math.round(ws.y - sz.h - 6 + bob - camY), 2, 2);
  }

  _drawPlayer(S, camX, camY, time) {
    const { player, vfx } = S;
    let state = 'idle';
    if (player.atkT > 0.02) state = 'attack';
    else if (player.moving) state = 'run';
    const popts = { flip: player.faceLeft };
    if (player.hurtT > 0.13) popts.flash = true; else if (player.hurtT > 0) popts.crimson = true;
    const swing = state === 'attack' ? Math.min(1, Math.max(0, 1 - player.atkT / 0.18)) : 0;
    let img;
    if (state === 'attack') img = this.sprites.get('hero_attack' + Math.min(3, Math.floor(swing * 4)), popts);
    else img = this.sprites.frameInfo('player', state, time, popts).img;
    const sz = this.sprites.frameSize('player');
    const sx = Math.round(player.x - sz.w / 2 - camX);
    const sy = Math.round(player.y + 8 - sz.h - camY);
    this._contactShadow(player.x, player.y + 7, 18, 6, camX, camY);
    this._castShadow(img, player.x, player.y + 7, camX, camY, sz.w, sz.h);
    const bob = player.moving ? Math.round(Math.sin(time * 18) * 1) : Math.round(Math.sin(time * 2.4) * 0.35);
    const poseScale = player.dashT > 0 ? 1.08 : player.hurtT > 0 ? 0.96 : 1;
    if (player.dashT > 0) {
      this.ctx.save();
      this.ctx.globalCompositeOperation = 'lighter';
      this.ctx.globalAlpha = 0.22;
      this.ctx.strokeStyle = S.fx ? S.fx.c2 : '#9fd8ff';
      this.ctx.lineWidth = 2;
      for (let i = 1; i <= 3; i++) {
        const bx = player.x - camX - player.dashDirX * (i * 8), by = player.y - 5 - camY - player.dashDirY * (i * 5);
        this.ctx.beginPath(); this.ctx.moveTo(bx, by); this.ctx.lineTo(bx - player.dashDirX * 12, by - player.dashDirY * 8); this.ctx.stroke();
      }
      this.ctx.restore();
    }
    if (player.atkT > 0.02 && state === 'attack') {
      // sweeping smear trail (elemental weapons smear in their own colours)
      const dirx = player.aimX, diry = player.aimY;
      const ang = Math.atan2(diry, dirx);
      const ease = 1 - (1 - swing) * (1 - swing);
      const sweepEnd = ang - 1.05 + 2.1 * ease;
      this.ctx.globalCompositeOperation = 'lighter';
      const fx = S.fx;
      const arcs = fx
        ? [[25, 3, fx.c1], [21, 2, fx.c2], [17, 2, fx.c3]]
        : [[25, 3, 'rgba(255,255,255,0.8)'], [21, 2, 'rgba(255,224,125,0.75)'], [17, 2, 'rgba(255,140,66,0.65)']];
      for (const [r, wdt, col] of arcs) {
        this.ctx.strokeStyle = col; this.ctx.lineWidth = wdt;
        this.ctx.beginPath();
        this.ctx.arc(player.x - camX, player.y - 6 - camY, r, sweepEnd - 1.15, sweepEnd);
        this.ctx.stroke();
      }
      this.ctx.globalCompositeOperation = 'source-over';
    }
    this.ctx.save();
    this.ctx.translate(Math.round(player.x - camX), Math.round(player.y + 8 - camY + bob));
    this.ctx.scale(poseScale, poseScale);
    this.ctx.drawImage(img, -sz.w / 2, -sz.h);
    this.ctx.restore();
    // the equipped blade swings through the arc, hilt in the hero's hand
    if (state === 'attack' && S.weaponIcon) {
      const wimg = this.sprites.get(S.weaponIcon);
      if (wimg) {
        const c = this.ctx;
        const base = Math.atan2(player.aimY, player.aimX);
        const a = base - 1.05 + 2.1 * (1 - (1 - swing) * (1 - swing));
        const hx = Math.round(player.x - camX + Math.cos(a) * 5), hy = Math.round(player.y - 5 - camY + Math.sin(a) * 5);
        c.save(); c.translate(hx, hy); c.rotate(a + Math.PI / 4); c.imageSmoothingEnabled = false;
        c.drawImage(wimg, -6, -26);
        c.restore();
      }
    }
    // elemental weapon aura (v1.2): rising wisps around the hero
    if (S.fx && Math.random() < 0.35) {
      const wx = player.x + (Math.random() - 0.5) * 16, wy = player.y + 2 + Math.random() * 4;
      vfx.sparkle(wx, wy, Math.random() < 0.5 ? S.fx.c2 : S.fx.c3);
    }
  }

  /** v1.6: ambient fantasy motes drifting over every biome — fireflies
   *  and petals in the meadow, embers in the badlands, spores in the
   *  mire, star-sparks in the void, ice dust in the tundra. */
  _drawMotes(S, camX, camY) {
    const t = S.time;
    const conf = {
      meadow: S.isNight ? ['#b8ff9d', '#ffe07d'] : ['#fff3a1', '#ffc4d6'],
      badlands: ['#ff9d5c', '#ffc94d'],
      tundra: ['#dff4ff', '#bfe3ff'],
      mire: ['#9dffb0', '#57ffa4'],
      void: ['#e07bff', '#8a7bff'],
    }[S.biomeId] || ['#ffffff'];
    const ctx = this.ctx;
    for (let i = 0; i < 22; i++) {
      const seed = i * 137.31;
      const mx = ((seed * 7.13 + t * (6 + (i % 5) * 2.2)) % (this.viewW + 40)) - 20;
      const my = ((seed * 3.71 + Math.sin(t * 0.7 + seed) * 14 + t * 3) % (this.viewH + 30)) - 15;
      const tw = 0.35 + 0.65 * Math.abs(Math.sin(t * (1.1 + (i % 4) * 0.37) + seed));
      ctx.globalAlpha = 0.5 * tw;
      ctx.fillStyle = conf[i % conf.length];
      const s = i % 5 === 0 ? 2 : 1;
      ctx.fillRect(Math.round(mx), Math.round(my), s, s);
    }
    ctx.globalAlpha = 1;
  }

  _drawWeather(S, camX, camY) {
    const w = S.weather;
    if (!w || w === 'clear') return;
    const { ctx } = this;
    const t = S.time;
    ctx.lineWidth = 1;
    const dtW = Math.min(0.05, t - (this._lastWeatherT ?? t)); this._lastWeatherT = t;
    const M = 70; // recycle margin around the viewport, in world px
    for (const p of this.weatherP) {
      if (!p.seeded) { p.wx = camX + Math.random() * this.viewW; p.wy = camY + Math.random() * this.viewH; p.seeded = true; }
      // integrate in world space: falls (or rises) through the world
      if (w === 'rain') { p.wy += 300 * p.s * dtW; p.wx -= 34 * p.s * dtW; }
      else if (w === 'blizzard') { p.wy += 90 * p.s * dtW; p.wx -= 130 * p.s * dtW; }
      else if (w === 'snow') { p.wy += 30 * p.s * dtW; p.wx += Math.sin(t + p.ph) * 7 * dtW; }
      else if (w === 'embers' || w === 'voidstorm') { p.wy -= 34 * p.s * dtW; p.wx += Math.sin(t * 2 + p.ph) * 10 * dtW; }
      else if (w === 'fireflies') { p.wx += Math.sin(t * 0.6 + p.ph) * 6 * dtW; p.wy += Math.cos(t * 0.8 + p.ph) * 5 * dtW; }
      // recycle to the opposite side of the camera view
      if (p.wx < camX - M) p.wx += this.viewW + M * 2; if (p.wx > camX + this.viewW + M) p.wx -= this.viewW + M * 2;
      if (p.wy < camY - M) p.wy += this.viewH + M * 2; if (p.wy > camY + this.viewH + M) p.wy -= this.viewH + M * 2;
      const px = p.wx - camX, py = p.wy - camY;
      if (w === 'rain' || w === 'blizzard') {
        ctx.strokeStyle = w === 'rain' ? 'rgba(140,190,255,0.55)' : 'rgba(255,255,255,0.8)';
        ctx.beginPath(); ctx.moveTo(px, py); ctx.lineTo(px - (w === 'rain' ? 2 : 4), py + (w === 'rain' ? 7 : 3)); ctx.stroke();
      } else if (w === 'snow') {
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.fillRect(Math.round(px), Math.round(py), 2, 2);
      } else if (w === 'embers' || w === 'voidstorm') {
        ctx.fillStyle = w === 'embers' ? 'rgba(255,157,92,0.8)' : 'rgba(199,146,255,0.8)';
        ctx.fillRect(Math.round(px), Math.round(py), 2, 2);
      } else if (w === 'fireflies') {
        if (!S.isNight && S.dayFrac < 0.72) continue;
        const a = 0.35 + 0.6 * Math.abs(Math.sin(t * 1.4 + p.ph));
        ctx.globalAlpha = a; ctx.fillStyle = '#b6ff9d';
        ctx.fillRect(Math.round(px), Math.round(py), 2, 2);
        ctx.globalAlpha = 1;
      }
    }
  }

  /** v1.4: painterly vignette — deepens the frame edges so the world
   *  reads like an illustration. Cached per viewport size. */
  _drawVignette() {
    const { ctx, viewW, viewH } = this;
    if (!this._vig || this._vigW !== viewW || this._vigH !== viewH) {
      const c = document.createElement('canvas'); c.width = viewW; c.height = viewH;
      const g = c.getContext('2d');
      const grad = g.createRadialGradient(viewW / 2, viewH / 2, Math.min(viewW, viewH) * 0.42, viewW / 2, viewH / 2, Math.max(viewW, viewH) * 0.78);
      grad.addColorStop(0, 'rgba(6,3,14,0)');
      grad.addColorStop(0.72, 'rgba(6,3,14,0.10)');
      grad.addColorStop(1, 'rgba(6,3,14,0.36)');
      g.fillStyle = grad; g.fillRect(0, 0, viewW, viewH);
      this._vig = c; this._vigW = viewW; this._vigH = viewH;
    }
    ctx.drawImage(this._vig, 0, 0);
  }

  _drawLighting(S, camX, camY) {
    const { ctx } = this;
    const frac = S.dayFrac;
    // ---- Pass 1: ambient grade + horizon glow (v2.11 light model) ----
    if (!S.inCave) {
      const [ar, ag, ab, aa] = ambientAt(frac);
      if (aa > 0.003) { ctx.fillStyle = `rgba(${ar},${ag},${ab},${aa.toFixed(3)})`; ctx.fillRect(0, 0, this.viewW, this.viewH); }
      const sun = this._sun;
      if (sun && sun.glow > 0.01) {
        // the light body hugs its side of the sky: warm at the sun's
        // horizon, cool silver where the moon rides. v2.15: the glow is
        // graded in 4px pixel steps (quantized per pixel, not per tile)
        // — the old 16px tile quantization drew a visible BOX of seams
        // across the sky; pixel grain keeps the pixel look seamless.
        const gx = this.viewW / 2 - sun.dirX * this.viewW * 0.52;
        const gy = this.viewH * (sun.isDay ? 0.30 : 0.20);
        const rad = Math.max(this.viewW, this.viewH) * 0.55;
        const col = sun.isDay ? '255,166,88' : '148,178,255';
        const CELL = 4;
        for (let y = 0; y < this.viewH; y += CELL) for (let x = 0; x < this.viewW; x += CELL) {
          const dx = x + CELL / 2 - gx, dy = y + CELL / 2 - gy;
          const d = Math.sqrt(dx * dx + dy * dy) / rad;
          if (d >= 1) continue;
          const a = sun.glow * (1 - d) * (1 - d);
          if (a < 0.004) continue;
          ctx.fillStyle = `rgba(${col},${a.toFixed(3)})`;
          ctx.fillRect(x, y, CELL, CELL);
        }
      }
    }
    const dark = S.darkness;
    if (dark <= 0.02) return;
    // Keep a readable blue-violet moon wash across the map; local lights still provide focus.
    ctx.fillStyle = `rgba(47,44,92,${dark * 0.10})`; ctx.fillRect(0, 0, this.viewW, this.viewH);
    // aurora ribbons over the tundra night sky
    if (S.biomeId === 'tundra') {
      ctx.globalCompositeOperation = 'lighter';
      for (let band = 0; band < 2; band++) {
        ctx.fillStyle = band ? 'rgba(120,120,255,0.05)' : 'rgba(80,255,190,0.055)';
        for (let x = 0; x < this.viewW; x += 4) {
          const y = 14 + band * 16 + Math.sin(x * 0.03 + S.time * 0.7 + band * 2) * 6;
          ctx.fillRect(x, Math.round(y), 4, 5 + band * 3);
        }
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    // ---- Pass 2: quantized stepped pixel light pools (Bible 5.3.2) ----
    const lctx = this.lightCanvas.getContext('2d');
    lctx.clearRect(0, 0, this.viewW, this.viewH);
    lctx.globalCompositeOperation = 'source-over';
    lctx.fillStyle = `rgba(7,9,30,${dark * 0.58})`;
    lctx.fillRect(0, 0, this.viewW, this.viewH);
    const lights = [{ x: S.player.x, y: S.player.y - 6, r: S.inCave ? 95 : 64 }, ...S.buildings.lights()];
    for (const chunk of S.chunks.chunks.values()) for (const node of chunk.nodes.values()) {
      if (node.type === 'crystal' || node.type === 'cryo' || node.type === 'shard' || node.type === 'mushroom' || node.type === 'glowcap' || node.type === 'embercrystal' || node.type === 'waystone' || node.type === 'shrine' || node.type === 'altar' || node.type === 'starflower' || node.type === 'moonlotus') {
        if (node.x - camX < -60 || node.y - camY < -60 || node.x - camX > this.viewW + 60 || node.y - camY > this.viewH + 60) continue;
        lights.push({ x: node.x, y: node.y - 6, r: 34 });
      }
    }
    if (S.combat.boss) lights.push({ x: S.combat.boss.x, y: S.combat.boss.y - 10, r: 56, color: 'rgba(180,80,255,' });
    if (!S.inCave) for (const chunk of S.chunks.chunks.values()) for (const L of villageLights(chunk.cx, chunk.cy)) {
      if (L.x - camX < -90 || L.y - camY < -90 || L.x - camX > this.viewW + 90 || L.y - camY > this.viewH + 90) continue;
      lights.push({ x: L.x, y: L.y - (L.kind === 'lamp' ? 24 : 8), r: L.r });
    }
    lctx.globalCompositeOperation = 'destination-out';
    for (const L of lights) {
      const sx = Math.round(L.x - camX), sy = Math.round(L.y - camY);
      if (sx < -L.r || sy < -L.r || sx > this.viewW + L.r || sy > this.viewH + L.r) continue;
      // five feathered tiers snap to a 2px grid: a pixel light pool
      // whose edge melts into the dark instead of ending on a hard rim
      const tiers = [[1, 0.20], [0.82, 0.32], [0.64, 0.48], [0.48, 0.68], [0.32, 0.95]];
      for (const [rf, a] of tiers) {
        lctx.fillStyle = `rgba(0,0,0,${a})`;
        lctx.beginPath(); lctx.arc(sx - sx % 2, sy - sy % 2, Math.round(L.r * rf / 2) * 2, 0, 6.29); lctx.fill();
      }
    }
    ctx.drawImage(this.lightCanvas, 0, 0);
    // ---- Pass 3: additive emissive glow cores (Bible 5.3.3), flat tiers ----
    ctx.globalCompositeOperation = 'lighter';
    for (const L of lights) {
      const sx = Math.round(L.x - camX), sy = Math.round(L.y - camY);
      if (sx < -40 || sy < -40 || sx > this.viewW + 40 || sy > this.viewH + 40) continue;
      const base = L.color || 'rgba(255,180,67,';
      ctx.fillStyle = base + '0.07)';
      ctx.beginPath(); ctx.arc(sx, sy, L.r * 0.5, 0, 6.29); ctx.fill();
      ctx.fillStyle = base + '0.10)';
      ctx.beginPath(); ctx.arc(sx, sy, L.r * 0.24, 0, 6.29); ctx.fill();
    }
    ctx.globalCompositeOperation = 'source-over';
  }
}
