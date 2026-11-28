/**
 * Inventory (stacked materials), gear instances with Diablo-style
 * randomized rarities + affixes, equipment slots and crafting helpers.
 */
import { ITEMS, GEAR_BASES, AFFIXES, RARITIES, RARITY_ORDER, BLADE_BY_ID } from '../data/items.js';

let uidCounter = 1;
export const INVENTORY_SLOT_LIMIT = 24;
export const INVENTORY_STACK_LIMIT = 99;

export function durabilityFor(kind, tier) {
  return ['sword', 'pickaxe', 'axe'].includes(kind)
    ? 120 + Math.max(0, tier - 1) * 45
    : 180 + Math.max(0, tier - 1) * 60;
}

export const HOTBAR_SLOTS = 9;

export class Inventory {
  constructor() {
    // Real slot array (Minecraft-style): slots 0..8 are the hotbar,
    // 9..23 the bag. A slot is null, { kind:'item', id, n } or
    // { kind:'gear', uid } referencing an instance in this.gear.
    this.slots = new Array(INVENTORY_SLOT_LIMIT).fill(null);
    this.gear = [];        // gear instances
    this.equipped = { weapon: null, pick: null, axe: null, ring: null };
    this.selected = 0;     // selected hotbar slot (0..HOTBAR_SLOTS-1)
  }
  // ---------- slot helpers ----------
  slotGear(idx) {
    const s = this.slots[idx];
    if (!s || s.kind !== 'gear') return null;
    return this.gear.find((g) => g.uid === s.uid) || null;
  }
  gearSlotIndex(uid) { return this.slots.findIndex((s) => s && s.kind === 'gear' && s.uid === uid); }
  firstEmpty(from = 0, to = INVENTORY_SLOT_LIMIT) { for (let i = from; i < to; i++) if (!this.slots[i]) return i; return -1; }
  swapSlots(a, b) { if (a === b || a < 0 || b < 0 || a >= INVENTORY_SLOT_LIMIT || b >= INVENTORY_SLOT_LIMIT) return; const t = this.slots[a]; this.slots[a] = this.slots[b]; this.slots[b] = t; }
  /** [itemId, totalCount] pairs across all slots (merchant / legacy readers). */
  entries() {
    const m = new Map();
    for (const s of this.slots) if (s && s.kind === 'item') m.set(s.id, (m.get(s.id) || 0) + s.n);
    return [...m.entries()];
  }
  count(id) { let n = 0; for (const s of this.slots) if (s && s.kind === 'item' && s.id === id) n += s.n; return n; }
  itemSlots(id, count = this.count(id)) { return count > 0 ? Math.ceil(count / INVENTORY_STACK_LIMIT) : 0; }
  usedSlots() { return this.slots.reduce((a, s) => a + (s ? 1 : 0), 0); }
  freeSlots() { return Math.max(0, INVENTORY_SLOT_LIMIT - this.usedSlots()); }
  canAdd(id, n = 1) {
    if (n <= 0) return true;
    let space = this.freeSlots() * INVENTORY_STACK_LIMIT;
    for (const s of this.slots) if (s && s.kind === 'item' && s.id === id) space += INVENTORY_STACK_LIMIT - s.n;
    return space >= n;
  }
  add(id, n = 1) {
    if (n <= 0) return 0;
    let left = n;
    // 1) top up existing stacks first (slots are ordered hotbar -> bag)
    for (let i = 0; i < INVENTORY_SLOT_LIMIT && left > 0; i++) {
      const s = this.slots[i];
      if (s && s.kind === 'item' && s.id === id && s.n < INVENTORY_STACK_LIMIT) {
        const put = Math.min(left, INVENTORY_STACK_LIMIT - s.n); s.n += put; left -= put;
      }
    }
    // 2) then empty slots, hotbar first, then bag
    for (let i = 0; i < INVENTORY_SLOT_LIMIT && left > 0; i++) {
      if (!this.slots[i]) { const put = Math.min(left, INVENTORY_STACK_LIMIT); this.slots[i] = { kind: 'item', id, n: put }; left -= put; }
    }
    return n - left;
  }
  remove(id, n = 1) {
    if (this.count(id) < n) return false;
    let left = n;
    // consume from the bag end first so the hotbar arrangement survives longest
    for (let i = INVENTORY_SLOT_LIMIT - 1; i >= 0 && left > 0; i--) {
      const s = this.slots[i];
      if (s && s.kind === 'item' && s.id === id) {
        const take = Math.min(left, s.n); s.n -= take; left -= take;
        if (s.n <= 0) this.slots[i] = null;
      }
    }
    return true;
  }
  canAfford(cost) { return Object.entries(cost).every(([id, n]) => this.count(id) >= n); }
  pay(cost) { if (!this.canAfford(cost)) return false; for (const [id, n] of Object.entries(cost)) this.remove(id, n); return true; }

