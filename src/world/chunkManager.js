/**
 * Chunk streaming: keeps a 5x5 window of chunks around the player.
 * Static ground of each chunk is baked once onto a 256x256 offscreen
 * canvas (one drawImage per chunk per frame afterwards). Only world
 * *deltas* (harvested nodes, opened chests) are persisted - pristine
 * chunks cost zero storage and regenerate deterministically.
 */
import { TILE, CHUNK, hash2, biomeAt, isWater, groundAt, nodeAt, NODE_TYPES, chestLoot, mulberry32, settlementAt, isDepth, caveWallAt } from './generator.js';
import { caveEntranceAt } from './caves.js';
import { WORLD_ASSETS } from '../art/neoManifest.js';
import { villageBuildings } from './villages.js';
// Flow-generated flora (v2.5): nature props join the meadow scatter pool;
// the glowing mushrooms also haunt the mire.
if (WORLD_ASSETS.verdant) WORLD_ASSETS.verdant.push('prop_poppy', 'prop_poppy', 'prop_sunflower', 'prop_lavender', 'prop_glowshroom', 'prop_fern', 'prop_fern', 'prop_wheat', 'prop_lotus');
if (WORLD_ASSETS.blight) WORLD_ASSETS.blight.push('prop_glowshroom', 'prop_glowshroom');

export const chunkKey = (cx, cy) => cx + ',' + cy;

// v1.3 ordered-dither ramp helpers (shared by the deep-color baker)
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const _rgbCache = new Map();
function RGB(hex) {
  if (!_rgbCache.has(hex)) { const n = parseInt(hex.slice(1), 16); _rgbCache.set(hex, [(n >> 16) & 255, (n >> 8) & 255, n & 255]); }
  return _rgbCache.get(hex);
}
function rampAt(ramp, pos, bx, by) {
  const max = ramp.length - 1;
  const p = Math.max(0, Math.min(max - 0.001, pos * max));
  const i = Math.floor(p), f = p - i;
  const t = BAYER[((by & 3) << 2) | (bx & 3)] / 16;
  return RGB(ramp[f > t ? Math.min(max, i + 1) : i]);
}

export class ChunkManager {
  /** set by main.js: the SpriteBank that supplies ground decals */
  static decalSource = null;
  constructor() {
    this.chunks = new Map();
    this.deltas = new Map(); // key -> { harvested: {nodeId: respawnEpochMs}, opened: [nodeId] }
    this.onChunkLoad = null;   // (chunk) => void  (combat spawns enemies)
    this.onChunkUnload = null; // (chunk) => void
  }

  setDeltas(obj) {
    this.deltas = new Map();
    for (const [k, v] of Object.entries(obj || {})) this.deltas.set(k, v);
  }
  deltasToObject() {
    const out = {};
    for (const [k, v] of this.deltas) if (Object.keys(v.harvested || {}).length || (v.opened || []).length) out[k] = v;
    return out;
  }
  deltaFor(key) {
    if (!this.deltas.has(key)) this.deltas.set(key, { harvested: {}, opened: [] });
    return this.deltas.get(key);
  }

  update(playerX, playerY) {
    const pcx = Math.floor(playerX / TILE / CHUNK), pcy = Math.floor(playerY / TILE / CHUNK);
    let generated = 0;
    for (let cy = pcy - 2; cy <= pcy + 2; cy++) for (let cx = pcx - 2; cx <= pcx + 2; cx++) {
      const key = chunkKey(cx, cy);
      if (!this.chunks.has(key) && generated < 3) { this._generate(cx, cy); generated++; }
    }
    for (const [key, chunk] of this.chunks) {
      if (Math.abs(chunk.cx - pcx) > 3 || Math.abs(chunk.cy - pcy) > 3) {
        if (this.onChunkUnload) this.onChunkUnload(chunk);
        this.chunks.delete(key);
      }
    }
  }

