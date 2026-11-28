/**
 * Procedural Web Audio Engine - zero dependencies, zero audio files.
 * 4-channel chiptune tracker (pulse lead, triangle arp, sub-bass, LFSR
 * noise percussion) whose scale/tempo follows the player's biome and
 * whose percussion intensifies in combat, plus multi-layered stereo
 * Foley SFX through a master compressor + stereo delay bus.
 */

const BIOME_THEMES = {
  meadow:  { root: 50, tempo: 116, scale: [0, 2, 4, 7, 9, 12, 14, 16], wave: 'square' },
  badlands:{ root: 47, tempo: 104, scale: [0, 2, 3, 7, 8, 12, 14, 15], wave: 'square' },
  tundra:  { root: 53, tempo: 92,  scale: [0, 2, 3, 7, 9, 12, 14, 15], wave: 'triangle' },
  mire:    { root: 45, tempo: 100, scale: [0, 3, 5, 7, 10, 12, 15, 17], wave: 'square' },
  void:    { root: 42, tempo: 124, scale: [0, 1, 5, 6, 10, 12, 13, 17], wave: 'sawtooth' },
};

// Owner-supplied music tracks (real MP3s). When a track exists for the
// current scene (biome + day/night), it replaces the procedural
// chiptune; everywhere else the tracker plays. Add a file + a line
// here and that scene gets its own song.
const FILE_TRACKS = {
  meadow_day: 'assets/music/meadow_day.mp3',
};

export class ProceduralAudioEngine {
  constructor() {
    this.ctx = null;
    this.muted = false; this.musicMuted = false; this.sfxMuted = false; this.adMuted = false;
    try {
      this.muted = localStorage.getItem('aetheria_mute_all') === '1';
      this.musicMuted = localStorage.getItem('aetheria_mute_music') === '1';
      this.sfxMuted = localStorage.getItem('aetheria_mute_sfx') === '1';
    } catch { /* storage unavailable */ }
    this.isPlaying = false;
    this.combatIntensity = 0;
    this.step = 0; this.nextNoteTime = 0; this.timerId = null;
    this.theme = BIOME_THEMES.meadow; this.themeName = 'meadow';
    this._seed = 1234567;
  }

  _rand() { // deterministic LCG so melodies are stable per theme
    this._seed = (Math.imul(this._seed, 1103515245) + 12345) & 0x7fffffff;
    return this._seed / 0x7fffffff;
  }

  setBiome(name) {
    if (!BIOME_THEMES[name] || name === this.themeName) return;
    this.themeName = name; this.theme = BIOME_THEMES[name];
    this._seed = 987654 + name.length * 131;
  }

  // "Letters to a Distant Land" — the main title theme (owner-supplied
  // MP3), streamed through the music bus so the music mute/volume
  // controls govern it too. Browsers gate audio behind a gesture, so it
  // starts on the first pointer/key interaction; it LOOPS seamlessly.
  playTitleTheme() {
    try {
      if (!this.titleAudio) {
        const url = (typeof window !== 'undefined' && window.__U) ? window.__U('assets/music/title_theme.mp3') : 'assets/music/title_theme.mp3';
        const el = new Audio();
        el.src = url; el.loop = true; el.preload = 'auto';
        this.titleAudio = el;
        this.titleSrcNode = null;
      }
      // NOTE: no MediaElementSource routing — once an element is routed
      // into WebAudio, a CORS-tainted source (cross-origin preview hosts
      // without CORS headers) is silently muted by the browser. Playing
      // the element directly keeps the theme audible everywhere; the
      // element's own volume follows the music-mute state instead.
      this._syncThemeVolume();
      if (this.titleAudio.paused) { const pr = this.titleAudio.play(); if (pr) pr.catch(() => {}); }
    } catch { /* theme is a garnish, never a blocker */ }
  }
  stopTitleTheme(fadeMs = 600) {
    const el = this.titleAudio;
    if (!el || el.paused) return;
    if (!fadeMs) { el.pause(); return; }
    const t0 = performance.now(), v0 = el.volume;
    const tick = () => {
      const k = Math.min(1, (performance.now() - t0) / fadeMs);
      el.volume = v0 * (1 - k);
      if (k < 1 && !el.paused) requestAnimationFrame(tick);
      else { el.pause(); el.volume = v0; }
    };
    requestAnimationFrame(tick);
  }

