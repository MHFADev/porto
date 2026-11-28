/**
 * Combat: pooled enemies, projectiles and loot orbs, a spatial hash
 * grid for O(1)-ish neighbour queries, biome enemy AI, night ambushes
 * and the multi-phase Void Golem world boss.
 */
import { biomeAt } from '../world/generator.js';

// Skill patterns are data-only so callers/tests can inspect and counter them.
export const BIOME_SKILLS = Object.freeze({
  meadow: { kind: 'slime', element: 'nature', attack: 'splash', range: 34, telegraph: 0.72, cooldown: 2.8, counter: 'evade', color: '#8be66b' },
  badlands: { kind: 'scorpion', element: 'earth', attack: 'sting', range: 46, telegraph: 0.78, cooldown: 3.1, counter: 'evade', color: '#ffc94d' },
  tundra: { kind: 'wolf', element: 'ice', attack: 'pounce', range: 48, telegraph: 0.82, cooldown: 3.2, counter: 'flame', color: '#9fd8ff' },
  mire: { kind: 'witch', element: 'nature', attack: 'hex', range: 58, telegraph: 0.9, cooldown: 3.4, counter: 'flame', color: '#4ef2ff' },
  void: { kind: 'anomaly', element: 'void', attack: 'rift', range: 64, telegraph: 0.95, cooldown: 3.6, counter: 'arcane', color: '#c792ff' },
});
export const SPAWN_LIMITS = Object.freeze({ maxCommon: 42, maxPerChunk: 8, safeRadius: 150, playerCooldown: 3.5 });
export function biomeSkillFor(biome, boss = false) {
  const id = typeof biome === 'string' ? biome : biome?.id;
  const base = BIOME_SKILLS[id] || BIOME_SKILLS.meadow;
  return boss ? { ...base, telegraph: base.telegraph + 0.25, cooldown: base.cooldown + 0.4, range: base.range + 12 } : base;
}

export const ENEMY_DEFS = {
  slime:    { name: 'Pixel Slime', hp: 26, dmg: 6, speed: 26, radius: 8, xp: 14, gold: [2, 6], drops: { slime_gel: 0.55, berry: 0.18 }, ranged: 0 },
  scorpion: { name: 'Amber Scorpion', hp: 44, dmg: 10, speed: 34, radius: 9, xp: 24, gold: [4, 10], drops: { scorpion_shell: 0.4, gold_ore: 0.15 }, ranged: 0 },
  wolf:     { name: 'Frost Wolf', hp: 58, dmg: 13, speed: 52, radius: 9, xp: 34, gold: [5, 12], drops: { wolf_pelt: 0.42, crystal: 0.1 }, ranged: 0 },
  witch:    { name: 'Bog Witch', hp: 52, dmg: 11, speed: 30, radius: 9, xp: 40, gold: [8, 16], drops: { witch_hat: 0.3, herb: 0.6, mushroom: 0.3 }, ranged: 150, nightLean: true },
  anomaly:  { name: 'Void Anomaly', hp: 84, dmg: 17, speed: 38, radius: 9, xp: 58, gold: [12, 24], drops: { astral_shard: 0.35, crystal: 0.3 }, ranged: 170, nightLean: true },
  bee:      { name: 'Meadow Bee', hp: 14, dmg: 5, speed: 56, radius: 7, xp: 10, gold: [1, 3], drops: { honey: 0.3 }, ranged: 0 },
  sprout:   { name: 'Spit Sprout', hp: 20, dmg: 6, speed: 30, radius: 7, xp: 12, gold: [2, 5], drops: { herb: 0.5, berry: 0.15 }, ranged: 120 },
  shade:    { name: 'Night Shade', hp: 46, dmg: 13, speed: 46, radius: 9, xp: 38, gold: [7, 14], drops: { astral_shard: 0.18, mushroom: 0.3 }, ranged: 0, nightOnly: true },
  wisp:     { name: 'Gloom Wisp', hp: 34, dmg: 12, speed: 40, radius: 8, xp: 44, gold: [9, 18], drops: { astral_shard: 0.28, crystal: 0.18 }, ranged: 150, nightOnly: true },
  hornet:   { name: 'Thorn Hornet', hp: 48, dmg: 11, speed: 66, radius: 9, xp: 30, gold: [4, 9], drops: { honey: 0.5, thorn_stinger: 0.35 }, ranged: 0 },
  boss:     { name: 'VOID GOLEM', hp: 1450, dmg: 26, speed: 24, radius: 20, xp: 600, gold: [220, 380], drops: { astral_shard: 1.0, crystal: 1.0 }, ranged: 190, boss: true, minion: 'anomaly' },
  kingslime:{ name: 'KING SLIME', hp: 880, dmg: 20, speed: 30, radius: 16, xp: 430, gold: [140, 250], drops: { slime_gel: 1.0, star_petal: 0.55 }, ranged: 0, boss: true, minion: 'slime' },
  matriarch:{ name: 'SCORPION MATRIARCH', hp: 1080, dmg: 24, speed: 36, radius: 17, xp: 510, gold: [170, 300], drops: { scorpion_shell: 1.0, ember_shard: 0.6 }, ranged: 130, boss: true, minion: 'scorpion' },
  frostalpha:{ name: 'FROST ALPHA', hp: 1240, dmg: 27, speed: 54, radius: 17, xp: 570, gold: [190, 330], drops: { wolf_pelt: 1.0, ice_rose: 0.55 }, ranged: 0, boss: true, minion: 'wolf' },
  witchqueen:{ name: 'BOG WITCH QUEEN', hp: 1360, dmg: 25, speed: 30, radius: 16, xp: 640, gold: [210, 370], drops: { witch_hat: 1.0, moon_petal: 0.6 }, ranged: 180, boss: true, minion: 'witch' },
};

