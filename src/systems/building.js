/**
 * Base building & light automation: placeable floors, walls, chests,
 * torches, campfires, waystones and machines (auto-quarry, lumber bot,
 * arcane smelter, alchemy cauldron, tesla & flame turrets) that keep
 * working while the player explores.
 */
import { BUILD_DEFS } from '../data/items.js';
import { NODE_TYPES } from '../world/generator.js';

export class BuildingSystem {
  constructor(hooks) {
    this.hooks = hooks; // {inventory, chunks, combat, vfx, audio, skills, toast, onMachineDeposit}
    this.buildings = []; // {id, type, tx, ty, x, y, timer, queue}
    this.nextId = 1;
  }

  canPlace(tx, ty) {
    if (this.buildings.some((b) => b.tx === tx && b.ty === ty && b.type !== 'floor')) return false;
    return true;
  }
  place(type, tx, ty) {
    const def = BUILD_DEFS[type]; if (!def) return null;
    const b = { id: this.nextId++, type, tx, ty, x: tx * 16 + 8, y: ty * 16 + 8, timer: Math.random() * 2, queue: 0 };
    this.buildings.push(b);
    if (this.hooks.vfx) this.hooks.vfx.burst(b.x, b.y, '#ffc94d', 8, 2);
    if (this.hooks.audio) this.hooks.audio.playSFX('place', 0);
    return b;
  }
  removeAt(tx, ty) {
    const idx = this.buildings.findIndex((b) => b.tx === tx && b.ty === ty && b.type !== 'floor');
    if (idx < 0) return null;
    const [b] = this.buildings.splice(idx, 1);
    return b;
  }
  at(tx, ty) { return this.buildings.find((b) => b.tx === tx && b.ty === ty) || null; }
  nearest(type, x, y, maxDist) {
    let best = null, bd = maxDist;
    for (const b of this.buildings) if (b.type === type) { const d = Math.hypot(b.x - x, b.y - y); if (d < bd) { bd = d; best = b; } }
    return best;
  }
  waystones() { return this.buildings.filter((b) => b.type === 'waystone'); }
  isSolidAt(x, y) {
    const tx = Math.floor(x / 16), ty = Math.floor(y / 16);
    return this.buildings.some((b) => b.tx === tx && b.ty === ty && BUILD_DEFS[b.type].solid);
  }
  lights() {
    const out = [];
    for (const b of this.buildings) { const r = BUILD_DEFS[b.type].light; if (r) out.push({ x: b.x, y: b.y - 4, r }); }
    return out;
  }

  update(dt, ctx) {
    const { player } = ctx;
    const skills = this.hooks.skills;
    const speedMult = skills ? skills.machineSpeedMult() : 1;
    const radiusBonus = skills ? skills.machineRadiusBonus() : 0;
    for (const b of this.buildings) {
      const def = BUILD_DEFS[b.type];
      if (!def.machine) {
        if (b.type === 'campfire' && Math.hypot(b.x - player.x, b.y - player.y) < 40) {
          player.hp = Math.min(player.maxHp, player.hp + 6 * dt);
        }
        continue;
      }
      b.timer -= dt * speedMult;
      const rangePx = (def.radius || 0) * 16 + radiusBonus * 8;
      if (def.machine === 'quarry' || def.machine === 'lumber') {
        if (b.timer <= 0) {
          b.timer = def.rate;
          const wantSkill = def.machine === 'quarry' ? 'mining' : 'foraging';
          const nodes = this.hooks.chunks.nodesNear(b.x, b.y, rangePx)
            .filter((n) => NODE_TYPES[n.type] && NODE_TYPES[n.type].skill === wantSkill && !NODE_TYPES[n.type].chest);
          if (nodes.length) {
            const node = nodes[0];
            node.hp -= 14;
            if (this.hooks.vfx) this.hooks.vfx.burst(node.x, node.y - 6, '#ffffff', 3, 1);
            if (node.hp <= 0) {
              const chunk = this.hooks.chunks.chunkAtWorld(node.x, node.y);
              const drops = NODE_TYPES[node.type].drops;
              for (const [item, [lo, hi]] of Object.entries(drops)) {
                const n = lo + Math.floor(Math.random() * (hi - lo + 1));
                if (n > 0) this.deposit(item, n, b);
              }
              if (chunk) this.hooks.chunks.harvestNode(chunk, node);
              if (skills) skills.addXP(wantSkill === 'mining' ? 'mining' : 'foraging', 3);
            }
          }
        }
      } else if (def.machine === 'smelter') {
        if (b.timer <= 0) {
          b.timer = def.rate;
          const inv = this.hooks.inventory;
          const pairs = [['copper_ore', 'copper_bar'], ['iron_ore', 'iron_bar'], ['gold_ore', 'gold_bar']];
          for (const [ore, bar] of pairs) {
            if (inv.count(ore) >= 2) { inv.remove(ore, 2); this.deposit(bar, 1, b); if (skills) skills.addXP('smithing', 5); break; }
          }
          if (this.hooks.vfx && Math.random() < 0.6) this.hooks.vfx.smoke(b.x, b.y - 16);
        }
      } else if (def.machine === 'cauldron') {
        if (b.timer <= 0) {
          b.timer = def.rate;
          const inv = this.hooks.inventory;
          if (inv.count('herb') >= 2 && inv.count('berry') >= 2) {
            inv.remove('herb', 2); inv.remove('berry', 2);
            this.deposit('potion_hp', 1, b);
            if (skills) skills.addXP('arcane', 6);
          }
          if (this.hooks.vfx && Math.random() < 0.6) this.hooks.vfx.smoke(b.x, b.y - 14);
        }
      } else if (def.machine === 'turret') {
        // turret scan happens at its own fast cadence
        b.timer = Math.max(0, b.timer);
        if (b.timer <= 0) {
          const near = this.hooks.combat.hash.query(b.x, b.y, rangePx, []);
          let target = null, td = rangePx;
          for (const e of near) { if (e.hp <= 0) continue; const d = Math.hypot(e.x - b.x, e.y - b.y); if (d < td) { td = d; target = e; } }
          if (target) {
            b.timer = def.rate;
            this.hooks.combat.fireProjectile(b.x, b.y - 14, target.x, target.y - 4, def.damage, 'turret', b.type === 'tesla' ? 'arcane' : 'flame', 280);
            if (this.hooks.audio) this.hooks.audio.playSFX(def.sfx === 'lightning' ? 'lightning' : 'turret', Math.max(-1, Math.min(1, (b.x - player.x) / 240)));
            if (this.hooks.vfx && b.type === 'tesla') this.hooks.vfx.lightning(b.x, b.y - 14, target.x, target.y - 4);
          } else b.timer = 0.25;
        }
      }
    }
  }

  deposit(item, n, fromBuilding) {
    // machines deposit into the nearest chest if one exists, else the bag
    const chest = this.nearest('chest', fromBuilding.x, fromBuilding.y, 99999);
    if (chest) {
      chest.storage = chest.storage || {};
      chest.storage[item] = (chest.storage[item] || 0) + n;
      if (this.hooks.onMachineDeposit) this.hooks.onMachineDeposit(item, n, chest);
    } else {
      const accepted = this.hooks.inventory.add(item, n);
      if (accepted < n) this.hooks.combat.spawnOrb(fromBuilding.x, fromBuilding.y - 8, 'item', item, n - accepted);
    }
  }

  serialize() { return { nextId: this.nextId, buildings: this.buildings }; }
  load(o) { if (o) { this.nextId = o.nextId || 1; this.buildings = o.buildings || []; } }
}
