/**
 * Sprite bank (v2.0 "NeoPixel")
 * Loads the generated sprite atlas (assets/neo/atlas.png, built by
 * tools/neo/build.mjs) and slices every sprite into its own crisp canvas:
 * a normal variant, a white hit-flash silhouette, a crimson silhouette and
 * horizontally flipped copies of each. Everything is drawn 1:1 on the pixel
 * grid - no smoothing, no scaling - so all art shares one pixel size.
 */
import { ATLAS_SRC, SPRITE_RECTS, ANIMS, VARIANTS, SWAY } from './neoManifest.js';
import { ANIM_ATLAS_SRC, EXTRA_RECTS, EXTRA_ANIMS, EXTRA_VARIANTS, SWAY_ANIM } from './animManifest.js';

export class SpriteBank {
  constructor() {
    this.cache = new Map();
    this.anims = { ...ANIMS, ...EXTRA_ANIMS };
    this.variants = { ...VARIANTS, ...EXTRA_VARIANTS };
    this.atlas = null;
    this.animAtlas = null;
  }

  /** Fetch both atlas images. Must resolve before bakeAll(). */
  load() {
    const loadImg = (src) => new Promise((resolve, reject) => {
      const im = new Image();
      im.onload = () => resolve(im);
      im.onerror = () => reject(new Error('sprite atlas failed to load: ' + src));
      im.src = src;
    });
    return Promise.all([loadImg(ATLAS_SRC), loadImg(ANIM_ATLAS_SRC)]).then(([a, b]) => {
      this.atlas = a; this.animAtlas = b;
      return a;
    });
  }

  bakeAll() {
    for (const key of Object.keys(SPRITE_RECTS)) this.bake(key);
    for (const key of Object.keys(EXTRA_RECTS)) this.bake(key);
    return this.cache.size;
  }

  _slice(key) {
    const r = SPRITE_RECTS[key] || EXTRA_RECTS[key];
    if (!r) return null;
    const src = r[4] === 1 ? this.animAtlas : this.atlas;
    if (!src) return null;
    const c = document.createElement('canvas');
    c.width = r[2]; c.height = r[3];
    const g = c.getContext('2d');
    g.imageSmoothingEnabled = false;
    g.drawImage(src, r[0], r[1], r[2], r[3], 0, 0, r[2], r[3]);
    return c;
  }

  bake(key) {
    const base = this._slice(key);
    if (!base) return null;
    const flip = (src) => {
      const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
      const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
      g.translate(src.width, 0); g.scale(-1, 1); g.drawImage(src, 0, 0);
      return c;
    };
    const solid = (src, color) => {
      const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
      const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
      g.drawImage(src, 0, 0);
      g.globalCompositeOperation = 'source-in';
      g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
      return c;
    };
    const entry = { normal: base, w: base.width, h: base.height };
    entry.flash = solid(base, '#ffffff');
    entry.crimson = solid(base, '#ff3b5c');
    entry.normalF = flip(base); entry.flashF = flip(entry.flash); entry.crimsonF = flip(entry.crimson);
    this.cache.set(key, entry);
    return entry;
  }

  entry(key) { return this.cache.get(key) || null; }
  has(key) { return key in SPRITE_RECTS || key in EXTRA_RECTS; }

  /** Returns the canvas for a sprite key. opts: {flash, crimson, flip} */
  get(key, opts = {}) {
    let entry = this.cache.get(key);
    if (!entry) entry = this.bake(key);
    if (!entry) entry = this.cache.get('icon_generic') || this.bake('icon_generic');
    if (opts.flash) return opts.flip ? entry.flashF : entry.flash;
    if (opts.crimson) return opts.flip ? entry.crimsonF : entry.crimson;
    return opts.flip ? entry.normalF : entry.normal;
  }

  size(key) {
    const entry = this.cache.get(key) || this.bake(key);
    return entry ? { w: entry.w, h: entry.h } : { w: 16, h: 16 };
  }

  /**
   * Resolve a world-sprite key to the frame that should be on screen now:
   * trees sway through their lean frames, machines/fires cycle their flames.
   */
  variant(key, time = 0, seed = 0) {
    const sw = SWAY[key] || SWAY_ANIM[key];
    if (sw) { const s = Math.sin(time * 1.25 + seed); return sw[s < -0.35 ? 0 : s > 0.35 ? 2 : 1]; }
    const v = this.variants[key];
    if (v) return v[Math.floor(time * 6 + seed) % v.length & 0x7fffffff];
    return key;
  }

  /** Animated frame canvas for an entity kind + animation state. */
  frameKey(kind, state, timeSec) {
    const seqs = this.anims[kind];
    if (!seqs) return kind + '0';
    const seq = seqs[state] || seqs.idle || Object.values(seqs)[0];
    const fps = state === 'run' ? (kind === 'player' ? 12 : 8) : state === 'attack' ? 14 : 5;
    return seq[Math.floor(Math.max(0, timeSec) * fps) % seq.length];
  }
  frameInfo(kind, state, timeSec, opts = {}) {
    const key = this.frameKey(kind, state, timeSec);
    return { img: this.get(key, opts), entry: this.entry(key) || this.bake(key), key };
  }
  frame(kind, state, timeSec, opts = {}) { return this.get(this.frameKey(kind, state, timeSec), opts); }
  frameSize(kind) {
    const seqs = this.anims[kind];
    if (!seqs) return this.size(kind + '0');
    return this.size((seqs.idle || Object.values(seqs)[0])[0]);
  }
}