export class SpatialHash {
  constructor(cell = 64) { this.cell = cell; this.map = new Map(); }
  clear() { this.map.clear(); }
  insert(e) {
    const k = Math.floor(e.x / this.cell) + ',' + Math.floor(e.y / this.cell);
    if (!this.map.has(k)) this.map.set(k, []);
    this.map.get(k).push(e);
  }
  query(x, y, r, out) {
    const c = this.cell;
    const x0 = Math.floor((x - r) / c), x1 = Math.floor((x + r) / c);
    const y0 = Math.floor((y - r) / c), y1 = Math.floor((y + r) / c);
    for (let cy = y0; cy <= y1; cy++) for (let cx = x0; cx <= x1; cx++) {
      const arr = this.map.get(cx + ',' + cy);
      if (arr) for (const e of arr) out.push(e);
    }
    return out;
  }
}

function makePool(size, factory) {
  const pool = [];
  for (let i = 0; i < size; i++) { const o = factory(); o.active = false; pool.push(o); }
  return pool;
}
function poolGet(pool) { for (const o of pool) if (!o.active) { o.active = true; return o; } return null; }

export class Combat {
  constructor(hooks) {
    this.hooks = hooks; // {onKill, onPlayerDamaged, onOrbPickup, onPlayerHitEnemy, vfx, audio, npcTargets, isNight, onNpcDamaged}
    this.enemies = [];
    this.hash = new SpatialHash(64);
    this.projectiles = makePool(300, () => ({ x: 0, y: 0, vx: 0, vy: 0, dmg: 0, life: 0, from: 'turret', element: 'arcane', r: 3, sprite: null }));
    this.orbs = makePool(220, () => ({ x: 0, y: 0, vx: 0, vy: 0, kind: 'gold', id: null, amount: 1, t: 0 }));
    this.boss = null;
    this.kingCd = 0; // King Slime respawn cooldown (s) — he is a rare singleton
    this.aggroCount = 0;
    this.telegraph = null; // active boss telegraph {x,y,r,t,dur} for the renderer
    this.loadedChunks = new Set();
    this.spawnCooldown = 0;
    this.lastPlayerPos = null;
    this.rng = typeof hooks.rng === 'function' ? hooks.rng : Math.random;
  }

  scaleFor(x, y, worldTier) {
    const distTiles = Math.hypot(x, y) / 16;
    return (1 + distTiles / 260) * (1 + (worldTier - 1) * 0.55);
  }

  spawnEnemy(kind, x, y, opts = {}) {
    const def = ENEMY_DEFS[kind]; if (!def) return null;
    const scale = this.scaleFor(x, y, opts.worldTier || 1) * (opts.hpMult || 1);
    const e = {
      kind, name: def.name, x, y, hp: Math.round(def.hp * scale), maxHp: Math.round(def.hp * scale),
      dmg: Math.round(def.dmg * (1 + (scale - 1) * 0.7)), speed: def.speed * (0.9 + Math.random() * 0.25),
      radius: def.radius, xp: Math.round(def.xp * (1 + (scale - 1) * 0.5)), gold: def.gold, drops: def.drops,
      ranged: def.ranged, boss: Boolean(def.boss || opts.boss), chunkKey: opts.chunkKey || null,
      biome: opts.biome || biomeAt(Math.floor(x / 16), Math.floor(y / 16)).id,
      skill: biomeSkillFor(opts.biome || biomeAt(Math.floor(x / 16), Math.floor(y / 16)), Boolean(def.boss || opts.boss)),
      skillCd: 1.2 + this.rng() * 1.5, skillState: 'ready', telegraphT: 0, attackT: 0, recoveryT: 0,
      telegraphX: x, telegraphY: y, telegraphR: 0, status: null,
      hitT: 0, flashT: 0, attackCd: 0, shootCd: 1 + Math.random() * 2, wanderT: Math.random() * 3,
      slowT: 0, slowF: 1, burnT: 0, burnDps: 0, burnTick: 0, burnColor: '#ff9d5c',
      wx: x, wy: y, phase: 1, phaseT: 0, elite: Boolean(opts.elite),
      guardian: Boolean(opts.guardian), hiveId: opts.hiveId || null,
      homeX: opts.homeX ?? x, homeY: opts.homeY ?? y,
      aggroT: 0, orbitPhase: this.rng() * Math.PI * 2, comboLeft: 0,
    };
    if (kind === 'sprout') {
      // Spit Sprout: keeps its distance; its bud glows (telegraph), then it
      // opens its mouth and spits a spiky seed pod at the player.
      e.skill = { kind, element: 'nature', attack: 'spit', range: 120, telegraph: 0.65, cooldown: 2.4, counter: 'flame', color: '#a4e34a', spit: true };
    }
    if (kind === 'bee' || kind === 'hornet') {
      // Sting dash: telegraph (spark) -> lunge -> dizzy recovery. The hornet
      // chains a second dash. Both fly, ignoring ground obstacles and water.
      e.flying = true;
      e.skill = { kind, element: 'nature', attack: 'sting', range: 30, telegraph: kind === 'hornet' ? 0.38 : 0.5, cooldown: 2.4, counter: 'evade', color: '#ffd94d', dash: true };
    }
    if (e.elite) { e.hp = Math.round(e.hp * 1.8); e.maxHp = e.hp; e.dmg = Math.round(e.dmg * 1.3); e.name = 'Elite ' + e.name; }
    this.enemies.push(e);
    if (e.boss) { this.boss = e; if (this.hooks.audio) this.hooks.audio.playSFX('boss', 0); }
    return e;
  }