  unlock() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.value = -16; this.compressor.knee.value = 18;
      this.compressor.ratio.value = 6; this.compressor.attack.value = 0.004; this.compressor.release.value = 0.15;
      this.masterGain = this.ctx.createGain();
      this.musicGain = this.ctx.createGain();
      this.sfxGain = this.ctx.createGain();
      // stereo slapback delay send for magic / UI sparkle
      this.delay = this.ctx.createDelay(0.6); this.delay.delayTime.value = 0.18;
      this.delayFb = this.ctx.createGain(); this.delayFb.gain.value = 0.28;
      this.delayWet = this.ctx.createGain(); this.delayWet.gain.value = 0.16;
      this.delay.connect(this.delayFb); this.delayFb.connect(this.delay);
      this.delay.connect(this.delayWet); this.delayWet.connect(this.compressor);
      this.musicGain.connect(this.compressor);
      this.sfxGain.connect(this.compressor); this.sfxGain.connect(this.delay);
      this.compressor.connect(this.masterGain); this.masterGain.connect(this.ctx.destination);
      const len = this.ctx.sampleRate;
      this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      this._applyVolumes();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    if (!this.isPlaying) this.startMusic();
  }

  _syncThemeVolume() {
    const v = (this.muted || this.musicMuted || this.adMuted) ? 0 : 0.55;
    if (this.titleAudio) this.titleAudio.volume = v;
    if (this.trackAudio) this.trackAudio.volume = v;
  }

  _applyVolumes() {
    this._syncThemeVolume();
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const off = this.muted || this.adMuted;
    this.masterGain.gain.setTargetAtTime(off ? 0 : 0.8, t, 0.02);
    this.musicGain.gain.setTargetAtTime(this.musicMuted ? 0 : 0.22, t, 0.03);
    this.sfxGain.gain.setTargetAtTime(this.sfxMuted ? 0 : 0.85, t, 0.02);
  }

  setAdMuted(flag) { this.adMuted = Boolean(flag); this._applyVolumes(); }
  toggleMute() { this.muted = !this.muted; try { localStorage.setItem('aetheria_mute_all', this.muted ? '1' : '0'); } catch {} this._applyVolumes(); return this.muted; }
  toggleMusic() { this.musicMuted = !this.musicMuted; try { localStorage.setItem('aetheria_mute_music', this.musicMuted ? '1' : '0'); } catch {} this._applyVolumes(); return this.musicMuted; }
  toggleSFX() { this.sfxMuted = !this.sfxMuted; try { localStorage.setItem('aetheria_mute_sfx', this.sfxMuted ? '1' : '0'); } catch {} this._applyVolumes(); return this.sfxMuted; }
  suspend() { if (this.ctx && this.ctx.state === 'running') this.ctx.suspend(); }
  resume() { if (this.ctx && this.ctx.state === 'suspended' && !this.adMuted) this.ctx.resume(); }

  startMusic() {
    if (!this.ctx || this.isPlaying) return;
    this.isPlaying = true;
    this.nextNoteTime = this.ctx.currentTime + 0.06;
    this.timerId = setInterval(() => this._scheduler(), 25);
  }

  _freq(midi) { return 440 * Math.pow(2, (midi - 69) / 12); }

  // Called by the game whenever biome or day/night may have changed.
  setScene(biome, isNight) {
    const key = biome + (isNight ? '_night' : '_day');
    if (key === this._sceneKey) return;
    this._sceneKey = key;
    const url = FILE_TRACKS[key];
    if (url) this._startFileTrack(key, url);
    else this._stopFileTrack();
  }
  _startFileTrack(key, url) {
    try {
      if (!this.trackAudio) {
        this.trackAudio = new Audio();
        this.trackAudio.loop = true; this.trackAudio.preload = 'auto';
      }
      const full = (typeof window !== 'undefined' && window.__U) ? window.__U(url) : url;
      if (this.trackKey !== key) { this.trackAudio.src = full; this.trackKey = key; }
      this.fileTrackActive = true;
      this._syncThemeVolume();
      if (this.trackAudio.paused) { const pr = this.trackAudio.play(); if (pr) pr.catch(() => {}); }
    } catch { this.fileTrackActive = false; }
  }
  _stopFileTrack() {
    this.fileTrackActive = false;
    if (this.trackAudio && !this.trackAudio.paused) this.trackAudio.pause();
  }

  _scheduler() {
    if (!this.ctx || this.ctx.state !== 'running') return;
    if (this.fileTrackActive) { this.nextNoteTime = this.ctx.currentTime + 0.06; return; }
    const spb = 60 / this.theme.tempo / 4;
    while (this.nextNoteTime < this.ctx.currentTime + 0.12) {
      this._scheduleStep(this.step, this.nextNoteTime, spb);
      this.nextNoteTime += spb;
      this.step = (this.step + 1) % 64;
    }
  }

  _noteFor(step, salt) {
    const s = this.theme.scale;
    const idx = Math.abs(Math.sin((step + salt * 7) * 12.9898) * 43758.5453) % 1;
    return this.theme.root + 24 + s[Math.floor(idx * s.length) % s.length];
  }

  _scheduleStep(step, time, dur) {
    const bar = Math.floor(step / 16) % 4;
    const chordRoots = [0, -4, 3, -2];
    const chord = chordRoots[bar];
    // Ch 1 lead: sparse motif on 8ths
    if (step % 2 === 0 && (step * 7 + bar * 3) % 5 !== 0) {
      const m = this._noteFor(step >> 1, 1) + chord;
      this._tone(this._freq(m), this.theme.wave, time, dur * 1.7, 0.13, this.musicGain);
    }
    // Ch 2 arp: 16th chord tones
    const arpNotes = [0, 4, 7, 12];
    const am = this.theme.root + 12 + chord + arpNotes[step % 4] + (bar === 3 && step % 8 >= 4 ? 3 : 0);
    this._tone(this._freq(am), 'triangle', time, dur * 0.8, 0.08, this.musicGain);
    // Ch 3 sub-bass on 8ths
    if (step % 4 === 0 || step % 8 === 7) {
      const bm = this.theme.root + chord + (step % 16 === 14 ? 7 : 0);
      this._tone(this._freq(bm), 'sawtooth', time, dur * 1.8, 0.13, this.musicGain, 300);
    }
    // Ch 4 percussion: kick always, snare/hats scale with combat
    if (step % 8 === 0) this._kick(time, 0.20 + this.combatIntensity * 0.12);
    if (step % 16 === 8 && this.combatIntensity > 0.12) this._noise(time, 0.09, 1500, 0.15 * this.combatIntensity, this.musicGain);
    if (step % 2 === 1 && this.combatIntensity > 0.4) this._noise(time, 0.03, 6800, 0.07 * this.combatIntensity, this.musicGain);
    if (step % 4 === 2) this._noise(time, 0.025, 8000, 0.03, this.musicGain);
  }

  _tone(freq, type, start, duration, peak, dest, filterFreq = 0) {
    const o = this.ctx.createOscillator(); const g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, start);
    g.gain.setValueAtTime(0.0001, start);
    g.gain.linearRampToValueAtTime(peak, start + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    if (filterFreq > 0) { const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = filterFreq; o.connect(f); f.connect(g); }
    else o.connect(g);
    g.connect(dest); o.start(start); o.stop(start + duration + 0.02);
  }

  _kick(time, peak) {
    const o = this.ctx.createOscillator(); const g = this.ctx.createGain();
    o.type = 'sine';
    o.frequency.setValueAtTime(135, time);
    o.frequency.exponentialRampToValueAtTime(38, time + 0.11);
    g.gain.setValueAtTime(peak, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + 0.13);
    o.connect(g); g.connect(this.musicGain); o.start(time); o.stop(time + 0.14);
  }

  _noise(time, duration, freq, peak, dest, sweepTo = 0) {
    if (!this.noiseBuffer) return;
    const src = this.ctx.createBufferSource(); src.buffer = this.noiseBuffer;
    src.playbackRate.value = 0.9 + Math.random() * 0.2;
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.3;
    f.frequency.setValueAtTime(freq, time);
    if (sweepTo > 0) f.frequency.exponentialRampToValueAtTime(sweepTo, time + duration);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(peak, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + duration);
    src.connect(f); f.connect(g); g.connect(dest);
    src.start(time); src.stop(time + duration + 0.01);
  }

  /** Layered stereo Foley. pan: -1 (left) .. 1 (right) by screen position. */
  playSFX(type, pan = 0) {
    if (!this.ctx || this.muted || this.adMuted || this.sfxMuted || this.ctx.state !== 'running') return;
    const now = this.ctx.currentTime;
    const j = 0.93 + Math.random() * 0.14;
    const panner = this.ctx.createStereoPanner();
    panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), now);
    panner.connect(this.sfxGain);
    const T = (fr, ty, dl, dur, pk, ff) => this._tone(fr * j, ty, now + dl, dur, pk, panner, ff || 0);
    switch (type) {
      case 'slash': this._noise(now, 0.11, 1300 * j, 0.26, panner, 300); T(170, 'triangle', 0, 0.09, 0.2); break;
      case 'dash': this._noise(now, 0.16, 700 * j, 0.2, panner, 1900); break;
      case 'hurt': T(220, 'square', 0, 0.12, 0.2, 700); this._noise(now, 0.08, 500, 0.16, panner); break;
      case 'mine': T(105, 'sine', 0, 0.1, 0.3); T(1520, 'sine', 0.01, 0.13, 0.16); T(2290, 'sine', 0.02, 0.1, 0.11); break;
      case 'chop': this._noise(now, 0.08, 460 * j, 0.32, panner); T(130, 'square', 0, 0.07, 0.15, 420); break;
      case 'break': this._noise(now, 0.22, 300 * j, 0.34, panner, 90); T(80, 'sine', 0, 0.18, 0.3); break;
      case 'crit': T(640, 'sawtooth', 0, 0.16, 0.24); this._noise(now, 0.15, 2500, 0.26, panner); T(1280, 'square', 0.02, 0.1, 0.12); break;
      case 'lightning': T(920, 'sawtooth', 0, 0.14, 0.2); this._noise(now, 0.18, 3200, 0.3, panner, 400); break;
      case 'meteor': this._noise(now, 0.4, 2400, 0.2, panner, 120); T(60, 'sine', 0.22, 0.3, 0.36); break;
      case 'pickup': T(587, 'sine', 0, 0.08, 0.16); T(880, 'sine', 0.045, 0.11, 0.16); break;
      case 'coin': T(988, 'square', 0, 0.07, 0.14); T(1319, 'square', 0.06, 0.14, 0.14); break;
      case 'levelup': [523, 659, 784, 1047].forEach((n, i) => T(n, 'square', i * 0.07, 0.22, 0.18)); break;
      case 'craft': T(392, 'square', 0, 0.09, 0.16); T(587, 'square', 0.08, 0.16, 0.16); this._noise(now, 0.05, 2000, 0.1, panner); break;
      case 'place': T(140, 'sine', 0, 0.09, 0.28); this._noise(now, 0.05, 800, 0.14, panner); break;
      case 'fish': this._noise(now, 0.2, 900, 0.2, panner, 300); T(740, 'sine', 0.05, 0.12, 0.14); break;
      case 'splash': this._noise(now, 0.28, 600, 0.24, panner, 1600); break;
      case 'potion': T(520, 'sine', 0, 0.1, 0.16); T(780, 'sine', 0.07, 0.14, 0.16); break;
      case 'turret': T(840, 'square', 0, 0.07, 0.13, 1600); break;
      case 'boss': T(98, 'sawtooth', 0, 0.5, 0.3, 240); T(147, 'sawtooth', 0.08, 0.5, 0.24, 240); this._noise(now, 0.4, 240, 0.2, panner); break;
      case 'ui': T(660, 'square', 0, 0.05, 0.1); break;
      case 'error': T(180, 'square', 0, 0.12, 0.16, 500); break;
      case 'ascend': [392, 523, 659, 784, 1047, 1319].forEach((n, i) => T(n, 'triangle', i * 0.09, 0.34, 0.18)); break;
      default: T(440, 'square', 0, 0.06, 0.1);
    }
  }
}