  _generate(cx, cy) {
    const canvas = document.createElement('canvas');
    canvas.width = CHUNK * TILE; canvas.height = CHUNK * TILE;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    const img = ctx.createImageData(CHUNK * TILE, CHUNK * TILE);
    const nodes = new Map();
    const accents = [];
    const delta = this.deltaFor(chunkKey(cx, cy));
    const now = Date.now();
    for (let ly = 0; ly < CHUNK; ly++) for (let lx = 0; lx < CHUNK; lx++) {
      const tx = cx * CHUNK + lx, ty = cy * CHUNK + ly;
      this._bakeTileData(img.data, CHUNK * TILE, lx, ly, tx, ty);
      const g = groundAt(tx, ty);
      if (!g.water) {
        const a = hash2(tx, ty, 4711);
        const ar = hash2(tx, ty, 6151);
        if (!g.cave && a > 0.955 && (g.biome.id === 'mire' || g.biome.id === 'void')) accents.push({ tx, ty, kind: 'glow', phase: a * 6.28, color: g.biome.accent, seed: a, biome: g.biome.id });
        else if (!g.cave && (ar < 0.17 && !g.dirt && !g.shore && g.biome.id !== 'tundra' || (g.biome.id === 'tundra' && ar < 0.06))) accents.push({ tx, ty, kind: ar < 0.025 && g.biome.id === 'meadow' ? 'flower' : 'flora', phase: a * 6.28, color: g.biome.accent, seed: a, biome: g.biome.id, ox: Math.floor(hash2(tx, ty, 71) * 6) - 3, oy: Math.floor(hash2(tx, ty, 72) * 6) - 3, fv: Math.floor(hash2(tx, ty, 73) * 4) });
        const type = nodeAt(tx, ty);
        if (type) {
          const id = tx + ',' + ty;
          const harvestedUntil = delta.harvested[id] || 0;
          const opened = delta.opened.includes(id);
          if ((!harvestedUntil || harvestedUntil <= now) && !opened) {
            const def = NODE_TYPES[type];
            nodes.set(id, {
              id, type, tx, ty,
              x: tx * TILE + TILE / 2, y: ty * TILE + TILE / 2,
              hp: def.hp, maxHp: def.hp, hitT: 0, sway: hash2(tx, ty, 31) * 6.28,
              loot: def.chest ? chestLoot(tx, ty) : null,
            });
          }
        }
      }
    }
    // deterministic enemy spawn points for this chunk
    const rng = mulberry32((cx * 73856093) ^ (cy * 19349663) ^ 0xA17E);
    const settlement = settlementAt(cx, cy);
    const poiProps = [];
    const centerBiome = biomeAt(cx * CHUNK + 8, cy * CHUNK + 8).id;
    const assetBiome = ({ meadow: 'verdant', badlands: 'ember', tundra: 'frost', mire: 'blight', void: 'dusk' })[centerBiome] || 'verdant';
    const assetPool = isDepth() ? [] : (WORLD_ASSETS[assetBiome] || WORLD_ASSETS.verdant || []);
    // Deterministic biome props: every registered variant is reachable through this seeded selector.
    // Props are decorative, cached in chunks, and culled by the renderer.
    for (let i = 0; i < 26 && assetPool.length; i++) {
      const seed = (cx * 73856093) ^ (cy * 19349663) ^ (i * 83492791) ^ 0x5A17;
      const prng = mulberry32(seed);
      const tx = cx * CHUNK + 1 + Math.floor(prng() * (CHUNK - 2));
      const ty = cy * CHUNK + 1 + Math.floor(prng() * (CHUNK - 2));
      if (isWater(tx, ty) || nodeAt(tx, ty)) continue;
      const choices = assetPool;
      const key = choices[Math.floor(prng() * choices.length)];
      poiProps.push({ x: tx * TILE + 8, y: ty * TILE + 8, key, kind: 'sprite', phase: prng() * 6.28, biome: centerBiome });
    }
    if (settlement) {
      const seed = Math.floor((settlement.seed || 0) * 0xffffffff);
      const prng = mulberry32(seed ^ 0x51A7);
      const count = settlement.kind === 'ruins' ? 9 : settlement.kind === 'city' ? 7 : 5;
      for (let i = 0; i < count; i++) {
        // Keep the center lane open: props are decorative and never collision blockers.
        const side = i % 2 ? 1 : -1;
        const px = cx * CHUNK * TILE + 128 + side * (28 + prng() * 74);
        const py = cy * CHUNK * TILE + 128 + (prng() - 0.5) * 176;
        poiProps.push({ x: px, y: py, kind: 'sprite', key: assetPool[Math.floor(prng() * assetPool.length)] || 'rock0', phase: prng() * 6.28, biome: centerBiome });
      }
    }
    const spawns = [];
    const n = Math.floor(rng() * 2.72); // v2.12: 15% fewer monster spawns
    for (let i = 0; i < n; i++) {
      const tx = cx * CHUNK + 2 + Math.floor(rng() * (CHUNK - 4));
      const ty = cy * CHUNK + 2 + Math.floor(rng() * (CHUNK - 4));
      if (isWater(tx, ty)) continue;
      const wx = tx * TILE + 8, wy = ty * TILE + 8;
      if (Math.hypot(wx - (8 * TILE + 8), wy - (8 * TILE + 8)) < 150) continue; // peaceful opening radius
      if (settlement && Math.abs(tx - (cx * CHUNK + 8)) < 7 && Math.abs(ty - (cy * CHUNK + 8)) < 7) continue;
      const biome = biomeAt(tx, ty);
      const rareRoll = hash2(tx, ty, 0xA11CE);
      if (isDepth()) { spawns.push({ tx, ty, kind: rareRoll > 0.997 ? 'witch' : 'slime', rare: rareRoll > 0.997 }); continue; }
      const rareKind = { meadow: 'witch', badlands: 'anomaly', tundra: 'scorpion', mire: 'wolf', void: 'witch' }[biome.id];
      spawns.push({ tx, ty, kind: rareRoll > 0.997 ? rareKind : biome.enemy, rare: rareRoll > 0.997 });
    }
    if (!isDepth()) { const ce = caveEntranceAt(cx, cy); if (ce) nodes.delete(ce.tx + ',' + ce.ty); }
    ctx.putImageData(img, 0, 0);
    const glints = [];
    this._stampDecals(ctx, cx, cy, glints, nodes);
    const vbuilds = villageBuildings(cx, cy);
    // Village land is cleared land. Buildings from the 3x3 neighborhood all
    // count, so trees just across a chunk border don't crowd the village.
    const nearBuilds = [];
    for (let ix = cx - 1; ix <= cx + 1; ix++) for (let iy = cy - 1; iy <= cy + 1; iy++) nearBuilds.push(...villageBuildings(ix, iy));
    if (nearBuilds.length) {
      const TREE_TYPES = new Set(['tree', 'tree_hive', 'pine', 'voidtree', 'deserttree', 'swamptree']);
      for (const [id, nd] of nodes) {
        for (const b of nearBuilds) {
          const dx = Math.abs(nd.x - b.x), dy = nd.y - b.y;
          if (dx < 38 && dy > -28 && dy < 14) { nodes.delete(id); break; } // footprint: nothing at all
          // around a building, trees are felled for the settlement: only a
          // rare lone tree survives (deterministic per tile)
          if (TREE_TYPES.has(nd.type) && dx < 104 && dy > -104 && dy < 48 && hash2(nd.tx, nd.ty, 0x7E33) < 0.85) { nodes.delete(id); break; }
        }
      }
    }
    const chunk = { cx, cy, key: chunkKey(cx, cy), canvas, nodes, accents, spawns, glints, settlement, poiProps, villageBuildings: vbuilds };
    this.chunks.set(chunk.key, chunk);
    if (this.onChunkLoad) this.onChunkLoad(chunk);
    return chunk;
  }