  /** King Slime (v2.6): a rare roaming world boss. Only one may live at a
   * time, never while another boss is active, and after a kill he stays
   * gone for 4 minutes. Roll: 6% of meadow slime spawns. */
  kingRollOk() {
    if (this.kingCd > 0 || this.boss) return false;
    if (this.enemies.some(e => e.kind === 'kingslime' && e.hp > 0)) return false;
    return this.rng() < 0.06;
  }

  spawnFromChunk(chunk) {
    if (!chunk || !Array.isArray(chunk.spawns) || this.loadedChunks.has(chunk.key)) return;
    this.loadedChunks.add(chunk.key);
    const tier = this.hooks.worldTier ? this.hooks.worldTier() : 1;
    let added = 0;
    for (const s of chunk.spawns) {
      if (added >= SPAWN_LIMITS.maxPerChunk || this.enemies.filter(e => !e.boss && e.hp > 0).length >= SPAWN_LIMITS.maxCommon) break;
      const x = s.tx * 16 + 8, y = s.ty * 16 + 8;
      const biome = biomeAt(s.tx, s.ty);
      let kind = s.kind && ENEMY_DEFS[s.kind] ? s.kind : biome.enemy;
      if (kind === 'slime' && biome.id === 'meadow' && this.kingRollOk()) kind = 'kingslime';
      if (this.spawnEnemy(kind, x, y, { chunkKey: chunk.key, worldTier: tier, biome })) added++;
    }
  }
  releaseChunk(chunkKey) {
    this.enemies = this.enemies.filter((e) => e.chunkKey !== chunkKey || e.boss);
  }
  spawnAmbush(px, py, count, worldTier) {
    const kinds = ['slime', 'scorpion', 'wolf', 'witch', 'anomaly'];
    for (let i = 0; i < count; i++) {
      if (this.enemies.filter(e => !e.boss && e.hp > 0).length >= SPAWN_LIMITS.maxCommon) break;
      const a = (i / count) * Math.PI * 2 + this.rng() * 0.5;
      const kind = kinds[Math.floor(this.rng() * Math.min(kinds.length, 2 + worldTier))];
      this.spawnEnemy(kind, px + Math.cos(a) * 190, py + Math.sin(a) * 190, { worldTier, elite: this.rng() < 0.12 });
    }
  }
  spawnDirector(px, py, worldTier = 1, dt = 0, timeOfDay = 0) {
    this.spawnCooldown = Math.max(0, this.spawnCooldown - dt);
    if (this.spawnCooldown > 0 || this.enemies.filter(e => !e.boss && e.hp > 0).length >= SPAWN_LIMITS.maxCommon) return null;
    if (this.lastDirectorPos && Math.hypot(px - this.lastDirectorPos.x, py - this.lastDirectorPos.y) < 96) return null;
    const spots = [];
    for (let i = 0; i < 8; i++) {
      const a = this.rng() * Math.PI * 2, d = SPAWN_LIMITS.safeRadius + this.rng() * 110;
      const x = px + Math.cos(a) * d, y = py + Math.sin(a) * d;
      const biome = biomeAt(Math.floor(x / 16), Math.floor(y / 16));
      if (!this.hooks.isBlocked || !this.hooks.isBlocked(x, y)) spots.push({ x, y, biome });
    }
    if (!spots.length) { this.spawnCooldown = 1; return null; }
    const spot = spots[Math.floor(this.rng() * spots.length)];
    const roster = [spot.biome.enemy, spot.biome.enemy, spot.biome.enemy];
    if (spot.biome.id === 'meadow') roster.push('sprout');
    if (Number(timeOfDay) >= 0.56 || Number(timeOfDay) < 0.06) roster.push('shade', 'wisp'); // night-only kinds join after dark
    const rare = { meadow: 'witch', badlands: 'anomaly', tundra: 'scorpion', mire: 'wolf', void: 'witch' };
    if (worldTier >= 2) roster.push(rare[spot.biome.id]);
    let kind = roster[Math.floor(this.rng() * roster.length)];
    // after dark, thin out the biome common so the night folk actually
    // show up: if commons already crowd the night, reroll into the dark
    const isNightNow = Number(timeOfDay) >= 0.56 || Number(timeOfDay) < 0.06;
    if (isNightNow && kind === spot.biome.enemy) {
      const commons = this.enemies.filter(e => e.kind === kind && e.hp > 0).length;
      if (commons >= 7) kind = this.rng() < 0.5 ? 'shade' : 'wisp';
    }
    if (kind === 'slime' && spot.biome.id === 'meadow' && this.kingRollOk()) kind = 'kingslime';
    const night = Number(timeOfDay) >= 0.65 || Number(timeOfDay) < 0.2;
    const eliteChance = Math.min(0.28, 0.06 + Math.max(0, worldTier - 1) * 0.035 + (night ? 0.06 : 0));
    const enemy = this.spawnEnemy(kind, spot.x, spot.y, { worldTier, biome: spot.biome, elite: kind === 'kingslime' ? false : this.rng() < eliteChance });
    this.spawnCooldown = SPAWN_LIMITS.playerCooldown * 1.176 * (0.8 + this.rng() * 0.5); // v2.12: 15% fewer spawns
    this.lastDirectorPos = { x: px, y: py };
    return enemy;
  }
  spawnBoss(px, py, worldTier, kind = 'boss') {
    if (this.boss) return this.boss;
    if (kind === 'kingslime') { const alive = this.enemies.find(e => e.kind === 'kingslime' && e.hp > 0); if (alive) return alive; }
    return this.spawnEnemy(kind, px + 150, py - 60, { worldTier, boss: true });
  }