  canAddGear() { return this.freeSlots() > 0; }
  addGear(instance) {
    if (!instance || !this.canAddGear()) return null;
    this.gear.push(instance);
    let idx = this.firstEmpty(0, HOTBAR_SLOTS);
    if (idx < 0) idx = this.firstEmpty(HOTBAR_SLOTS);
    this.slots[idx] = { kind: 'gear', uid: instance.uid };
    return instance;
  }
  equip(uid) {
    const g = this.gear.find((x) => x.uid === uid);
    if (!g || g.durability <= 0) return false;
    this.equipped[g.slot] = uid;
    return true;
  }
  equippedGear(slot) {
    const uid = this.equipped[slot];
    const g = uid ? this.gear.find((x) => x.uid === uid) || null : null;
    return g && g.durability > 0 ? g : null;
  }
  wearGear(slot, amount = 1) {
    const g = this.equippedGear(slot);
    if (!g) return null;
    g.durability = Math.max(0, g.durability - amount);
    return { gear: g, broken: g.durability === 0 };
  }
  sellGear(uid) {
    const idx = this.gear.findIndex((x) => x.uid === uid);
    if (idx < 0) return 0;
    const g = this.gear[idx];
    if (this.equipped[g.slot] === uid) this.equipped[g.slot] = null;
    const si = this.gearSlotIndex(uid);
    if (si >= 0) this.slots[si] = null;
    this.gear.splice(idx, 1);
    return Math.round((10 + g.tier * 14) * RARITIES[g.rarity].mult * (1 + g.affixes.length * 0.5));
  }
  /** Sum of a stat across equipped gear (base stat + affixes). */
  gearStat(stat) {
    let v = 0;
    for (const slot of Object.keys(this.equipped)) {
      const g = this.equippedGear(slot); if (!g) continue;
      const base = GEAR_BASES[g.kind];
      if (base && base.stat === stat) v += g.baseValue;
      if (stat === 'damage' && g.element && g.slot === 'weapon') v += 2 + g.tier * 1.5; // elemental infusion bonus
      for (const a of g.affixes) if (a.stat === stat) v += a.value;
    }
    return v;
  }
  serialize() { return { slots: this.slots.map((s) => (s ? { ...s } : null)), gear: this.gear, equipped: { ...this.equipped }, selected: this.selected, uidCounter }; }
  load(o) {
    if (!o) return;
    this.gear = o.gear || []; this.equipped = o.equipped || { weapon: null, pick: null, axe: null, ring: null };
    for (const g of this.gear) {
      if (!Number.isFinite(g.maxDurability)) g.maxDurability = durabilityFor(g.kind, g.tier);
      if (!Number.isFinite(g.durability)) g.durability = g.maxDurability;
    }
    uidCounter = o.uidCounter || (this.gear.reduce((m, g) => Math.max(m, g.uid), 0) + 1);
    this.slots = new Array(INVENTORY_SLOT_LIMIT).fill(null);
    if (Array.isArray(o.slots)) {
      // current format: real slots; drop dangling gear references
      o.slots.slice(0, INVENTORY_SLOT_LIMIT).forEach((s, i) => {
        if (!s) return;
        if (s.kind === 'gear' && this.gear.some((g) => g.uid === s.uid)) this.slots[i] = { kind: 'gear', uid: s.uid };
        else if (s.kind === 'item' && s.id && s.n > 0) this.slots[i] = { kind: 'item', id: s.id, n: Math.min(INVENTORY_STACK_LIMIT, s.n) };
      });
      // any gear instance missing a slot (older partial saves) gets placed
      for (const g of this.gear) if (this.gearSlotIndex(g.uid) < 0) { const idx = this.firstEmpty(); if (idx >= 0) this.slots[idx] = { kind: 'gear', uid: g.uid }; }
    } else if (o.items) {
      // legacy count-based save: migrate into slots — equipped gear first
      // (hotbar), then the rest of the gear, then item stacks of <= 99.
      let idx = 0;
      const place = (v) => { if (idx < INVENTORY_SLOT_LIMIT) this.slots[idx++] = v; };
      const SLOT_ORDER = { weapon: 0, pick: 1, axe: 2, ring: 3 };
      const rank = (g) => (this.equipped[g.slot] === g.uid ? (SLOT_ORDER[g.slot] ?? 4) : 99);
      const equippedFirst = [...this.gear].sort((a, b) => rank(a) - rank(b));
      for (const g of equippedFirst) place({ kind: 'gear', uid: g.uid });
      for (const [id, total] of Object.entries(o.items)) {
        let left = total;
        while (left > 0) { const put = Math.min(INVENTORY_STACK_LIMIT, left); place({ kind: 'item', id, n: put }); left -= put; }
      }
    }
    this.selected = Math.max(0, Math.min(HOTBAR_SLOTS - 1, o.selected || 0));
  }
}