  /**
   * v2.0: static ground decals (pebbles, cracks, bones, snow drifts, reeds,
   * lily pads, void runes) are stamped from the pixel atlas right after the
   * dithered ground bake, and water tiles record where their glints live.
   */
  _stampDecals(ctx, cx, cy, glints, nodes) {
    const bank = ChunkManager.decalSource;
    for (let ly = 0; ly < CHUNK; ly++) for (let lx = 0; lx < CHUNK; lx++) {
      const tx = cx * CHUNK + lx, ty = cy * CHUNK + ly;
      const g = groundAt(tx, ty);
      const r = hash2(tx, ty, 9001);
      if (g.water) {
        if (r < 0.2) glints.push({ x: tx * TILE + 2 + Math.floor(hash2(tx, ty, 5) * 4), y: ty * TILE + 3 + Math.floor(hash2(tx, ty, 6) * 9), ph: r * 31 });
        if (bank && g.biome.id === 'mire' && r > 0.9 && g.depth < 0.35) ctx.drawImage(bank.get('decal_lilypad'), lx * TILE + 3, ly * TILE + 4);
        continue;
      }
      if (!bank || nodes.has(tx + ',' + ty) || g.shore) continue;
      const put = (key, bias = 0) => { const im = bank.get(key); const ox = Math.floor(hash2(tx, ty, 11) * Math.max(1, TILE - im.width + 2)) - 1, oy = Math.floor(hash2(tx, ty, 12) * Math.max(1, TILE - im.height + 2)) - 1; ctx.drawImage(im, lx * TILE + Math.max(-2, ox), ly * TILE + Math.max(-2, oy + bias)); };
      const id = g.biome.id;
      if (id === 'meadow') { if (r < 0.05) put('decal_pebble0'); }
      else if (id === 'badlands') { if (r < 0.06) put('decal_pebble1'); else if (r < 0.09) put('decal_crack'); else if (r < 0.1) put('decal_bones'); }
      else if (id === 'tundra') { if (r < 0.1) put('decal_snowdrift'); else if (r < 0.13) put('decal_pebble2'); }
      else if (id === 'mire') { if (r < 0.04) put('decal_mushring'); else if (r < 0.07) put('decal_pebble2'); else if ((isWater(tx + 1, ty) || isWater(tx - 1, ty) || isWater(tx, ty + 1)) && r < 0.5) put('decal_reeds'); }
      else if (id === 'void') { if (r < 0.06) put('decal_voidrune'); else if (r < 0.1) put('decal_pebble2'); }
    }
  }