  _hitTarget(e, tgt, dmg, fromX, meta) {
    if (tgt === this._lastPlayer) this.hooks.onPlayerDamaged(dmg, fromX, meta);
    else if (this.hooks.onNpcDamaged) this.hooks.onNpcDamaged(tgt, dmg, e);
  }

  fireProjectile(x, y, tx, ty, dmg, from, element = 'arcane', speed = 230, sprite = null) {
    const p = poolGet(this.projectiles); if (!p) return;
    const d = Math.hypot(tx - x, ty - y) || 1;
    p.x = x; p.y = y; p.vx = (tx - x) / d * speed; p.vy = (ty - y) / d * speed;
    p.dmg = dmg; p.from = from; p.element = element; p.life = 1.4; p.r = element === 'flame' ? 4 : 3; p.sprite = sprite;
  }

  spawnOrb(x, y, kind, id, amount) {
    const o = poolGet(this.orbs); if (!o) return;
    const a = Math.random() * Math.PI * 2, sp = 26 + Math.random() * 42;
    o.x = x; o.y = y; o.vx = Math.cos(a) * sp; o.vy = Math.sin(a) * sp - 24;
    o.kind = kind; o.id = id; o.amount = amount; o.gear = kind === 'gear' ? id : null; o.t = 0;
  }
  dropLoot(e, luckMult = 1) {
    const goldAmt = Math.round((e.gold[0] + Math.random() * (e.gold[1] - e.gold[0])));
    this.spawnOrb(e.x, e.y, 'gold', null, goldAmt);
    if (Math.random() < 0.16 * luckMult) this.spawnOrb(e.x, e.y, 'gem', null, 1);
    for (const [item, chance] of Object.entries(e.drops)) {
      if (Math.random() < chance * luckMult) this.spawnOrb(e.x, e.y, 'item', item, 1);
      if (e.boss && item) this.spawnOrb(e.x, e.y, 'item', item, 2);
    }
  }