/** Roll a rarity with luck shifting weights toward the top end. */
export function rollRarity(rng, luckBonus = 0) {
  const weights = RARITY_ORDER.map((r, i) => {
    const w = RARITIES[r].weight;
    return i === 0 ? Math.max(40, w - luckBonus * 6) : w + luckBonus * i * 2.2;
  });
  const total = weights.reduce((a, b) => a + b, 0);
  let roll = rng() * total;
  for (let i = 0; i < RARITY_ORDER.length; i++) { roll -= weights[i]; if (roll <= 0) return RARITY_ORDER[i]; }
  return 'common';
}

/** Create a gear instance of a kind/tier with rolled rarity + affixes. */
export function createGear(kind, tierIdx, rng, luckBonus = 0) {
  const base = GEAR_BASES[kind];
  const tier = base.tiers[tierIdx];
  const rarity = rollRarity(rng, luckBonus);
  const rDef = RARITIES[rarity];
  const pool = AFFIXES.filter((a) => a.slots.includes(base.slot));
  const affixes = [];
  const used = new Set();
  for (let i = 0; i < rDef.affixes && pool.length; i++) {
    let pick = null, guard = 0;
    while (guard++ < 12) { const c = pool[Math.floor(rng() * pool.length)]; if (!used.has(c.id)) { pick = c; break; } }
    if (!pick) break;
    used.add(pick.id);
    const isFlat = pick.id === 'tough';
    const value = isFlat ? Math.round(pick.min + rng() * (pick.max - pick.min)) : Math.round((pick.min + rng() * (pick.max - pick.min)) * 10) / 10;
    affixes.push({ id: pick.id, stat: pick.stat, value, text: pick.fmt.replace('{v}', value) });
  }
  const baseValue = Math.round(tier.base * rDef.mult * 100) / 100;
  const maxDurability = durabilityFor(kind, tierIdx + 1);
  return {
    uid: uidCounter++, kind, slot: base.slot, tier: tierIdx + 1, tierLabel: tier.label,
    rarity, baseValue, affixes, durability: maxDurability, maxDurability,
    name: `${tier.label} ${base.name}`,
  };
}

/** Create one of the 20 named legendary blades (Tier VI). */
export function createBlade(bladeId, rng) {
  const b = BLADE_BY_ID[bladeId];
  if (!b) return null;
  const pool = AFFIXES.filter((a) => a.slots.includes('weapon'));
  const affixes = [];
  const used = new Set();
  for (let i = 0; i < 2 && pool.length; i++) {
    let pick = null, guard = 0;
    while (guard++ < 12) { const c = pool[Math.floor(rng() * pool.length)]; if (!used.has(c.id)) { pick = c; break; } }
    if (!pick) break;
    used.add(pick.id);
    const value = Math.round((pick.min + rng() * (pick.max - pick.min)) * 10) / 10;
    affixes.push({ id: pick.id, stat: pick.stat, value, text: pick.fmt.replace('{v}', value) });
  }
  const maxDurability = durabilityFor('sword', 6);
  return {
    uid: uidCounter++, kind: 'sword', slot: 'weapon', tier: 6, tierLabel: 'Legendary',
    rarity: 'astral', baseValue: b.dmg, affixes,
    blade: b.id, element: b.element, durability: maxDurability, maxDurability, name: b.name,
  };
}

export function gearPower(g) {
  const base = GEAR_BASES[g.kind];
  return Math.round((g.baseValue * 10 + g.affixes.length * 22) * (base && base.stat === 'luck' ? 40 : 1));
}

export function discountedCost(cost, discount) {
  const out = {};
  for (const [id, n] of Object.entries(cost)) out[id] = Math.max(1, Math.ceil(n * (1 - discount)));
  return out;
}
export function itemName(id) { return ITEMS[id] ? ITEMS[id].name : id; }