  /**
   * v1.3 Deep Color baker: every pixel of the tile is resolved through
   * the biome's multi-step ramp with 4x4 ordered (Bayer) dithering, so
   * shade transitions melt instead of banding. Dirt edges dither into
   * grass; water deepens through a 5-step ramp; foam laps the shores.
   */
  _bakeTileData(data, W, lx, ly, tx, ty) {
    const g = groundAt(tx, ty);
    if (g.caveWall) {
      const ox = lx * TILE, oy = ly * TILE;
      const setP = (x, y, rgb) => { const o = ((oy + y) * W + (ox + x)) * 4; data[o] = rgb[0]; data[o + 1] = rgb[1]; data[o + 2] = rgb[2]; data[o + 3] = 255; };
      const floorBelow = !caveWallAt(tx, ty + 1);
      for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
        const h = hash2(tx * 16 + x, ty * 16 + y, 4243);
        const strata = ((ty * 16 + y) >> 3) % 2;
        let rgb = strata ? [38, 31, 24] : [30, 25, 20];
        if (h > 0.86) rgb = [52, 44, 34];
        if (h < 0.05) rgb = [18, 15, 12];
        if (floorBelow && y >= TILE - 3) rgb = [74, 62, 48]; // lit lip over the floor
        if (floorBelow && y === TILE - 1) rgb = [96, 82, 62];
        setP(x, y, rgb);
      }
      return;
    }
    const ox = lx * TILE, oy = ly * TILE;
    const setP = (x, y, rgb) => { const o = ((oy + y) * W + (ox + x)) * 4; data[o] = rgb[0]; data[o + 1] = rgb[1]; data[o + 2] = rgb[2]; data[o + 3] = 255; };
    const jit = (x, y) => (hash2(tx * 16 + x, ty * 16 + y, 777) - 0.5) * 0.2;
    if (g.water) {
      const foam = RGB('#e8f6ff'), spark = RGB('#bfe9ff');
      const landN = !isWater(tx, ty - 1), landS = !isWater(tx, ty + 1), landE = !isWater(tx + 1, ty), landW = !isWater(tx - 1, ty);
      for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
        let pos = g.depth * 0.94 + (y / TILE) * 0.1 + jit(x, y) * 0.35;
        pos = Math.max(0, Math.min(1, pos));
        let rgb = rampAt(g.biome.waterRamp, pos, ox + x, oy + y);
        if ((landN && y === 0) || (landS && y === TILE - 1) || (landE && x === TILE - 1) || (landW && x === 0)) {
          if (hash2(tx * 16 + x, ty * 16 + y, 313) > 0.25) rgb = foam;
        }
        if (g.sparkle && y === 5 && x >= 3 + (tx % 5) && x < 7 + (tx % 5)) rgb = spark;
        setP(x, y, rgb);
      }
      return;
    }
    const baseRamp = g.shore ? g.biome.shore : g.biome.ground;
    const posBase = Math.max(0, Math.min(1, (g.macro - 0.20) / 0.58));
    const edgeT = Math.max(0, Math.min(1, (g.dirtF - 0.63) / 0.07)); // 0 grass -> 1 dirt across the boundary
    const wS = isWater(tx, ty + 1), wN = isWater(tx, ty - 1), wE = isWater(tx + 1, ty), wW = isWater(tx - 1, ty);
    const foam = RGB('#e8f6ff');
    for (let y = 0; y < TILE; y++) for (let x = 0; x < TILE; x++) {
      const bx = ox + x, by = oy + y;
      let ramp = baseRamp, pos = Math.max(0, Math.min(1, posBase + jit(x, y)));
      if (!g.shore && edgeT > 0 && edgeT < 1) { if (edgeT > BAYER[((by & 3) << 2) | (bx & 3)] / 16) { ramp = g.biome.dirt; pos = Math.max(0, Math.min(1, (g.dirtF - 0.55) / 0.3)); } }
      else if (!g.shore && edgeT >= 1) { ramp = g.biome.dirt; pos = Math.max(0, Math.min(1, (g.dirtF - 0.55) / 0.3 + jit(x, y))); }
      let rgb = rampAt(ramp, pos, bx, by);
      if (g.shore) { // foamy lapping edges toward adjacent water
        const onFoam = (wS && y === TILE - 2 && x >= 2 && x < TILE - 3) || (wN && y === 1 && x >= 3 && x < TILE - 3) || (wE && x === TILE - 2 && y >= 3 && y < TILE - 3) || (wW && x === 1 && y >= 2 && y < TILE - 3);
        if (onFoam && hash2(tx * 16 + x, ty * 16 + y, 414) > 0.2) rgb = foam;
      }
      setP(x, y, rgb);
    }
    // deterministic detail speckles in ramp tones + biome signatures
    const r1 = hash2(tx, ty, 123), r2 = hash2(tx, ty, 456), r3 = hash2(tx, ty, 789);
    const spk = (x, y, rgb) => { if (x >= 0 && x < TILE && y >= 0 && y < TILE) setP(x, y, rgb); };
    const tone = rampAt(baseRamp, Math.max(0, Math.min(1, posBase + 0.18)), 0, 0);
    spk(Math.floor(r1 * 13), Math.floor(r2 * 13), tone); spk(Math.floor(r1 * 13) + 1, Math.floor(r2 * 13), tone);
    if (r3 > 0.5) spk(Math.floor(r2 * 12), Math.floor(r1 * 12), tone);
    if (r1 > 0.82) { const a = RGB(g.biome.accent); spk(Math.floor(r3 * 13), Math.floor(r1 * 13), a); spk(Math.floor(r3 * 13) + 1, Math.floor(r1 * 13), a); }
    if (g.biome.id === 'void' && r2 > 0.9) { const c = RGB('#c792ff'); spk(6, 6, c); spk(7, 6, c); spk(6, 7, c); spk(7, 7, c); }
    if (g.biome.id === 'tundra' && r3 > 0.75) { const c = RGB('#ffffff'); spk(Math.floor(r1 * 12), Math.floor(r3 * 10), c); spk(Math.floor(r1 * 12) + 1, Math.floor(r3 * 10), c); spk(Math.floor(r1 * 12) + 2, Math.floor(r3 * 10), c); }
    if (g.biome.id === 'meadow' && r2 > 0.93) { const c = RGB('#ffd6e8'); spk(Math.floor(r1 * 12), Math.floor(r3 * 12), c); spk(Math.floor(r1 * 12) + 1, Math.floor(r3 * 12), c); }
  }

  /** Mark a node harvested (respawns later) and record the delta. */
  clearAll() {
    for (const [key, chunk] of this.chunks) { if (this.onChunkUnload) this.onChunkUnload(chunk); this.chunks.delete(key); }
  }

  harvestNode(chunk, node, respawnMs = 90000) {
    const delta = this.deltaFor(chunk.key);
    delta.harvested[node.id] = Date.now() + respawnMs;
    chunk.nodes.delete(node.id);
  }
  openChest(chunk, node) {
    const delta = this.deltaFor(chunk.key);
    if (!delta.opened.includes(node.id)) delta.opened.push(node.id);
    chunk.nodes.delete(node.id);
  }

  chunkAtWorld(x, y) {
    const key = chunkKey(Math.floor(x / TILE / CHUNK), Math.floor(y / TILE / CHUNK));
    return this.chunks.get(key) || null;
  }
  nodeAtWorld(x, y, radius) {
    let best = null, bestD = radius;
    for (const chunk of this.chunks.values()) for (const node of chunk.nodes.values()) {
      const d = Math.hypot(node.x - x, node.y - y);
      if (d < bestD) { bestD = d; best = node; }
    }
    return best;
  }
  nodesNear(x, y, radius) {
    const out = [];
    for (const chunk of this.chunks.values()) for (const node of chunk.nodes.values()) {
      if (Math.hypot(node.x - x, node.y - y) <= radius) out.push(node);
    }
    return out;
  }
}