  damageEnemy(e, dmg, opts = {}) {
    if (e.hp <= 0) return false;
    // A bee/hornet caught in its dizzy recovery window takes +50% damage.
    if ((e.kind === 'bee' || e.kind === 'hornet') && e.skillState === 'recovery') dmg = Math.round(dmg * 1.5);
    // Hurting one hive guardian angers the whole swarm.
    if (e.guardian && e.hiveId) {
      e.aggroT = 8;
      for (const o of this.enemies) if (o !== e && o.hiveId === e.hiveId && o.hp > 0) o.aggroT = Math.max(o.aggroT, 8);
    }
    const skillCounter = e.skill?.counter;
    const counterElement = ['lava', 'ember'].includes(opts.element) ? 'flame' : ['void', 'cosmic', 'shadow', 'ghost', 'banished', 'summoned'].includes(opts.element) ? 'arcane' : opts.element;
    if (e.skillState === 'telegraph' && ['flame', 'arcane'].includes(skillCounter) && opts.source === 'player' && counterElement === skillCounter) {
      e.skillState = 'recovery'; e.telegraphT = 0; e.recoveryT = Math.max(e.recoveryT, 0.9); e.skillCd = e.skill.cooldown;
      if (this.hooks.vfx) this.hooks.vfx.text(e.x, e.y - e.radius - 14, 'COUNTER!', skillCounter === 'flame' ? '#ff9d5c' : '#c792ff');
      if (this.hooks.vfx) this.hooks.vfx.shockwave(e.x, e.y, skillCounter === 'flame' ? '#ff9d5c' : '#c792ff');
    }
    e.hp -= dmg;
    e.flashT = 0.13; e.hitT = 0.12; // 2-stage flash: white 65ms -> crimson 65ms
    if (opts.dirX || opts.dirY) { e.x += (opts.dirX || 0) * 5; e.y += (opts.dirY || 0) * 5; }
    if (this.hooks.vfx) this.hooks.vfx.damageNumber(e.x, e.y - 14, Math.round(dmg), opts.crit ? 'crit' : 'hit');
    if (opts.source === 'player' && this.hooks.onPlayerHitEnemy) this.hooks.onPlayerHitEnemy(e, dmg, opts.crit);
    if (e.hp <= 0) {
      this.killEnemy(e, opts);
      return true;
    }
    return false;
  }

  killEnemy(e, opts = {}) {
    e.hp = 0;
    if (this.hooks.vfx) this.hooks.vfx.burst(e.x, e.y, e.boss ? '#c792ff' : '#ffffff', e.boss ? 46 : 14, e.boss ? 3 : 2);
    this.dropLoot(e, opts.luckMult || 1);
    if (e.kind === 'kingslime') { this.kingCd = 240; // the King splits into a royal court
      for (let i = 0; i < 3; i++) this.spawnEnemy('slime', e.x + (Math.random() - 0.5) * 36, e.y + (Math.random() - 0.5) * 36, { worldTier: 1, elite: i === 0 });
    }
    if (e.boss) { this.boss = null; }
    this.hooks.onKill(e);
  }

  meleeSweep(px, py, dirX, dirY, range, arcDot, dmgFn, luckMult, element = null) {
    const hits = [];
    const near = this.hash.query(px, py, range + 24, []);
    for (const e of near) {
      if (e.hp <= 0) continue;
      const dx = e.x - px, dy = e.y - py;
      const d = Math.hypot(dx, dy);
      if (d > range + e.radius) continue;
      if (d > 12 && (dx / (d || 1)) * dirX + (dy / (d || 1)) * dirY < arcDot) continue;
      const { dmg, crit } = dmgFn(e);
      const killed = this.damageEnemy(e, dmg, { crit, dirX: dx / (d || 1), dirY: dy / (d || 1), source: 'player', luckMult, element });
      hits.push({ e, dmg, crit, killed });
    }
    return hits;
  }

