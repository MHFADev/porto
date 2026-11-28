/**
 * Animated pixel-art title scene, drawn procedurally at 320x180 and scaled
 * up with nearest-neighbour: a twilight sky with twinkling stars and a big
 * moon, three parallax mountain ridges, a swaying forest, a cliff-top oak,
 * a glowing waystone, a campfire and the hero looking out over the wilds.
 * Runs only while the title screen is visible.
 */
const W = 320, H = 180;
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const hash = (x, s = 0) => { let h = Math.imul(x * 374761393 + s * 668265263, 1274126177); h = (h ^ (h >>> 13)) >>> 0; return (h % 100000) / 100000; };
function vnoise1(x, s) { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hash(i, s) * (1 - u) + hash(i + 1, s) * u; }

export class TitleScene {
  constructor(canvas, sprites) {
    this.cv = canvas; this.sprites = sprites;
    canvas.width = W; canvas.height = H;
    this.g = canvas.getContext('2d'); this.g.imageSmoothingEnabled = false;
    this.t = 0; this.running = false; this.last = 0;
    this._pre();
  }

  _pre() {
    // static layers are baked once; only stars, clouds, fireflies and the actors animate
    const mk = () => { const c = document.createElement('canvas'); c.width = W; c.height = H; return c; };
    this.sky = mk(); this.far = mk(); this.mid = mk(); this.near = mk(); this.fore = mk();
    // sky: dithered dusk gradient
    const sg = this.sky.getContext('2d'), sd = sg.createImageData(W, H);
    const stops = ['#0e0a2a', '#241552', '#4a2478', '#8a3a8a', '#d4577a', '#ff8f6a', '#ffc98a'].map(hex);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const t = Math.min(0.999, Math.max(0, (y / (H * 0.78)))) * (stops.length - 1);
      const k = Math.floor(t), f = t - k, thr = BAYER[((y & 3) << 2) | (x & 3)] / 16;
      const c = stops[Math.min(stops.length - 1, k + (f > thr ? 1 : 0))];
      const o = (y * W + x) * 4; sd.data[o] = c[0]; sd.data[o + 1] = c[1]; sd.data[o + 2] = c[2]; sd.data[o + 3] = 255;
    }
    sg.putImageData(sd, 0, 0);
    // moon
    sg.fillStyle = '#fff3d6'; sg.beginPath(); sg.arc(238, 40, 17, 0, 6.29); sg.fill();
    sg.fillStyle = '#ffe6b0'; sg.beginPath(); sg.arc(244, 46, 12, 0, 6.29); sg.fill();
    sg.fillStyle = '#f2cf96';
    for (const [x, y, r] of [[232, 34, 3], [246, 48, 4], [240, 30, 2], [250, 40, 2]]) { sg.beginPath(); sg.arc(x, y, r, 0, 6.29); sg.fill(); }
    // ridge layers
    const ridge = (cv, base, amp, freq, seed, col, rim) => {
      const g = cv.getContext('2d');
      for (let x = 0; x < W; x++) {
        const h = base - (vnoise1(x * freq, seed) * amp + vnoise1(x * freq * 2.7, seed + 9) * amp * 0.35);
        const y0 = Math.round(h);
        g.fillStyle = col; g.fillRect(x, y0, 1, H - y0);
        g.fillStyle = rim; g.fillRect(x, y0, 1, 1);
        if (((x >> 1) + y0) % 3 === 0) { g.fillStyle = rim; g.globalAlpha = 0.45; g.fillRect(x, y0 + 1, 1, 1); g.globalAlpha = 1; }
      }
    };
    ridge(this.far, 112, 54, 0.012, 3, '#3a2468', '#7a4a9a');
    ridge(this.mid, 126, 40, 0.018, 8, '#2a1a52', '#5a3a82');
    ridge(this.near, 142, 30, 0.026, 15, '#1a1238', '#3d2a66');
    // snow caps on the far range
    const fg = this.far.getContext('2d');
    for (let x = 0; x < W; x++) {
      const h = 112 - (vnoise1(x * 0.012, 3) * 54 + vnoise1(x * 0.012 * 2.7, 12) * 54 * 0.35);
      if (h < 76) { fg.fillStyle = '#ffd6e4'; fg.fillRect(x, Math.round(h), 1, 2); fg.fillStyle = '#ff9ab8'; fg.fillRect(x, Math.round(h) + 2, 1, 1); }
    }
    // pine silhouettes along the near ridge
    const ng = this.near.getContext('2d');
    for (let x = 4; x < W; x += 5 + Math.floor(hash(x, 4) * 5)) {
      const h = 142 - (vnoise1(x * 0.026, 15) * 30 + vnoise1(x * 0.026 * 2.7, 24) * 30 * 0.35), th = 12 + hash(x, 5) * 12;
      ng.fillStyle = '#120b28';
      for (let i = 0; i < th; i++) { const w = Math.max(1, Math.round((i / th) * 5)); ng.fillRect(x - w + 1, Math.round(h - th + i), w * 2 - 1, 1); }
    }
    // foreground cliff
    const fo = this.fore.getContext('2d');
    for (let x = 0; x < W; x++) {
      const y0 = Math.round(150 + Math.sin(x * 0.03) * 3 + (x < 150 ? (150 - x) * 0.12 : (x - 150) * 0.1) - (x > 170 && x < 270 ? 8 : 0));
      fo.fillStyle = '#1c1a2e'; fo.fillRect(x, y0, 1, H - y0);
      fo.fillStyle = '#3d7a46'; fo.fillRect(x, y0, 1, 3); fo.fillStyle = '#5fa85a'; fo.fillRect(x, y0, 1, 1);
      if (hash(x, 7) > 0.8) { fo.fillStyle = '#8bd06a'; fo.fillRect(x, y0 - 1, 1, 1); }
      for (let y = y0 + 3; y < H; y += 1) if (hash(x * 131 + y, 9) > 0.93) { fo.fillStyle = '#2a2640'; fo.fillRect(x, y, 1, 1); }
    }
    this.groundY = (x) => Math.round(150 + Math.sin(x * 0.03) * 3 + (x < 150 ? (150 - x) * 0.12 : (x - 150) * 0.1) - (x > 170 && x < 270 ? 8 : 0));
    this.stars = Array.from({ length: 70 }, (_, i) => ({ x: Math.floor(hash(i, 1) * W), y: Math.floor(hash(i, 2) * 78), ph: hash(i, 3) * 6.28, big: hash(i, 4) > 0.86 }));
    this.flies = Array.from({ length: 22 }, (_, i) => ({ x: hash(i, 11) * W, y: 110 + hash(i, 12) * 60, ph: hash(i, 13) * 6.28, sp: 0.4 + hash(i, 14) }));
    this.clouds = Array.from({ length: 5 }, (_, i) => ({ x: hash(i, 21) * W, y: 18 + hash(i, 22) * 60, w: 28 + hash(i, 23) * 40, sp: 2 + hash(i, 24) * 3 }));
  }

  start() { if (this.running) return; this.running = true; this.last = performance.now(); const loop = (now) => { if (!this.running) return; const dt = Math.min(0.05, (now - this.last) / 1000); this.last = now; this.t += dt; this.draw(); setTimeout(() => requestAnimationFrame(loop), 38); }; requestAnimationFrame(loop); }
  stop() { this.running = false; }

  draw() {
    const g = this.g, t = this.t, sp = this.sprites;
    g.globalAlpha = 1;
    g.drawImage(this.sky, 0, 0);
    // twinkling stars
    for (const s of this.stars) {
      const a = 0.35 + 0.65 * Math.max(0, Math.sin(t * 1.6 + s.ph));
      g.globalAlpha = a; g.fillStyle = '#ffffff'; g.fillRect(s.x, s.y, 1, 1);
      if (s.big && a > 0.8) { g.fillRect(s.x - 1, s.y, 3, 1); g.fillRect(s.x, s.y - 1, 1, 3); }
    }
    g.globalAlpha = 1;
    // drifting pixel clouds
    for (const c of this.clouds) {
      const x = ((c.x + t * c.sp) % (W + 80)) - 40;
      for (let i = 0; i < 4; i++) { const w = c.w * (0.5 + 0.5 * Math.sin(i * 1.7 + c.y)); g.fillStyle = i < 2 ? 'rgba(255,160,150,0.35)' : 'rgba(255,205,170,0.3)'; g.fillRect(Math.round(x + i * 5), Math.round(c.y + i * 2), Math.round(w), 2); }
    }
    g.drawImage(this.far, 0, Math.round(Math.sin(t * 0.2) * 0.4));
    g.drawImage(this.mid, 0, 0);
    // distant mist band
    for (let y = 120; y < 150; y++) { g.globalAlpha = 0.06 + (y - 120) * 0.003; g.fillStyle = '#c9a0e8'; g.fillRect(0, y, W, 1); }
    g.globalAlpha = 1;
    g.drawImage(this.near, 0, 0);
    g.drawImage(this.fore, 0, 0);
    // set pieces from the atlas
    const put = (key, cx, baseY, flip) => { const im = sp.get(key, { flip }); g.drawImage(im, Math.round(cx - im.width / 2), Math.round(baseY - im.height)); };
    put(sp.variant('oak0', t, 1), 262, this.groundY(262) + 4);
    put(sp.variant('snowpine0', t, 2), 30, this.groundY(30) + 5);
    put(sp.variant('waystone0', t, 0), 205, this.groundY(205) + 5);
    put(sp.variant('campfire0', t, 3), 110, this.groundY(110) + 5);
    put('bush0', 140, this.groundY(140) + 3); put('starflower0', 190, this.groundY(190) + 2); put('rock0', 60, this.groundY(60) + 3);
    // campfire glow
    g.globalCompositeOperation = 'lighter'; g.fillStyle = 'rgba(255,140,60,0.10)'; g.beginPath(); g.arc(110, this.groundY(110) - 4, 26 + Math.sin(t * 9) * 1.5, 0, 6.29); g.fill(); g.globalCompositeOperation = 'source-over';
    // the hero, watching the horizon (idles next to the fire)
    put(sp.frameKey('player', 'idle', t), 128, this.groundY(128) + 6, false);
    // fireflies
    for (const f of this.flies) {
      const x = (f.x + Math.sin(t * f.sp + f.ph) * 14 + t * 2 * f.sp) % W, y = f.y + Math.sin(t * f.sp * 1.3 + f.ph) * 6;
      const a = 0.3 + 0.7 * Math.max(0, Math.sin(t * 2.4 + f.ph));
      g.globalAlpha = a; g.fillStyle = '#d8ff8a'; g.fillRect(Math.round(x), Math.round(y), 1, 1);
      g.globalAlpha = a * 0.35; g.fillRect(Math.round(x) - 1, Math.round(y), 3, 1); g.fillRect(Math.round(x), Math.round(y) - 1, 1, 3);
    }
    g.globalAlpha = 1;
    // sparks rising from the fire
    for (let i = 0; i < 6; i++) { const ph = (t * 0.7 + i / 6) % 1, x = 110 + Math.sin(i * 3 + t) * 4 * ph, y = this.groundY(110) - 8 - ph * 38; g.globalAlpha = 1 - ph; g.fillStyle = i % 2 ? '#ffd24d' : '#ff8a3a'; g.fillRect(Math.round(x), Math.round(y), 1, 1); }
    g.globalAlpha = 1;
  }
}
