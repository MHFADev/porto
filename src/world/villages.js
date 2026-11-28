/**
 * villages.js — deterministic village/city buildings (v2.6).
 * Every settlement chunk gets a fixed layout of Flow-generated buildings
 * for its biome (8 types per biome, shuffled by the settlement seed).
 * Buildings are decorative but SOLID: their base strip blocks movement
 * through main.isBlocked. Chimneys smoke and windows glow at night —
 * both are drawn by the renderer, so this module stays pure layout.
 */
import { CHUNK, settlementAt, mulberry32, isWater } from './generator.js';

const CHUNK_PX = CHUNK * 16;
export const BUILDING_W = 76, BUILDING_H = 84; // shared sprite canvas

const LAYOUTS = {
  village: [{ dx: -66, dy: -54 }, { dx: 60, dy: -60 }, { dx: -64, dy: 40 }, { dx: 18, dy: 66 }],
  city: [{ dx: -66, dy: -54 }, { dx: 60, dy: -60 }, { dx: -64, dy: 40 }, { dx: 18, dy: 66 }, { dx: -4, dy: -94 }, { dx: 92, dy: 4 }],
};

const cache = new Map();

export function villageBuildings(cx, cy) {
  const key = cx + ',' + cy;
  if (cache.has(key)) return cache.get(key);
  const st = settlementAt(cx, cy);
  let out = [];
  if (st && (st.kind === 'village' || st.kind === 'city')) {
    const rng = mulberry32((Math.floor(st.seed * 0xffffffff) ^ 0xBEE5) >>> 0);
    const order = [0, 1, 2, 3, 4, 5, 6, 7];
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); const t = order[i]; order[i] = order[j]; order[j] = t; }
    const ccx = cx * CHUNK_PX + CHUNK_PX / 2, ccy = cy * CHUNK_PX + CHUNK_PX / 2;
    out = LAYOUTS[st.kind].map((spt, i) => ({
      x: ccx + spt.dx, y: ccy + spt.dy,
      key: 'b_' + st.biome + '_' + order[i % order.length],
      chimneyX: rng() > 0.35 ? Math.round(rng() * 22 - 6) : null,
      seed: rng() * 10, name: st.name, kind: st.kind,
    }));
    // the well (index 7 of each biome set) often anchors the village heart
    if (st.kind === 'village' && rng() > 0.4 && !out.some(b => b.key.endsWith('_7'))) {
      out.push({ x: ccx - 2, y: ccy + 2, key: 'b_' + st.biome + '_7', chimneyX: null, seed: rng() * 10, name: st.name, kind: st.kind });
    }
  }
  const dry = out.filter(b => !isWater(Math.floor(b.x / 16), Math.floor(b.y / 16)));
  cache.set(key, dry);
  return dry;
}

/** Solid base strip of a building: |x - b.x| < 27, y in (b.y - 16, b.y + 2]. */
export function villageSolidAt(x, y) {
  const cx = Math.floor(x / CHUNK_PX), cy = Math.floor(y / CHUNK_PX);
  for (let ix = cx - 1; ix <= cx + 1; ix++) for (let iy = cy - 1; iy <= cy + 1; iy++) {
    const list = villageBuildings(ix, iy);
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      const half = b.key.endsWith('_7') ? 13 : 27; // the well house is half-size
      if (Math.abs(x - b.x) < half && y < b.y + 8 && y > b.y - 16) return true;
    const ws = villageWaystone(ix, iy);
    if (ws && Math.abs(x - ws.x) < 11 && y < ws.y + 2 && y > ws.y - 12) return true;
    }
  }
  return false;
}

/** Every village/city has a waystone on its plaza (offset from center so
 * it never overlaps the well). Returns null on water or for non-villages. */
export function villageWaystone(cx, cy) {
  const st = settlementAt(cx, cy);
  if (!st || (st.kind !== 'village' && st.kind !== 'city')) return null;
  const x = cx * CHUNK_PX + CHUNK_PX / 2 + 36, y = cy * CHUNK_PX + CHUNK_PX / 2 + 32;
  if (isWater(Math.floor(x / 16), Math.floor(y / 16))) return null;
  return { x, y, name: st.name, biome: st.biome, cx, cy, key: cx + ',' + cy };
}

// Village night lights (v2.12): lamp posts along the plaza, a torch at
// every house front, one campfire at the plaza heart. Positions are
// derived from the same seeded layout as the buildings, so they are
// stable per village. The renderer draws them lit only after dark.
const _lightsCache = new Map();
export function villageLights(cx, cy) {
  const key = cx + ',' + cy;
  if (_lightsCache.has(key)) return _lightsCache.get(key);
  const st = settlementAt(cx, cy);
  let out = [];
  if (st) {
    const rng = mulberry32((Math.floor(st.seed * 0xffffffff) ^ 0x1A9E5) >>> 0);
    const ws = villageWaystone(cx, cy);
    const hx = ws ? ws.x : cx * CHUNK_PX + CHUNK_PX / 2;
    const hy = ws ? ws.y + 26 : cy * CHUNK_PX + CHUNK_PX / 2 + 26;
    out.push({ kind: 'campfire', x: hx + 26, y: hy + 6, r: 62, seed: rng() * 9 });
    const lamps = st.kind === 'city' ? 4 : 3;
    for (let i = 0; i < lamps; i++) {
      const a = (i / lamps) * Math.PI * 2 + rng() * 0.7;
      out.push({ kind: 'lamp', x: hx + Math.cos(a) * (52 + rng() * 22), y: hy + Math.sin(a) * 30, r: 46, seed: rng() * 9 });
    }
    for (const b of villageBuildings(cx, cy)) {
      out.push({ kind: 'torch', x: b.x - 22, y: b.y + 4, r: 30, seed: rng() * 9 });
    }
  }
  // never stand a light in water: spiral each one to the nearest dry tile
  const dry = (x, y) => {
    if (!isWater(Math.floor(x / 16), Math.floor(y / 16))) return { x, y };
    for (let r = 8; r <= 40; r += 8) for (let a = 0; a < 8; a++) {
      const nx = x + Math.cos(a * Math.PI / 4) * r, ny = y + Math.sin(a * Math.PI / 4) * r;
      if (!isWater(Math.floor(nx / 16), Math.floor(ny / 16))) return { x: nx, y: ny };
    }
    return null;
  };
  out = out.map(L => { const d = dry(L.x, L.y); return d ? { ...L, x: d.x, y: d.y } : null; }).filter(Boolean);
  if (_lightsCache.size > 60) _lightsCache.clear();
  _lightsCache.set(key, out);
  return out;
}

export function villageWaystoneNear(x, y, r) {
  const cx = Math.floor(x / CHUNK_PX), cy = Math.floor(y / CHUNK_PX);
  for (let ix = cx - 1; ix <= cx + 1; ix++) for (let iy = cy - 1; iy <= cy + 1; iy++) {
    const ws = villageWaystone(ix, iy);
    if (ws && Math.hypot(ws.x - x, ws.y - y) < r) return ws;
  }
  return null;
}