  update(dt, ctx) {
    const { player, vfx, audio, isBlocked } = ctx;
    this._lastPlayer = player;
    // night-only kinds dissolve at dawn (they belong to the dark)
    if (this.hooks.isNight && !this.hooks.isNight()) {
      let faded = false;
      for (const e of this.enemies) if (e.hp > 0 && ENEMY_DEFS[e.kind] && ENEMY_DEFS[e.kind].nightOnly) {
        e.hp = 0; e.nightFade = true; faded = true;
        if (vfx) vfx.burst(e.x, e.y, '#8a7ae0', 10, 2);
      }
      if (faded) this.enemies = this.enemies.filter(e => !e.nightFade);
    }
    this.spawnCooldown = Math.max(0, this.spawnCooldown - dt);
    this.kingCd = Math.max(0, this.kingCd - dt);
    this.lastPlayerPos = { x: player.x, y: player.y };
    this.hash.clear();
    for (const e of this.enemies) if (e.hp > 0) this.hash.insert(e);
    let aggro = 0;

    for (const e of this.enemies) {
      if (e.hp <= 0) continue;
      e.flashT = Math.max(0, e.flashT - dt); e.hitT = Math.max(0, e.hitT - dt);
      e.attackCd -= dt; e.shootCd -= dt;
      e.skillCd = Math.max(0, e.skillCd - dt);
      if (e.recoveryT > 0) { e.recoveryT = Math.max(0, e.recoveryT - dt); if (!e.recoveryT) e.skillState = 'ready'; }
      // elemental status (v1.2): slows/stuns + damage-over-time
      if (e.slowT > 0) { e.slowT -= dt; if (e.slowF === 0) { e.attackCd = Math.max(e.attackCd, 0.2); e.shootCd = Math.max(e.shootCd, 0.2); } }
      if (e.burnT > 0) {
        e.burnT -= dt; e.burnTick += dt;
        if (Math.random() < 0.3 && vfx) vfx.sparkle(e.x, e.y - 6, e.burnColor);
        if (e.burnTick >= 0.5) {
          e.burnTick = 0;
          this.damageEnemy(e, Math.max(1, e.burnDps * 0.5), { source: 'proc' });
          if (e.hp <= 0) continue;
        }
      }
      // monsters menace villagers too: the nearest villager inside
      // aggro range becomes the target when she is closer than the
      // player (or nearly as close) — guardians exist to stop this
      let tgt = player, tv = null;
      if (this.hooks.npcTargets && !e.boss && !e.guardian) {
        const npcs = this.hooks.npcTargets();
        let bd = 1e9;
        for (const v of npcs) {
          if (v.hp === undefined || v.hp <= 0 || v.indoors) continue;
          const dd = Math.hypot(v.x - e.x, v.y - e.y);
          if (dd < bd) { bd = dd; tv = v; }
        }
        if (tv && bd < 150 && bd < Math.hypot(player.x - e.x, player.y - e.y) + 30) tgt = tv;
      }
      e.focusV = tgt === player ? null : tv;
      const dx = tgt.x - e.x, dy = tgt.y - e.y;
      const dist = Math.hypot(dx, dy) || 1;
      // Species skill: a ground/targeted warning, active strike, then recovery.
      // The marked area/direction is the counter window; matching element can interrupt.
      if (e.skillState === 'telegraph') {
        e.telegraphT -= dt;
        if (!e.skill.spit) this.telegraph = { x: e.telegraphX, y: e.telegraphY, r: e.telegraphR, t: Math.max(0, e.telegraphT), dur: e.skill.telegraph, kind: e.skill.attack, color: e.skill.color, counter: e.skill.counter };
        if (e.telegraphT <= 0) {
          e.skillState = 'attack'; e.attackT = e.skill.dash ? 0.34 : 0.16; e.skillHitDone = false;
          if (e.kind === 'hornet') e.comboLeft = 1;
          this.telegraph = null;
        }
      } else if (e.skillState === 'attack') {
        if (e.skill.dash) {
          // sting dash: lunge through the marked point; contact poisons
          const dd = Math.hypot(e.telegraphX - e.x, e.telegraphY - e.y) || 1;
          const dashSpd = e.kind === 'hornet' ? 400 : 330;
          const step = Math.min(dashSpd * dt, dd);
          e.x += (e.telegraphX - e.x) / dd * step;
          e.y += (e.telegraphY - e.y) / dd * step;
          if (!e.skillHitDone && Math.hypot(player.x - e.x, player.y - e.y) < e.radius + 11) {
            this.hooks.onPlayerDamaged(e.dmg, e.x, { poison: e.kind === 'hornet' ? 4 : 2.5 });
            e.skillHitDone = true;
          }
        } else if (!e.skillHitDone) {
          if (e.skill.spit) {
            // the sprout opens its mouth and spits its seed pod
            this.fireProjectile(e.x, e.y - 10, player.x, player.y - 6, e.dmg, 'enemy', 'nature', 175, 'seed_pod');
            if (audio) audio.playSFX('turret', Math.max(-1, Math.min(1, (e.x - player.x) / 220)));
            e.skillHitDone = true;
          }
          const fromMarkedZone = !e.skill.spit && Math.hypot(player.x - e.telegraphX, player.y - e.telegraphY) <= e.telegraphR + 8;
          const dashCounter = e.skill.counter === 'evade' && player.dashT > 0 && !fromMarkedZone;
          if (dashCounter) {
            if (vfx) vfx.text(e.x, e.y - e.radius - 14, 'DODGE COUNTER!', e.skill.color);
          } else if (fromMarkedZone) this.hooks.onPlayerDamaged(e.dmg * (e.boss ? 1.25 : 1), e.telegraphX, { element: e.skill.element, counter: e.skill.counter });
          if (vfx && !e.skill.spit) vfx.shockwave(e.telegraphX, e.telegraphY, e.skill.color);
          e.skillHitDone = true;
        }
        e.attackT = Math.max(0, e.attackT - dt);
        if (e.attackT <= 0) {
          if (e.skill.dash && e.kind === 'hornet' && e.comboLeft > 0) {
            // the hornet chains a second dash at the player's new position
            e.comboLeft--; e.attackT = 0.3; e.skillHitDone = false;
            e.telegraphX = player.x; e.telegraphY = player.y;
          } else {
            e.skillState = 'recovery';
            e.recoveryT = e.boss ? 0.72 : 0.55;
            e.skillCd = e.skill.cooldown;
          }
        }
      } else if (e.skillState === 'ready' && e.skillCd <= 0 && dist < e.skill.range + (e.boss ? 90 : 40) && !(e.guardian && e.aggroT <= 0)) {
        e.skillState = 'telegraph'; e.telegraphT = e.skill.telegraph;
        e.telegraphX = player.x; e.telegraphY = player.y; e.telegraphR = e.skill.range * (e.boss ? 0.8 : 0.58);
      }
      const aggroRange = e.boss ? 420 : 138;
      e.aggroT = Math.max(0, (e.aggroT || 0) - dt);
      const guardianCalm = e.guardian && e.aggroT <= 0;
      if (dist < aggroRange) aggro++;
      // boss phases: faster + spawns its biome minions at 66% / 33%
      if (e.boss) {
        const frac = e.hp / e.maxHp;
        const newPhase = frac > 0.66 ? 1 : frac > 0.33 ? 2 : 3;
        if (newPhase !== e.phase) {
          e.phase = newPhase; e.speed = ENEMY_DEFS[e.kind].speed * (1 + (newPhase - 1) * 0.35);
          const minion = ENEMY_DEFS[e.kind].minion || 'anomaly';
          for (let i = 0; i < 3; i++) this.spawnEnemy(minion, e.x + (Math.random() - 0.5) * 70, e.y + (Math.random() - 0.5) * 70, { worldTier: ctx.worldTier });
          if (vfx) { vfx.shockwave(e.x, e.y, '#c792ff'); vfx.text(e.x, e.y - 34, e.name + ' RAGES!', '#e07bff'); }
          if (audio) audio.playSFX('boss', 0);
        }
      }
      // boss telegraphs (Bible 6.4): a 0.65s dashed danger zone the
      // player can dodge before the slam / volley lands
      if (e.boss && e.teleT > 0) {
        e.teleT -= dt;
        this.telegraph = { x: e.teleX, y: e.teleY, r: e.teleR, t: Math.max(0, e.teleT), dur: 0.65 };
        if (e.teleT <= 0) {
          this.telegraph = null;
          if (e.teleKind === 'slam') {
            if (vfx) { vfx.shockwave(e.teleX, e.teleY, '#ff3b5c'); vfx.burst(e.teleX, e.teleY, '#ffb3c8', 16, 2); vfx.addShake(0, 1, 130); }
            if (Math.hypot(player.x - e.teleX, player.y - e.teleY) < e.teleR + 6) this.hooks.onPlayerDamaged(Math.round(e.dmg * 1.5), e.teleX);
            e.attackCd = 1.5;
          } else {
            this.fireProjectile(e.x, e.y - 8, e.teleX, e.teleY - 6, e.dmg, 'enemy', e.kind === 'boss' || e.kind === 'witchqueen' ? 'void' : 'nature', 190, e.kind === 'boss' || e.kind === 'witchqueen' ? null : 'hex_orb');
            if (e.phase >= 2) this.fireProjectile(e.x, e.y - 8, e.teleX + 18, e.teleY - 6, e.dmg, 'enemy', 'void', 190);
            e.shootCd = 1.5;
          }
          if (audio) audio.playSFX('meteor', 0);
        }
      }
      let mx = 0, my = 0;
      if (guardianCalm) {
        // unprovoked hive guardians drift on a slow ellipse around the hive
        e.orbitPhase += dt * 0.8;
        const ox = e.homeX + Math.cos(e.orbitPhase) * 26, oy = e.homeY - 4 + Math.sin(e.orbitPhase) * 15;
        const odx = ox - e.x, ody = oy - e.y, od = Math.hypot(odx, ody);
        if (od > 3) { mx = odx / od * 0.7; my = ody / od * 0.7; }
        e.faceLeft = mx < 0;
      } else if (dist < aggroRange) {
        const want = e.ranged ? Math.max(70, e.ranged * 0.55) : e.radius + 13;
        if (dist > want) { mx = dx / dist; my = dy / dist; }
        else if (e.ranged && dist < 52) { mx = -dx / dist; my = -dy / dist; }
        if (!e.ranged && dist < e.radius + 16 && e.attackCd <= 0) {
          if (e.boss && !(e.teleT > 0)) { // melee bosses telegraph a slam instead of instant-hitting
            e.teleT = 0.65; e.teleKind = 'slam'; e.teleX = player.x; e.teleY = player.y; e.teleR = 34;
            e.attackCd = 0.4;
          } else if (!e.boss && !e.skill.dash) {
            e.attackCd = 0.9;
            this._hitTarget(e, tgt, e.dmg, e.x);
            if (vfx) vfx.burst(tgt.x, tgt.y, '#ff6b6b', 6, 2);
          }
        }
        if (e.ranged && dist < e.ranged && e.shootCd <= 0) {
          if (e.boss && !(e.teleT > 0)) { // ranged bosses telegraph their volley
            e.teleT = 0.65; e.teleKind = 'shot'; e.teleX = player.x; e.teleY = player.y; e.teleR = 22;
            e.shootCd = 0.4;
          } else if (!e.boss && e.kind !== 'sprout') {
            e.shootCd = 2.1;
            this.fireProjectile(e.x, e.y - 6, tgt.x, tgt.y - 6, e.dmg, 'enemy', e.kind === 'anomaly' ? 'void' : 'nature', 165, e.kind === 'anomaly' ? null : 'hex_orb');
            if (audio) audio.playSFX('turret', Math.max(-1, Math.min(1, (e.x - player.x) / 220)));
          }
        }
      } else {
        e.wanderT -= dt;
        if (e.wanderT <= 0) { e.wanderT = 2 + Math.random() * 3; const a = Math.random() * Math.PI * 2; e.wx = e.x + Math.cos(a) * 40; e.wy = e.y + Math.sin(a) * 40; }
        const wdx = e.wx - e.x, wdy = e.wy - e.y, wd = Math.hypot(wdx, wdy);
        if (wd > 4) { mx = wdx / wd * 0.4; my = wdy / wd * 0.4; }
      }
      // gentle separation so enemies do not stack into one pixel
      const near = this.hash.query(e.x, e.y, e.radius * 2 + 4, []);
      for (const o of near) {
        if (o === e || o.hp <= 0) continue;
        const sx = e.x - o.x, sy = e.y - o.y, sd = Math.hypot(sx, sy);
        if (sd > 0.01 && sd < e.radius + o.radius) { mx += (sx / sd) * 0.5; my += (sy / sd) * 0.5; }
      }
      // dash-skill kinds hover in place while telegraphing; the dash itself
      // moves them during the attack state
      if (e.skill.dash && (e.skillState === 'telegraph' || e.skillState === 'attack')) { mx = 0; my = 0; }
      const spd = e.speed * (e.slowT > 0 ? e.slowF : 1);
      const nx = e.x + mx * spd * dt, ny = e.y + my * spd * dt;
      if (e.flying) { e.x = nx; e.y = ny; }
      else {
        if (!isBlocked(nx, e.y)) e.x = nx;
        if (!isBlocked(e.x, ny)) e.y = ny;
      }
      e.moving = Math.abs(mx) + Math.abs(my) > 0.05;
      if (!guardianCalm) e.faceLeft = dx < 0;
    }
    this.enemies = this.enemies.filter((e) => e.hp > 0);
    this.aggroCount = aggro;
    if (audio) audio.combatIntensity = Math.min(1, aggro * 0.34);

    // projectiles
    for (const p of this.projectiles) {
      if (!p.active) continue;
      p.life -= dt; if (p.life <= 0) { p.active = false; continue; }
      p.x += p.vx * dt; p.y += p.vy * dt;
      if (isBlocked(p.x, p.y)) { p.active = false; if (vfx) vfx.burst(p.x, p.y, '#cfc3e8', 3, 1); continue; }
      if (p.from === 'enemy') {
        if (Math.hypot(p.x - player.x, p.y - (player.y - 6)) < 10) {
          p.active = false; this.hooks.onPlayerDamaged(p.dmg, p.x);
        } else if (this.hooks.npcTargets) {
          for (const v of this.hooks.npcTargets()) {
            if (v.hp === undefined || v.hp <= 0 || v.indoors) continue;
            if (Math.hypot(p.x - v.x, p.y - (v.y - 6)) < 11 + p.r) {
              p.active = false;
              if (this.hooks.onNpcDamaged) this.hooks.onNpcDamaged(v, p.dmg, null);
              break;
            }
          }
        }
      } else {
        const near = this.hash.query(p.x, p.y, 26, []);
        for (const e of near) {
          if (e.hp <= 0) continue;
          if (Math.hypot(p.x - e.x, p.y - e.y) < e.radius + p.r) {
            p.active = false;
            this.damageEnemy(e, p.dmg, { source: p.from === 'turret' ? 'turret' : 'player', element: p.element });
            if (vfx) vfx.burst(p.x, p.y, p.element === 'flame' ? '#ff9d5c' : '#4ef2ff', 5, 2);
            break;
          }
        }
      }
    }

    // loot orbs: physics, magnet, pickup
    for (const o of this.orbs) {
      if (!o.active) continue;
      o.t += dt;
      o.vx *= 0.9; o.vy = o.vy * 0.9 + 30 * dt;
      o.x += o.vx * dt; o.y += o.vy * dt;
      const dx = player.x - o.x, dy = (player.y - 6) - o.y, d = Math.hypot(dx, dy);
      if (o.t > 0.35 && d < 74) { o.x += (dx / (d || 1)) * 190 * dt; o.y += (dy / (d || 1)) * 190 * dt; }
      if (o.t > 0.3 && d < 13) {
        const accepted = this.hooks.onOrbPickup(o);
        if (accepted === undefined || accepted >= o.amount) o.active = false;
        else { o.amount -= Math.max(0, accepted); o.t = 0; o.vx = 0; o.vy = 0; }
      }
      if (o.t > 45) o.active = false;
    }
  }
}
