/**
 * Cave entrances: deterministic per chunk, dressed by biome — a dark
 * hole in the grass, a timber mine mouth in the dry lands, an ice rift
 * in the tundra. Each entrance carries the seed of its own cave.
 */
import { CHUNK, TILE, hash2, biomeAt, settlementAt, isWater } from './generator.js';

export function caveEntranceAt(cx, cy) {
  if (settlementAt(cx, cy)) return null;
  const r = hash2(cx, cy, 777001);
  if (r < 0.978) return null;
  const ox = 3 + Math.floor(hash2(cx, cy, 777002) * 10);
  const oy = 3 + Math.floor(hash2(cx, cy, 777003) * 10);
  const tx = cx * CHUNK + ox, ty = cy * CHUNK + oy;
  if (isWater(tx, ty)) return null;
  const biome = biomeAt(tx, ty).id;
  const type = biome === 'tundra' ? 'icecave' : (biome === 'badlands' || biome === 'void') ? 'mine' : 'hole';
  return { tx, ty, x: tx * TILE + 8, y: ty * TILE + 8, type, biome, seed: 1000 + Math.floor(hash2(cx, cy, 777004) * 90000) };
}

export function caveEntranceNear(x, y, r) {
  const cx = Math.floor(x / (CHUNK * TILE)), cy = Math.floor(y / (CHUNK * TILE));
  for (let ix = cx - 1; ix <= cx + 1; ix++) for (let iy = cy - 1; iy <= cy + 1; iy++) {
    const e = caveEntranceAt(ix, iy);
    if (e && Math.hypot(e.x - x, e.y - y) < r) return e;
  }
  return null;
}

export function caveSolidAt(x, y) {
  const cx = Math.floor(x / (CHUNK * TILE)), cy = Math.floor(y / (CHUNK * TILE));
  for (let ix = cx - 1; ix <= cx + 1; ix++) for (let iy = cy - 1; iy <= cy + 1; iy++) {
    const e = caveEntranceAt(ix, iy);
    if (e && Math.abs(x - e.x) < 11 && y < e.y + 4 && y > e.y - 6) return true;
  }
  return false;
}
