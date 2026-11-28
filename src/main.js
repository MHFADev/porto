/**
 * AETHERIA PIXELS: ENDLESS WILDS
 * Main orchestration: boot + CrazyGames lifecycle, fixed-timestep loop
 * with hit-stop, input (keyboard / mouse / touch), player actions
 * (move, dash, melee, gather, fish, build, interact), day/night +
 * weather, night ambushes & world boss, shrine trials, merchant,
 * autosave + export/import.
 */
import { CrazyGamesBridge } from './sdk.js';
import { SpriteBank } from './art/pixelBaker.js';
import { ProceduralAudioEngine } from './audio.js';
import { TILE, biomeAt, isWater, NODE_TYPES, setDepth, isDepth, depthInfo, caveWallAt, altitudeAt } from './world/generator.js';
import { caveEntranceNear, caveSolidAt } from './world/caves.js';
import { villageSolidAt, villageWaystone, villageWaystoneNear } from './world/villages.js';
import { ChunkManager } from './world/chunkManager.js';
import { Skills, Ascension, worldRankName } from './systems/skills.js';
import { Inventory, createGear, createBlade, discountedCost } from './systems/inventory.js';
import { Combat } from './systems/combat.js';
import { Critters } from './systems/critters.js';
import { Villagers } from './systems/villagers.js';
import { Traders, TRADER_TYPES } from './systems/traders.js';
import { Guardians } from './systems/guardians.js';
import { BuildingSystem } from './systems/building.js';
import { BountyBoard } from './systems/bounties.js';
import { Abilities, ABILITY_DEFS, ABILITY_BY_ID } from './systems/abilities.js';
import { Renderer, VFX } from './render/renderer.js';
import { HUD } from './ui/hud.js';
import { TitleScene } from './ui/titleScene.js';
import { t, applyStaticTranslations } from './i18n.js';
import { ITEMS, RECIPES, BUILD_DEFS, SHOP_STOCK, SELL_PRICES, TRADER_PRICES, PRICE_CUR, GEAR_BASES, ELEMENTS, BLADES, BLADE_BY_ID, gearIconFor } from './data/items.js';

const $ = (id) => document.getElementById(id);
const SAVE_KEY = 'aetheria_save_v1';
const DAY_LEN = 240;
const SPAWN = { x: 8 * TILE + 8, y: 8 * TILE + 8 };
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rand = (a, b) => a + Math.random() * (b - a);

class Game {
  constructor() {
    this.canvas = $('game-canvas');
    this.sprites = new SpriteBank();
    this.audio = new ProceduralAudioEngine();
    this.vfx = new VFX();
    this.renderer = new Renderer(this.canvas, this.sprites);
    this.skills = new Skills();
    this.ascension = new Ascension();
    this.inventory = new Inventory();
    this.chunks = new ChunkManager();
    this.stats = { kills: 0, mined: 0, chopped: 0, fished: 0, chests: 0, crafted: 0, placed: 0 };
    this.bounties = new BountyBoard();
    this.abilities = new Abilities();
    this.abilities.onLevelUp = (def, level) => { this.hud.toast(`${def.name} Lv ${level}! Stronger and faster.`, 'good'); this.audio.playSFX('levelup', 0); };
    this.pendingMeteors = [];
    this.player = {
      x: SPAWN.x, y: SPAWN.y, hp: 100, maxHp: 100, gold: 0, gems: 0, dust: 0, rep: 0,
      moving: false, faceLeft: false, aimX: 1, aimY: 0, atkT: 0, atkCd: 0, hurtT: 0, invulnT: 0,
      dashT: 0, dashCd: 0, dashDirX: 1, dashDirY: 0, buffs: {}, surgeUntil: 0, poisonT: 0, poisonTick: 0,
    };
    this.prevPlayer = { x: this.player.x, y: this.player.y };
    this.prevMerchant = { x: this.merchant?.x || SPAWN.x, y: this.merchant?.y || SPAWN.y };
    this.time = 0; this.timeOfDay = 30; // start mid-morning
    this.weather = 'clear'; this.weatherLabel = ''; this.weatherT = 40;
    this.currentBiome = null; this.discovered = new Set();
    this.paused = true; this.started = false; this.dead = false;
    this.panelOpen = false; this.hitStopT = 0; this.ambushNight = -1; this.bossNight = -1;
    this.buildSelection = null; this.mouse = { x: 0, y: 0, worldX: 0, worldY: 0, active: false, down: false };
    this.keys = new Set();
    this.fishing = null; this.trial = null; this.lastForgedUid = null;
    this.merchant = { x: SPAWN.x + 46, y: SPAWN.y + 20, wx: SPAWN.x + 46, wy: SPAWN.y + 20, wanderT: 0, sprite: 'trader0', type: 'general', def: TRADER_TYPES.general };
    this.ripples = [];
    for (let i = 0; i < 6; i++) this.ripples.push({ x: 0, y: 0, ph: Math.random() * 9, t: Math.random() * 4 });

    this.combat = new Combat({
      worldTier: () => this.ascension.worldTier,
      vfx: this.vfx, audio: this.audio,
      onKill: (e) => this.onKill(e),
      onPlayerDamaged: (dmg, fromX, meta) => this.damagePlayer(dmg, fromX, meta),
      onOrbPickup: (o) => this.onOrbPickup(o),
      onPlayerHitEnemy: (e, dmg) => this.onHitProcs(e, dmg),
      npcTargets: () => this.villagers.list,
      isNight: () => this.isNight(),
      onNpcDamaged: (v, dmg, src) => this.onVillagerHurt(v, dmg, src),
    });
    this.critters = new Critters();
    this.villagers = new Villagers();
    this.traders = new Traders();
    this.guardians = new Guardians();
    this.villagesFound = new Set();
    this.caveReturn = null;
    this.setPoint = null;
    this.buildings = new BuildingSystem({
      inventory: this.inventory, chunks: this.chunks, combat: this.combat,
      vfx: this.vfx, audio: this.audio, skills: this.skills,
      toast: (m) => this.hud && this.hud.toast(m),
      onMachineDeposit: (item, n) => this.vfx.text(this.player.x, this.player.y - 26, `Machine: +${n} ${ITEMS[item].name}`, '#9fd8ff'),
    });
    this.chunks.onChunkLoad = (chunk) => this.combat.spawnFromChunk(chunk);
    this.chunks.onChunkUnload = (chunk) => this.combat.releaseChunk(chunk.key);
    this.skills.onLevelUp = (id, level) => {
      this.audio.playSFX('levelup', 0);
      this.hud.toast(`${id.toUpperCase()} mastery Lv ${level}!`, 'good');
      this.vfx.text(this.player.x, this.player.y - 30, 'LEVEL UP!', '#7ee081');
      if ([10, 25, 50].includes(level)) this.bridge.happytime();
    };
    this.bridge = new CrazyGamesBridge({
      onPause: () => { this.adPaused = true; },
      onResume: () => { this.adPaused = false; },
      onMuteAudio: () => this.audio.setAdMuted(true),
      onRestoreAudio: () => this.audio.setAdMuted(false),
    });
    this.hud = new HUD({
      sprites: this.sprites,
      state: () => this.hudState(),
      sfx: (t) => this.audio.playSFX(t, 0),
      onPanelOpen: () => { this.panelOpen = true; this.bridge.gameplayStop(); },
      onPanelClose: () => { this.panelOpen = false; if (this.started && !this.dead) this.bridge.gameplayStart(); },
      actions: {
        useItem: (id) => this.useItem(id),
        selectSlot: (i) => this.selectHotbar(i),
        equipGear: (uid) => { if (this.inventory.equip(uid)) { this.audio.playSFX('ui', 0); this.recalcMaxHp(); } },
        repairGear: (uid) => this.repairGear(uid),
        sellGear: (uid) => { const g = this.inventory.sellGear(uid); if (g) { this.player.gold += g; this.audio.playSFX('coin', 0); this.hud.toast(`Sold for ${g} gold`, 'gold'); this.recalcMaxHp(); } },
        craft: (id) => this.craftRecipe(id),
        craftGear: (kind, tier) => this.forgeGear(kind, tier),
        selectBuild: (t) => { this.buildSelection = t === '__remove' ? '__remove' : t; this.hud.toast(t === '__remove' ? 'Remove mode: click a building' : `Placing: ${BUILD_DEFS[t].name} - click a tile`); },
        acceptBounty: (uid) => { const b = this.bounties.accept(uid, this.stats); if (b) { this.audio.playSFX('ui', 0); this.hud.toast('Contract accepted: ' + b.label); } },
        claimBounty: (uid) => { const r = this.bounties.claim(uid, this.stats); if (r) { this.player.gold += r.gold; this.player.gems += r.gems; this.player.rep += r.rep; this.audio.playSFX('coin', 0); this.hud.toast(`Bounty claimed: +${r.gold} gold`, 'gold'); if (!this.bounties.offered.length) this.bounties.rollOffers(Math.random, 3); } },
        rerollBounties: () => { this.bounties.rollOffers(Math.random, 3); this.audio.playSFX('ui', 0); },
        shopBuy: (i) => this.shopBuy(i),
        shopSell: (id) => this.shopSell(id),
        chestTake: (id) => { const chest = this.hud.special && this.hud.special.data; if (chest && chest.storage && chest.storage[id]) { const n = chest.storage[id], accepted = this.inventory.add(id, n); chest.storage[id] -= accepted; if (!chest.storage[id]) delete chest.storage[id]; if (accepted) this.audio.playSFX('pickup', 0); if (accepted < n) this.hud.toast('Bag full — chest still holds the rest.'); } },
        travelTo: (id) => this.travelTo(id),
        setPoint: (key) => this.setSpawnPoint(key),
        castAbility: (id) => this.castAbility(id),
        upgradeAbility: (id, node) => { if (this.abilities.upgrade(id, node, this.player)) { this.audio.playSFX('levelup', 0); this.hud.toast('Constellation node lit!', 'good'); this.saveGame(); } else { this.hud.toast('Need more Dust or unlock the previous node.'); } },
        infuse: (el) => this.infuseWeapon(el),
        forgeBlade: (id) => this.forgeBlade(id),
        ascend: () => this.doAscend(),
        buyStar: (id) => { if (this.ascension.buyNode(id)) { this.audio.playSFX('levelup', 0); this.recalcMaxHp(); this.hud.toast('Constellation node lit!', 'good'); } },
        rewarded: (kind) => this.rewarded(kind),
        touchAction: (a) => {
          if (a === 'dash') this.tryDash();
          else if (a === 'interact') { if (this.fishing) this.fishingCatch(); else this.interact(); }
          else if (a === 'fish') { if (this.fishing) this.stopFishing(); else this.startFishing(); }
          else if (a === 'bag') this.hud.togglePanel('bag');
        },
      },
    });
    this._bindInput();
    this._bindChrome();
  }

  hudState() {
    return {
      player: this.player, skills: this.skills, ascension: this.ascension, inventory: this.inventory,
      bounties: this.bounties, buildings: this.buildings, stats: this.stats,
      timeOfDay: this.timeOfDay, time: this.time, weatherLabel: this.weatherLabel,
      boss: (this.combat.boss && Math.hypot(this.combat.boss.x - this.player.x, this.combat.boss.y - this.player.y) < 300) ? this.combat.boss : null, sdkHasAdblock: this.bridge.hasAdblock, buildSelection: this.buildSelection,
      abilities: this.abilities, merchant: this.merchant, mouse: this.mouse,
      coords: isDepth() ? { x: depthInfo().ax, y: depthInfo().ay, z: -18 } : { x: Math.floor(this.player.x / TILE), y: Math.floor(this.player.y / TILE), z: altitudeAt(Math.floor(this.player.x / TILE), Math.floor(this.player.y / TILE)) },
      inCave: isDepth(), villagesFound: this.villagesFound, setPoint: this.setPoint,
    };
  }

  // ---------------- boot ----------------
  async boot() {
    applyStaticTranslations();
    await this.bridge.init();
    this.bridge.loadingStart();
    const bar = $('loading-bar'), txt = $('loading-text');
    const steps = ['Baking pixel sprites...', 'Forging the endless wilds...', 'Tuning chiptune tracker...', 'Waking the slimes...'];
    for (let i = 0; i < steps.length; i++) {
      txt.textContent = steps[i];
      bar.style.width = ((i + 1) / steps.length * 100) + '%';
      await new Promise((r) => setTimeout(r, 30));
      if (i === 0) { await this.sprites.load(); ChunkManager.decalSource = this.sprites; try { this.titleScene = new TitleScene($('title-canvas'), this.sprites); this.titleScene.start(); } catch (e) { console.warn('title scene', e); } }
    }
    this.loadGame();
    // HUD portrait: v1.5 AI-painted hero portrait (sprite as fallback)
    const portrait = $('portrait');
    if (portrait) {
      portrait.style.backgroundImage = `url(${(window.__IMG_DATA || {})['assets/portraits/mon_hero.png'] || 'assets/portraits/mon_hero.png'})`;
      portrait.style.backgroundSize = '100% 100%';
      portrait.style.backgroundRepeat = 'no-repeat';
      portrait.style.backgroundPosition = 'center';
      portrait.style.backgroundColor = '#2a2038';
    }
    if (!this.bounties.offered.length && !this.bounties.active.length) this.bounties.rollOffers(Math.random, 3);
    this.chunks.update(this.player.x, this.player.y);
    this.updateBiome(true);
    this.bridge.loadingStop();
    const btn = $('btn-start');
    btn.disabled = false;
    btn.textContent = this._hasSave ? t('continueJourney') : t('startAdventure');
    txt.textContent = 'Ready!';
    $('title-screen').classList.remove('loading');
    // the title theme starts on the first interaction (autoplay gate)
    const kickTheme = () => { this.audio.unlock(); this.audio.playTitleTheme(); };
    window.addEventListener('pointerdown', kickTheme, { once: true });
    window.addEventListener('keydown', kickTheme, { once: true });
    btn.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.stopTitleTheme(700);
      this.started = true; this.paused = false;
      $('title-screen').classList.add('hidden');
      if (this.titleScene) this.titleScene.stop();
      $('hud').classList.remove('hidden');
      this.bridge.gameplayStart();
      this.hud.toast(t('startToast'), 'gold');
    });
    this._loop();
  }

  _hasSave = false;

  // ---------------- persistence ----------------
  saveGame() {
    try {
      const data = {
        v: 1, player: { x: this.player.x, y: this.player.y, hp: this.player.hp, gold: this.player.gold, gems: this.player.gems, dust: this.player.dust, rep: this.player.rep },
        inventory: this.inventory.serialize(), skills: this.skills.serialize(),
        ascension: this.ascension.serialize(), bounties: this.bounties.serialize(), abilities: this.abilities.serialize(),
        buildings: this.buildings.serialize(), deltas: this.chunks.deltasToObject(),
        stats: this.stats, discovered: [...this.discovered], villagesFound: [...this.villagesFound], setPoint: this.setPoint, timeOfDay: this.timeOfDay, time: this.time,
        cave: isDepth() ? { ...depthInfo(), ret: this.caveReturn } : null,
      };
      localStorage.setItem(SAVE_KEY, JSON.stringify(data));
    } catch { /* storage full/blocked: game continues session-only */ }
  }
  loadGame() {
    let raw = null;
    try { raw = localStorage.getItem(SAVE_KEY); } catch { raw = null; }
    if (!raw) return;
    try {
      const d = JSON.parse(raw);
      if (d.v !== 1) return;
      this._hasSave = true;
      Object.assign(this.player, d.player || {});
      this.inventory.load(d.inventory); this.skills.load(d.skills);
      this.ascension.load(d.ascension); this.bounties.load(d.bounties);
      if (d.abilities) this.abilities.load(d.abilities);
      this.buildings.load(d.buildings); this.chunks.setDeltas(d.deltas);
      this.stats = { ...this.stats, ...(d.stats || {}) };
      this.discovered = new Set(d.discovered || []);
      this.villagesFound = new Set(d.villagesFound || []);
      this.setPoint = d.setPoint || null;
      if (d.cave) { setDepth({ seed: d.cave.seed, ax: d.cave.ax, ay: d.cave.ay, biomeId: d.cave.biomeId }); this.caveReturn = d.cave.ret || null; }
      this.timeOfDay = d.timeOfDay || 30; this.time = d.time || 0;
      this.recalcMaxHp(false);
      this.player.hp = clamp(this.player.hp, 1, this.player.maxHp);
    } catch { /* corrupted save ignored */ }
  }
  wipeSave() {
    try { localStorage.removeItem(SAVE_KEY); } catch { /* ignore */ }
    location.reload();
  }
  recalcMaxHp(clampHp = true) {
    const bonus = this.inventory.gearStat('maxHp') + this.ascension.bonus('maxHp');
    this.player.maxHp = 100 + Math.round(bonus);
    if (clampHp) this.player.hp = Math.min(this.player.hp, this.player.maxHp);
  }

  // ---------------- input ----------------
  _bindInput() {
    const GAME_KEYS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'];
    window.addEventListener('keydown', (e) => {
      if (GAME_KEYS.includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys.add(e.code);
      this.audio.unlock();
      if (!this.started || this.dead) return;
      if (this.fishing) { if (['KeyE', 'KeyJ', 'Space', 'Enter'].includes(e.code)) this.fishingCatch(); if (e.code === 'KeyF' || e.code === 'Escape') this.stopFishing(); return; }
      switch (e.code) {
        case 'KeyJ': this.tryAttack(); break;
        case 'KeyK': case 'ShiftLeft': case 'ShiftRight': this.tryDash(); break;
        case 'KeyE': case 'Enter': this.interact(); break;
        case 'KeyF': this.startFishing(); break;
        case 'Space': this.castAbility('whirlwind'); break;
        case 'KeyR': this.castAbility('meteor'); break;
        case 'KeyT': this.castAbility('chainnova'); break;
        case 'KeyG': this.castAbility('blessing'); break;
        case 'KeyH': this.castAbility('seismic'); break;
        case 'KeyL': this.hud.togglePanel('abilities'); break;
        case 'KeyI': case 'Tab': e.preventDefault(); this.hud.togglePanel('bag'); break;
        case 'KeyC': this.hud.togglePanel('craft'); break;
        case 'KeyB': this.hud.togglePanel('build'); break;
        case 'KeyQ': this.hud.togglePanel('bounties'); break;
        case 'KeyM': this.hud.togglePanel('map'); break;
        case 'Digit1': case 'Digit2': case 'Digit3': case 'Digit4': case 'Digit5': case 'Digit6': case 'Digit7': case 'Digit8': case 'Digit9':
          this.selectHotbar(parseInt(e.code.slice(5), 10) - 1); break;
        case 'Escape': if (this.hud.panel) this.hud.closePanel(); else this.togglePauseScreen(); break;
      }
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('wheel', (e) => {
      if (!this.started) return;
      e.preventDefault();
      if (this.hud.panel || this.dead || this.paused) return;
      const d = e.deltaY > 0 ? 1 : -1;
      this.selectHotbar((this.inventory.selected + d + 9) % 9);
    }, { passive: false });
    window.addEventListener('contextmenu', (e) => { if (this.started) e.preventDefault(); });
    this.canvas.addEventListener('pointermove', (e) => {
      const r = this.canvas.getBoundingClientRect();
      this.mouse.x = e.clientX - r.left; this.mouse.y = e.clientY - r.top;
      this.mouse.active = true;
      const world = this.renderer.pointerToWorld(this.mouse.x, this.mouse.y);
      this.mouse.worldX = world.x; this.mouse.worldY = world.y;
    });
    this.canvas.addEventListener('pointerdown', (e) => {
      this.audio.unlock();
      if (!this.started || this.dead || this.panelOpen) return;
      this.mouse.down = true;
      const r = this.canvas.getBoundingClientRect();
      const world = this.renderer.pointerToWorld(e.clientX - r.left, e.clientY - r.top);
      this.mouse.worldX = world.x; this.mouse.worldY = world.y;
      if (this.fishing) { this.fishingCatch(); return; }
      if (this.buildSelection) this.handleBuildClick(this.mouse.worldX, this.mouse.worldY);
      else this.tryAttack(true);
    });
    window.addEventListener('pointerup', () => { this.mouse.down = false; });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { this.saveGame(); this.audio.suspend(); if (this.started && !this.dead) this.bridge.gameplayStop(); }
      else { this.audio.resume(); if (this.started && !this.dead && !this.panelOpen) this.bridge.gameplayStart(); }
    });
    window.addEventListener('blur', () => { this.audio.suspend(); });
    window.addEventListener('pagehide', () => this.saveGame());
    window.addEventListener('resize', () => this.renderer.resize());
  }
  _bindChrome() {
    $('btn-music').addEventListener('click', () => { const off = this.audio.toggleMusic(); $('btn-music').classList.toggle('off', off); });
    $('btn-sfx').addEventListener('click', () => { const off = this.audio.toggleSFX(); $('btn-sfx').classList.toggle('off', off); });
    $('btn-mute').addEventListener('click', () => { const off = this.audio.toggleMute(); $('btn-mute').classList.toggle('off', off); });
    $('btn-music').classList.toggle('off', this.audio.musicMuted);
    $('btn-sfx').classList.toggle('off', this.audio.sfxMuted);
    $('btn-mute').classList.toggle('off', this.audio.muted);
    $('btn-pause').addEventListener('click', () => { if (this.hud.panel) this.hud.closePanel(); else this.togglePauseScreen(); });
    $('btn-resume').addEventListener('click', () => this.togglePauseScreen(false));
    $('btn-save-export').addEventListener('click', () => {
      const box = $('save-code-box');
      box.classList.remove('hidden'); $('btn-save-apply').classList.remove('hidden');
      this.saveGame();
      try { box.value = btoa(unescape(encodeURIComponent(localStorage.getItem(SAVE_KEY) || ''))); } catch { box.value = ''; }
      box.select();
    });
    $('btn-save-import').addEventListener('click', () => { $('save-code-box').classList.remove('hidden'); $('btn-save-apply').classList.remove('hidden'); $('save-code-box').value = ''; $('save-code-box').focus(); });
    $('btn-save-apply').addEventListener('click', () => {
      try {
        const json = decodeURIComponent(escape(atob($('save-code-box').value.trim())));
        JSON.parse(json);
        localStorage.setItem(SAVE_KEY, json);
        location.reload();
      } catch { this.hud.toast('That save code is not valid', ''); }
    });
    let wipeArm = false;
    $('btn-new-game').addEventListener('click', () => {
      if (!wipeArm) { wipeArm = true; $('btn-new-game').textContent = 'ARE YOU SURE? CLICK AGAIN TO WIPE'; setTimeout(() => { wipeArm = false; $('btn-new-game').textContent = 'NEW GAME (WIPE SAVE)'; }, 3200); return; }
      this.wipeSave();
    });
    $('btn-revive-free').addEventListener('click', () => this.revive(false));
    $('btn-revive-ad').addEventListener('click', () => {
      if (this.bridge.hasAdblock || !this.bridge.enabled) { this.revive(true); return; }
      this.bridge.showRewardedAd({ onReward: () => this.revive(true), onDismiss: () => this.hud.toast('Phoenix revive needs the sponsor video') });
    });
    if (this.bridge.hasAdblock) $('btn-revive-ad').style.display = 'none';
  }
  togglePauseScreen(force) {
    const el = $('pause-screen');
    const show = force !== undefined ? force : el.classList.contains('hidden');
    el.classList.toggle('hidden', !show);
    if (show) { this.pauseOverlay = true; this.bridge.gameplayStop(); }
    else { this.pauseOverlay = false; if (this.started && !this.dead) this.bridge.gameplayStart(); }
  }

  // ---------------- derived stats ----------------
  buffMult(stat) {
    const b = this.player.buffs[stat];
    return b && b.until > this.time ? b.mult : 1;
  }
  xpMult() { return (1 + this.inventory.gearStat('xpPct') / 100 + this.ascension.bonus('xpPct')) * (this.player.surgeUntil > this.time ? 2 : 1); }
  luckMult() { return (1 + this.inventory.gearStat('luck') + this.ascension.bonus('luckPct')) * this.buffMult('luck') * (this.player.surgeUntil > this.time ? 1.6 : 1); }
  gainXP(skill, amount) { this.skills.addXP(skill, Math.round(amount * this.xpMult())); }
  dayFrac() { return (this.timeOfDay % DAY_LEN) / DAY_LEN; }
  isNight() { const f = this.dayFrac(); return f > 0.56 && f < 0.95; }
  darkness() {
    if (isDepth()) return 0.92;
    const f = this.dayFrac();
    if (f < 0.44) return 0;
    if (f < 0.56) return (f - 0.44) / 0.12 * 0.48;
    if (f < 0.92) return 0.48;
    if (f < 1) return (1 - f) / 0.08 * 0.48;
    return 0;
  }
  // day/night flips don't change the biome, so poll the music scene
  _musicSceneT = 0;
  _pollMusicScene(dt) {
    this._musicSceneT += dt;
    if (this._musicSceneT < 1.5) return;
    this._musicSceneT = 0;
    if (this.currentBiome) this.audio.setScene(this.currentBiome.id, this.isNight());
  }

  updateBiome(silent = false) {
    const b = biomeAt(Math.floor(this.player.x / TILE), Math.floor(this.player.y / TILE));
    if (!this.currentBiome || b.id !== this.currentBiome.id) {
      this.currentBiome = b;
      if (!silent) this.weatherT = Math.min(this.weatherT, 6);
      this.audio.setBiome(b.id);
      this.audio.setScene(b.id, this.isNight());
      if (!this.discovered.has(b.id)) {
        this.discovered.add(b.id);
        if (!silent) { this.bridge.happytime(); this.hud.toast('New biome discovered: ' + b.name, 'good'); }
      }
      if (!silent) this.hud.showBiome(b.name);
    }
    return b;
  }

  // ---------------- player actions ----------------
  isBlocked(x, y) {
    if (isDepth() && caveWallAt(Math.floor(x / TILE), Math.floor(y / TILE))) return true;
    if (!isDepth() && caveSolidAt(x, y)) return true;
    if (this.buildings.isSolidAt(x, y)) return true;
    if (villageSolidAt(x, y)) return true;
    const node = this.chunks.nodeAtWorld(x, y, 9);
    if (node && (node.type === 'waystone' || node.type === 'shrine' || node.type === 'chest')) return true;
    return false;
  }
  tryDash() {
    const p = this.player;
    if (p.dashCd > 0 || this.paused || this.panelOpen || this.dead) return;
    let dx = p.aimX, dy = p.aimY;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) dx = -1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) dx = 1;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) dy = -1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) dy = 1;
    const d = Math.hypot(dx, dy) || 1;
    p.dashDirX = dx / d; p.dashDirY = dy / d;
    p.dashT = 0.16; p.dashCd = this.skills.dashCooldown(); p.dashGhostT = 0;
    this.audio.playSFX('dash', 0);
  }
  tryAttack(fromMouse = false) {
    const p = this.player;
    if (this.paused || this.panelOpen || this.dead || p.atkCd > 0) return;
    if (fromMouse && this.mouse.active) {
      const dx = this.mouse.worldX - p.x, dy = this.mouse.worldY - p.y;
      const d = Math.hypot(dx, dy) || 1;
      p.aimX = dx / d; p.aimY = dy / d; p.faceLeft = dx < 0;
    }
    p.atkCd = Math.max(0.2, 0.34 - this.skills.perkTier('combat') * 0.015);
    p.atkT = 0.18;
    this.audio.playSFX('slash', clamp(p.aimX * 0.4, -1, 1));
    this.vfx.slash(p.x, p.y - 6, p.aimX, p.aimY, this.fx?.c2 || '#ffd875');
    const dmgBase = 7 + this.inventory.gearStat('damage');
    const weaponElement = this.inventory.equippedGear('weapon')?.element || null;
    const hits = this.combat.meleeSweep(p.x, p.y, p.aimX, p.aimY, 30, 0.05, () => {
      const crit = Math.random() < this.skills.critChance() + this.inventory.gearStat('critChance') / 100;
      const dmg = dmgBase * rand(0.88, 1.15) * (crit ? 2.1 : 1) * this.buffMult('damage') * (1 + this.ascension.bonus('damagePct'));
      return { dmg, crit };
    }, this.luckMult(), weaponElement);
    let hitSomething = hits.length > 0;
    for (const h of hits) {
      if (h.crit) { this.hitStop(0.05); this.vfx.addShake(p.aimX, p.aimY, 26); this.audio.playSFX('crit', 0); }
      else { this.hitStop(0.02); this.vfx.addShake(p.aimX, p.aimY, 10); }
    }
    if (hits.length) this._wearGear('weapon', 1);
    // resource node in front
    const node = this.chunks.nodeAtWorld(p.x + p.aimX * 20, p.y + p.aimY * 20, 24);
    if (node && !NODE_TYPES[node.type].interact && node.type !== 'chest') { this.hitNode(node); hitSomething = true; }
    if (hitSomething) this.vfx.sparkle(p.x + p.aimX * 18, p.y - 6 + p.aimY * 18);
  }
  hitNode(node) {
    const def = NODE_TYPES[node.type];
    const toolStat = def.tool === 'pick' ? 'minePower' : def.tool === 'axe' ? 'chopPower' : null;
    const power = toolStat ? 5 + this.inventory.gearStat(toolStat) * 5 : 5;
    if (toolStat) this._wearGear(def.tool, 1);
    node.hp -= power;
    node.hitT = 0.14;
    if (node.type === 'tree_hive' && node.hp > 0) {
      // chopping a hive oak shakes the nest: angry bees boil out
      const near = this.combat.enemies.filter(e => !e.dead && e.kind === 'bee' && Math.hypot(e.x - node.x, e.y - node.y) < 130).length;
      if (Math.random() < 0.45 && near < 4) {
        this.combat.spawnEnemy('bee', node.x + (Math.random() * 30 - 15), node.y - 20);
        this.hud.toast('The hive stirs — bees boil out!', 'red');
      }
    }
    const pan = clamp((node.x - this.player.x) / 200, -1, 1);
    this.audio.playSFX(def.skill === 'mining' ? 'mine' : 'chop', pan);
    const colors = node.type.includes('tree') || node.type === 'pine' ? ['#58b368', '#2f7a3d', '#8a5a2b'] : ['#cfc3e8', '#8d7fb5', '#57457a'];
    this.vfx.debris(node.x, node.y - 6, colors, 6);
    this.vfx.addShake((node.x - this.player.x) / 30, (node.y - this.player.y) / 30, 5);
    if (def.skill) this.gainXP(def.skill, 1);
    if (node.hp > 0) return;
    // node breaks
    const chunk = this.chunks.chunkAtWorld(node.x, node.y);
    this.hitStop(0.05);
    this.audio.playSFX('break', pan);
    this.vfx.debris(node.x, node.y - 4, colors, 14);
    this.vfx.shockwave(node.x, node.y, '#ffffff');
    let totalDrops = {};
    if (node.type === 'tree_hive') {
      // the nest bursts with the tree: the whole swarm comes out fighting
      for (let i = 0; i < 2; i++) this.combat.spawnEnemy('bee', node.x + (Math.random() * 36 - 18), node.y - 16 + (Math.random() * 16 - 8));
      if (Math.random() < 0.35) { this.combat.spawnEnemy('hornet', node.x, node.y - 20); this.hud.toast('A THORN HORNET guards the nest!', 'red'); }
      if (Math.random() < 0.25) totalDrops['royal_jelly'] = 1;
      this.hud.toast('The hive oak crashes down!', 'gold');
    }
    for (const [item, [lo, hi]] of Object.entries(def.drops)) {
      let n = lo + Math.floor(Math.random() * (hi - lo + 1));
      if (def.skill === 'mining') n = Math.round(n * this.skills.oreYieldMult() * (1 + this.inventory.gearStat('oreYield') / 100));
      if (node.type === 'tree' || node.type === 'pine') n = Math.round(n * (1 + this.inventory.gearStat('woodYield') / 100));
      if (Math.random() < this.skills.doubleDropChance() && def.skill === 'mining') n *= 2;
      if (n > 0) totalDrops[item] = n;
    }
    if ((node.type === 'tree' || node.type === 'pine') && Math.random() < this.skills.goldenSeedChance()) totalDrops['seed'] = (totalDrops['seed'] || 0) + 1;
    for (const [item, n] of Object.entries(totalDrops)) {
      const accepted = this.inventory.add(item, n);
      if (accepted) this.vfx.damageNumber(node.x, node.y - 20, `+${accepted} ${ITEMS[item].name}`, 'xp');
      if (accepted < n) this.combat.spawnOrb(node.x, node.y - 8, 'item', item, n - accepted);
    }
    this.audio.playSFX('pickup', pan);
    if (def.skill === 'mining') { this.stats.mined++; this.gainXP('mining', 7); }
    if (def.skill === 'foraging') { this.stats.chopped++; this.gainXP('foraging', 7); }
    if (this.skills.seismicChance() > 0 && def.skill === 'mining' && Math.random() < this.skills.seismicChance()) {
      this.vfx.shockwave(node.x, node.y, '#ffc94d');
      for (const other of this.chunks.nodesNear(node.x, node.y, 44)) if (other !== node) { other.hp -= 18; other.hitT = 0.14; }
      for (const e of this.combat.hash.query(node.x, node.y, 48, [])) this.combat.damageEnemy(e, 16, { source: 'proc' });
      this.hud.toast('Seismic shockwave!', 'gold');
    }
    if (chunk) this.chunks.harvestNode(chunk, node, node.type === 'tree' || node.type === 'pine' ? 150000 : 100000);
  }

  onHitProcs(e, dmg) {
    const p = this.player;
    const vamp = this.inventory.gearStat('vampiric') / 100;
    if (vamp > 0) p.hp = Math.min(p.maxHp, p.hp + dmg * vamp);
    const chain = this.inventory.gearStat('chainChance') / 100;
    if (Math.random() < chain) {
      const near = this.combat.hash.query(e.x, e.y, 96, []).filter((o) => o !== e && o.hp > 0);
      if (near.length) {
        const t = near[0];
        this.vfx.lightning(e.x, e.y - 8, t.x, t.y - 8);
        this.audio.playSFX('lightning', 0);
        this.combat.damageEnemy(t, dmg * 0.6, { source: 'proc' });
      }
    }
    const meteor = this.inventory.gearStat('meteorChance') / 100;
    if (Math.random() < meteor) {
      this.audio.playSFX('meteor', 0);
      this.vfx.shockwave(e.x, e.y, '#ff9d5c');
      this.vfx.burst(e.x, e.y, '#ff9d5c', 18, 3, true);
      for (const o of this.combat.hash.query(e.x, e.y, 40, [])) if (o !== e) this.combat.damageEnemy(o, dmg * 1.4, { source: 'proc' });
    }
    // ---- elemental weapon proc (v1.2) --------------------------------
    const w = this.inventory.equippedGear('weapon');
    const el = w && w.element ? ELEMENTS[w.element] : null;
    if (el && e.hp > 0) {
      const boost = w.blade ? 1.5 : 1; // named blades proc harder
      if (Math.random() < el.chance * boost) {
        const pd = dmg * el.power * boost;
        this.vfx.burst(e.x, e.y - 4, el.c2, 10, 2, true);
        if (el.kind === 'dot') { e.burnT = 3; e.burnDps = Math.max(2, pd); e.burnColor = el.dotColor || el.c2; }
        else if (el.kind === 'slow') { e.slowT = Math.max(e.slowT, el.slowDur); e.slowF = el.slowF; this.vfx.burst(e.x, e.y, el.c2, 8, 2); }
        else if (el.kind === 'drain') { p.hp = Math.min(p.maxHp, p.hp + pd); this.vfx.sparkle(p.x, p.y - 10, el.c2); }
        else if (el.kind === 'chain') {
          const near = this.combat.hash.query(e.x, e.y, 100, []).filter((o) => o !== e && o.hp > 0).slice(0, 2);
          for (const t of near) { this.vfx.lightning(e.x, e.y - 8, t.x, t.y - 8); this.combat.damageEnemy(t, pd, { source: 'proc' }); }
          if (near.length) this.audio.playSFX('lightning', 0);
        }
        else if (el.kind === 'burst') {
          this.vfx.shockwave(e.x, e.y, el.c2);
          for (const o of this.combat.hash.query(e.x, e.y, 42, [])) if (o !== e && o.hp > 0) this.combat.damageEnemy(o, pd, { source: 'proc' });
        }
        else if (el.kind === 'extra') { this.combat.damageEnemy(e, pd, { source: 'proc' }); this.vfx.text(e.x, e.y - 22, el.name.toUpperCase() + '!', el.c2); }
        else if (el.kind === 'wisp') {
          for (let i = 0; i < 2; i++) this.combat.damageEnemy(e, pd * 0.6, { source: 'proc' });
          this.vfx.burst(p.x, p.y - 10, el.c2, 8, 2, true);
        }
        else if (el.kind === 'gold') { const g = Math.round(4 + pd); p.gold += g; this.vfx.text(p.x, p.y - 20, '+' + g + 'g', '#ffd875'); this.audio.playSFX('coin', 0); }
      }
    }
  }
  /** Infuse the equipped sword with an element (craft panel). */
  infuseWeapon(elId) {
    const el = ELEMENTS[elId]; if (!el) return;
    const w = this.inventory.equippedGear('weapon');
    if (!w || w.kind !== 'sword') { this.hud.toast('Equip a sword first!', 'gold'); return; }
    if (w.blade) { this.hud.toast('Named blades keep their own element.', 'gold'); return; }
    const cost = discountedCost(el.cost, this.merchantDiscount || 0);
    if (!this.inventory.pay(cost)) { this.hud.toast('Not enough materials to infuse ' + el.name, 'gold'); return; }
    w.element = elId;
    this.audio.playSFX('levelup', 0);
    this.vfx.burst(this.player.x, this.player.y - 8, el.c2, 22, 3, true);
    this.hud.toast(`${w.name} is now ${el.name}-infused!`, 'good');
    this.hud.renderPanel();
  }
  /** Forge one of the 20 named legendary blades. */
  forgeBlade(bladeId) {
    const b = BLADE_BY_ID[bladeId]; if (!b || !b.cost) return;
    if (this.inventory.gear.some((g) => g.blade === bladeId)) { this.hud.toast('You already own ' + b.name, 'gold'); return; }
    if (!this.inventory.canAddGear()) { this.hud.toast('Bag full — make room before forging.'); return; }
    const cost = discountedCost(b.cost, this.merchantDiscount || 0);
    if (!this.inventory.pay(cost)) { this.hud.toast('Not enough materials for ' + b.name, 'gold'); return; }
    const g = createBlade(bladeId, Math.random);
    this.inventory.addGear(g);
    this.audio.playSFX('levelup', 0);
    this.hud.toast('LEGENDARY FORGED: ' + b.name + '!', 'gold');
    this.hud.renderPanel();
  }
  damagePlayer(dmg, fromX, meta = null) {
    const p = this.player;
    if (this.dead || p.invulnT > 0 || p.dashT > 0) return;
    p.hp -= dmg; p.hurtT = 0.35; p.invulnT = 0.65;
    if (meta && meta.poison) { p.poisonT = Math.max(p.poisonT, meta.poison); this.vfx.text(p.x, p.y - 24, 'POISONED!', '#8be66b'); }
    this.hitStop(0.03);
    this.vfx.addShake((p.x - (fromX || p.x)) / 14, 0, 12);
    this.audio.playSFX('hurt', 0);
    if (this.fishing) this.stopFishing();
    if (p.hp <= 0) { p.hp = 0; this.die(); }
  }
  die() {
    this.dead = true;
    this.bridge.gameplayStop();
    this.audio.playSFX('boss', 0);
    $('death-screen').classList.remove('hidden');
    if (this.bridge.hasAdblock) $('btn-revive-ad').style.display = 'none';
  }
  revive(phoenix) {
    const p = this.player;
    // Dying underground wakes you on the surface: depth mode must end
    // before the revive position (a surface point) is applied.
    if (isDepth() && !phoenix) { setDepth(null); this.chunks.clearAll(); this.combat.enemies.length = 0; this.combat.boss = null; this.caveReturn = null; }
    this.dead = false;
    $('death-screen').classList.add('hidden');
    if (phoenix) { p.hp = p.maxHp; }
    else {
      if (this.setPoint) { p.x = this.setPoint.x; p.y = this.setPoint.y; }
      else {
        const camp = this.buildings.nearest('campfire', p.x, p.y, 99999);
        if (camp) { p.x = camp.x; p.y = camp.y + 12; } else { p.x = SPAWN.x; p.y = SPAWN.y; }
      }
      p.hp = Math.round(p.maxHp * 0.6);
      p.gold = Math.max(0, p.gold - Math.floor(p.gold * 0.1));
      p.buffs = {}; p.poisonT = 0; p.poisonTick = 0;
    }
    p.invulnT = 2;
    this.chunks.update(p.x, p.y);
    this.bridge.gameplayStart();
    this.hud.toast(phoenix ? 'Phoenix revive!' : 'You wake by the fire, lighter of coin.', 'good');
  }
  onVillagerHurt(v, dmg, src) {
    if (v.hp <= 0 || v.downT > 0) return;
    v.hp -= dmg;
    v.hurtT = 0.2; v.fleeT = 2.6;
    if (src) v.fleeFrom = { x: src.x, y: src.y };
    if (v.hp <= 0) {
      v.hp = 0; v.downT = 20;
      this.hud.toast(v.name + ' was knocked down by a monster!', 'bad');
    }
  }

  onKill(e) {
    this.stats.kills++;
    this.stats['kill_' + e.kind] = (this.stats['kill_' + e.kind] || 0) + 1;
    this.gainXP('combat', e.xp);
    if (e.boss) {
      this.bridge.happytime();
      this.player.dust += 3;
      this.hud.toast(e.name.toUpperCase() + ' DEFEATED! +3 Astral Dust', 'gold');
      this.vfx.shockwave(e.x, e.y, '#c792ff');
      this.hitStop(0.09);
      // named blade drop: each boss guards a themed pair (30%)
      const themed = BLADES.filter((b) => b.drop === e.kind && !this.inventory.gear.some((g) => g.blade === b.id));
      if (themed.length && Math.random() < 0.3) {
        const b = themed[Math.floor(Math.random() * themed.length)];
        if (this.inventory.addGear(createBlade(b.id, Math.random))) {
          this.hud.toast('LEGENDARY DROP: ' + b.name + '!', 'gold');
          this.vfx.burst(e.x, e.y, ELEMENTS[b.element].c2, 30, 3, true);
        } else {
          this.combat.spawnOrb(e.x, e.y, 'gear', createBlade(b.id, Math.random), 1);
          this.hud.toast('Bag full — legendary gear dropped on the ground.', 'gold');
        }
      }
    }
    if (this.trial && this.trial.enemies.has(e)) {
      this.trial.enemies.delete(e);
      if (!this.trial.enemies.size) this.completeTrial();
    }
  }
  onOrbPickup(o) {
    const p = this.player;
    if (o.kind === 'gold') { const g = Math.round(o.amount * (1 + this.inventory.gearStat('goldPct') / 100 + this.ascension.bonus('goldPct'))); p.gold += g; this.audio.playSFX('coin', 0); }
    else if (o.kind === 'gem') { p.gems += o.amount; this.audio.playSFX('pickup', 0); }
    else if (o.kind === 'gear') {
      if (this.inventory.addGear(o.gear)) {
        this.hud.toast(`Looted ${o.gear.name}.`, 'gold');
        this.audio.playSFX('pickup', 0);
        return 1;
      }
      if (this.time > (this.inventoryFullToastAt || 0)) {
        this.inventoryFullToastAt = this.time + 4;
        this.hud.toast('Bag full — unique gear remains on the ground.', 'gold');
      }
      return 0;
    }
    else if (o.kind === 'item') {
      const accepted = this.inventory.add(o.id, o.amount);
      if (accepted > 0) this.audio.playSFX('pickup', 0);
      if (accepted < o.amount && this.time > (this.inventoryFullToastAt || 0)) {
        this.inventoryFullToastAt = this.time + 4;
        this.hud.toast('Bag full — make room to collect the rest.', 'gold');
      }
      return accepted;
    }
    return o.amount;
  }
  _wearGear(slot, amount) {
    const result = this.inventory.wearGear(slot, amount);
    if (result?.broken) {
      this.hud.toast(`${result.gear.name} broke. Craft or find a replacement.`, 'gold');
      this.audio.playSFX('break', 0);
    }
  }
  giveItem(id, n, x = this.player.x, y = this.player.y) {
    const accepted = this.inventory.add(id, n);
    if (accepted < n) this.combat.spawnOrb(x, y - 8, 'item', id, n - accepted);
    return accepted;
  }
  hitStop(secs) { this.hitStopT = Math.max(this.hitStopT, secs); }

  // ---------------- interact / fishing / shrine ----------------
  nearestInteractable() {
    const p = this.player;
    if (isDepth()) {
      const di = depthInfo();
      if (Math.hypot(di.ax * TILE + 8 - p.x, di.ay * TILE + 8 - p.y) < 34) return { kind: 'caveExit', label: '[E] Climb out of the cave' };
    } else {
      const ent = caveEntranceNear(p.x, p.y, 30);
      if (ent) return { kind: 'caveEnter', ent, label: '[E] Enter the cave' };
    }
    const vws0 = villageWaystoneNear(p.x, p.y, 30);
    if (vws0) return { kind: 'villageStone', ws: vws0, label: '[E] Waystone — ' + vws0.name };
    const m = this.merchant;
    if (Math.hypot(m.x - p.x, m.y - p.y) < 30) return { kind: 'merchant', label: '[E] Trade with Merchant' };
    const vg = this.villagers.nearest(p.x, p.y, 28);
    if (vg) return { kind: 'villager', v: vg, label: '[E] Talk to ' + vg.name };
    const tr = this.traders.nearest(p.x, p.y, 30);
    if (tr) return { kind: 'trader', trader: tr, label: '[E] Trade — ' + tr.def.title };
    const b = this.buildings.buildings.find((bb) => Math.hypot(bb.x - p.x, bb.y - p.y) < 26 && ['chest', 'campfire'].includes(bb.type));
    if (b) return { kind: 'building', b, label: b.type === 'chest' ? '[E] Open Chest' : b.type === 'campfire' ? '[E] Rest until morning (skip night)' : '[E] Waystone Travel' };
    const node = this.chunks.nodeAtWorld(p.x, p.y, 28);
    if (node) {
      if (node.type === 'chest') return { kind: 'chestNode', node, label: '[E] Open Treasure Chest' };
      if (node.type === 'waystone') return { kind: 'waystoneNode', node, label: '[E] Waystone Travel' };
      if (node.type === 'shrine') return { kind: 'shrine', node, label: '[E] Begin Shrine Trial' };
      if (node.type === 'altar') return { kind: 'altar', node, label: '[E] Summon the Biome Boss' };
    }
    // water nearby?
    const tx = Math.floor(p.x / TILE), ty = Math.floor(p.y / TILE);
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (isWater(tx + dx, ty + dy)) return { kind: 'fish', label: '[F] Fish at the water' };
    const nearNode = this.chunks.nodeAtWorld(p.x, p.y, 26);
    if (nearNode) return { kind: 'node', node: nearNode, label: `[J] Gather ${NODE_TYPES[nearNode.type].name}` };
    return null;
  }
  enterCave(ent) {
    const p = this.player;
    this.caveReturn = { x: p.x, y: p.y + 14 };
    const ax = 600000 + ent.tx * 3, ay = 600000 + ent.ty * 3;
    setDepth({ seed: ent.seed, ax, ay, biomeId: ent.biome });
    this.chunks.clearAll();
    this.combat.enemies.length = 0; this.combat.boss = null;
    p.x = ax * TILE + 8; p.y = ay * TILE + 8;
    this.weather = 'clear'; this.weatherLabel = '';
    this.updateBiome(true);
    this.audio.playSFX('ui', 0);
    this.hud.toast('You descend into the Sunken Deep...', 'gold');
    this.saveGame();
  }
  exitCave() {
    const p = this.player;
    setDepth(null);
    this.chunks.clearAll();
    this.combat.enemies.length = 0; this.combat.boss = null;
    if (this.caveReturn) { p.x = this.caveReturn.x; p.y = this.caveReturn.y; }
    this.caveReturn = null;
    this.updateBiome(true);
    this.audio.playSFX('ui', 0);
    this.hud.toast('You climb back into the daylight.');
    this.saveGame();
  }
  interact() {
    if (this.paused || this.panelOpen || this.dead) return;
    const it = this.nearestInteractable();
    if (!it) return;
    if (it.kind === 'caveEnter') this.enterCave(it.ent);
    else if (it.kind === 'caveExit') this.exitCave();
    else if (it.kind === 'merchant') this.hud.openSpecial('shop', this.merchant);
    else if (it.kind === 'trader') this.hud.openSpecial('shop', it.trader);
    else if (it.kind === 'villageStone') this.hud.openSpecial('travel', it.ws);
    else if (it.kind === 'villager') {
      const v = it.v;
      v.face = this.player.x >= v.x ? 1 : -1; v.moving = false; v.waitT = Math.max(v.waitT, 2.2);
      v.talked = (v.talked || 0) + 1;
      const lines = [t('greet1'), t('greet2'), t('greet3'), t('greet4'), t('greet5'), t('greet6')];
      this.hud.toast(v.name + ': "' + lines[(v.talked + Math.floor(v.seed)) % lines.length] + '"');
      this.audio.playSFX('ui', 0);
    }
    else if (it.kind === 'building') {
      if (it.b.type === 'chest') this.hud.openSpecial('chest', it.b);
      else if (it.b.type === 'campfire') this.restAtCampfire();
      else if (it.b.type === 'waystone') this.hud.openSpecial('travel');
    }
    else if (it.kind === 'chestNode') this.openChestNode(it.node);
    else if (it.kind === 'waystoneNode') this.hud.openSpecial('travel');
    else if (it.kind === 'shrine') this.startTrial(it.node);
    else if (it.kind === 'altar') this.summonAtAltar(it.node);
    else if (it.kind === 'fish') this.startFishing();
  }
  openChestNode(node) {
    const chunk = this.chunks.chunkAtWorld(node.x, node.y);
    const loot = node.loot || { gold: 20, gems: 0, items: {} };
    this.player.gold += loot.gold; this.player.gems += loot.gems;
    for (const [id, n] of Object.entries(loot.items)) {
      const accepted = this.inventory.add(id, n);
      if (accepted < n) this.combat.spawnOrb(node.x, node.y - 8, 'item', id, n - accepted);
    }
    if (Math.random() < 0.3) {
      const kinds = ['sword', 'pickaxe', 'axe', 'ring'];
      const gear = createGear(kinds[Math.floor(Math.random() * kinds.length)], Math.floor(Math.random() * 3), Math.random, this.luckMult());
      if (!this.inventory.addGear(gear)) {
        this.combat.spawnOrb(node.x, node.y, 'gear', gear, 1);
        this.hud.toast('Bag full — chest gear dropped on the ground.', 'gold');
      } else this.hud.toast(`Chest gear: ${gear.name} (${gear.rarity})!`, 'gold');
    }
    this.stats.chests++;
    this.audio.playSFX('coin', 0);
    this.vfx.burst(node.x, node.y - 8, '#ffc94d', 16, 2, true);
    this.hud.toast(`Chest opened: +${loot.gold} gold`, 'gold');
    if (chunk) this.chunks.openChest(chunk, node);
  }
  startTrial(node) {
    if (this.trial) { this.hud.toast('A trial is already underway!'); return; }
    const p = this.player;
    const enemies = new Set();
    const kinds = ['anomaly', 'witch', 'wolf'];
    for (let i = 0; i < 3; i++) {
      const a = i / 3 * Math.PI * 2;
      const e = this.combat.spawnEnemy(kinds[i], node.x + Math.cos(a) * 52, node.y + Math.sin(a) * 52, { worldTier: this.ascension.worldTier, elite: true });
      if (e) enemies.add(e);
    }
    this.trial = { enemies, node };
    this.audio.playSFX('boss', 0);
    this.hud.toast('SHRINE TRIAL: defeat the 3 elites!', 'gold');
    void p;
  }
  completeTrial() {
    const node = this.trial.node;
    this.trial = null;
    this.player.gold += 120; this.player.gems += 2; this.player.dust += 1;
    const chunk = this.chunks.chunkAtWorld(node.x, node.y);
    if (chunk) {
      const id = 'trial' + Math.floor(this.time);
      chunk.nodes.set(id, { id, type: 'chest', tx: node.tx, ty: node.ty + 1, x: node.x, y: node.y + 18, hp: 1, maxHp: 1, hitT: 0, sway: 0, loot: { gold: 60, gems: 1, items: { astral_shard: 1 } } });
    }
    this.bridge.happytime();
    this.audio.playSFX('levelup', 0);
    this.hud.toast('TRIAL COMPLETE! Riches rain down.', 'gold');
  }
  summonAtAltar(node) {
    if (this.combat.boss) { this.hud.toast('A world boss already stalks the wilds!'); return; }
    const kind = biomeAt(node.tx, node.ty).boss || 'boss';
    const boss = this.combat.spawnEnemy(kind, node.x + 60, node.y - 40, { worldTier: this.ascension.worldTier, boss: true });
    if (boss) {
      this.vfx.shockwave(node.x, node.y - 8, '#de6ef5');
      this.vfx.burst(node.x, node.y - 14, '#c792ff', 24, 2, true);
      this.audio.playSFX('boss', 0);
      this.hud.toast(`The altar answers: ${boss.name} has come!`, 'gold');
    }
  }

  /** Simplified node break used by Seismic Slam (base drops, no tool perks). */
  breakNodeSimple(node) {
    const def = NODE_TYPES[node.type]; if (!def) return;
    for (const [item, [lo, hi]] of Object.entries(def.drops)) {
      const n = lo + Math.floor(Math.random() * (hi - lo + 1));
      if (n > 0) { const accepted = this.giveItem(item, n, node.x, node.y); if (accepted) this.vfx.damageNumber(node.x, node.y - 20, `+${accepted} ${ITEMS[item].name}`, 'xp'); }
    }
    if (def.skill === 'mining') { this.stats.mined++; this.gainXP('mining', 7); }
    if (def.skill === 'foraging') { this.stats.chopped++; this.gainXP('foraging', 7); }
    const chunk = this.chunks.chunkAtWorld(node.x, node.y);
    if (chunk) this.chunks.harvestNode(chunk, node, 100000);
  }

  // ---------------- active abilities ----------------
  castAbility(id) {
    if (!this.started || this.dead || this.panelOpen || this.pauseOverlay || this.fishing) return;
    const def = ABILITY_BY_ID[id]; if (!def) return;
    if (!this.abilities.unlocked(def, this.skills)) {
      this.hud.toast(`Locked: needs ${def.skill.toUpperCase()} mastery Lv ${def.req}`);
      this.audio.playSFX('error', 0);
      return;
    }
    if (this.abilities.cooldownLeft(id) > 0) return;
    const p = this.player;
    const mult = this.abilities.powerMult(id);
    const weaponDmg = 8 + this.inventory.gearStat('damage');
    if (id === 'whirlwind') {
      const dmg = weaponDmg * 1.6 * mult;
      const near = this.combat.hash.query(p.x, p.y, 64, []);
      let hits = 0;
      for (const e of near) {
        if (e.hp <= 0) continue;
        const d = Math.hypot(e.x - p.x, e.y - p.y);
        if (d < 40 + e.radius) { this.combat.damageEnemy(e, dmg, { source: 'player', dirX: (e.x - p.x) / (d || 1), dirY: (e.y - p.y) / (d || 1) }); hits++; }
      }
      this.vfx.shockwave(p.x, p.y - 4, '#ffd875');
      this.vfx.burst(p.x, p.y - 6, '#ffe07d', 18, 2, true);
      this.audio.playSFX('slash', 0);
      this.hitStop(0.04);
      if (!hits) this.vfx.text(p.x, p.y - 26, 'WHIRLWIND!', '#ffd875');
    } else if (id === 'meteor') {
      const tx = this.mouse.active ? this.mouse.worldX : p.x + p.aimX * 60;
      const ty = this.mouse.active ? this.mouse.worldY : p.y + p.aimY * 60;
      this.pendingMeteors.push({ x: tx, y: ty, t: 0.7, dur: 0.7, done: false });
      this.audio.playSFX('ui', 0);
    } else if (id === 'chainnova') {
      const near = this.combat.hash.query(p.x, p.y, 190, [])
        .filter((e) => e.hp > 0)
        .sort((a, b) => Math.hypot(a.x - p.x, a.y - p.y) - Math.hypot(b.x - p.x, b.y - p.y))
        .slice(0, 5);
      if (!near.length) { this.hud.toast('No monsters in range'); return; }
      let prev = { x: p.x, y: p.y - 8 };
      const dmg = (16 + this.skills.level('arcane') * 1.5) * mult;
      for (const e of near) {
        this.vfx.lightning(prev.x, prev.y, e.x, e.y - 6);
        this.combat.damageEnemy(e, dmg, { source: 'player' });
        prev = { x: e.x, y: e.y - 6 };
      }
      this.audio.playSFX('lightning', 0);
      this.hitStop(0.05);
    } else if (id === 'blessing') {
      const heal = Math.round(p.maxHp * 0.4);
      p.hp = Math.min(p.maxHp, p.hp + heal);
      p.buffs.speed = { mult: 1.35, until: this.time + 6 };
      this.vfx.burst(p.x, p.y - 8, '#7ee081', 22, 2, true);
      this.vfx.shockwave(p.x, p.y - 4, '#7ee081');
      this.vfx.damageNumber(p.x, p.y - 22, heal, 'heal');
      this.audio.playSFX('potion', 0);
    } else if (id === 'seismic') {
      const dmg = (14 + this.skills.level('mining') * 1.5) * mult;
      const near = this.combat.hash.query(p.x, p.y, 70, []);
      for (const e of near) if (e.hp > 0 && Math.hypot(e.x - p.x, e.y - p.y) < 46 + e.radius) this.combat.damageEnemy(e, dmg, { source: 'player' });
      // crack open nearby resource nodes at half a swing each
      for (const node of this.chunks.nodesNear(p.x, p.y, 52)) {
        const def = NODE_TYPES[node.type];
        if (!def || !def.skill) continue;
        node.hp -= 14 * mult; node.hitT = 0.12;
        this.vfx.debris(node.x, node.y - 4, ['#c9b8a3', '#8d7fb5', '#ffffff'], 6);
        if (node.hp <= 0) this.breakNodeSimple(node);
      }
      this.vfx.shockwave(p.x, p.y - 2, '#ffc94d');
      this.vfx.burst(p.x, p.y, '#c9b8a3', 20, 2);
      this.vfx.addShake(0, 1, 150);
      this.audio.playSFX('break', 0);
      this.hitStop(0.05);
    }
    this.abilities.startCooldown(id);
    this.abilities.gainXp(id, 6);
    if (this.hud.refreshAbilityBar) this.hud.refreshAbilityBar();
  }

  restAtCampfire() {
    const doRest = () => {
      const frac = this.dayFrac();
      const add = (1.02 - frac + 1) % 1;
      this.timeOfDay += add * DAY_LEN;
      this.player.hp = this.player.maxHp;
      this.hud.toast('You rest until dawn. Fully healed.', 'good');
      this.audio.playSFX('potion', 0);
    };
    // natural transition: sponsor break is allowed here
    this.bridge.showMidgameAd(doRest);
    if (!this.bridge.enabled) doRest();
  }
  _updateVillageDiscovery(dt) {
    this._villageScanT = (this._villageScanT || 0) - dt;
    if (this._villageScanT > 0) return;
    this._villageScanT = 1.0;
    const ws = villageWaystoneNear(this.player.x, this.player.y, 72);
    if (ws && !this.villagesFound.has(ws.key)) {
      this.villagesFound.add(ws.key);
      this.hud.toast('Village discovered: ' + ws.name + ' — waystone attuned!', 'good');
      this.audio.playSFX('levelup', 0);
      this.saveGame();
    }
  }
  setSpawnPoint(key) {
    const [cx, cy] = String(key).split(',').map(Number);
    const ws = villageWaystone(cx, cy);
    if (!ws) return;
    this.setPoint = { x: ws.x, y: ws.y + 16, name: ws.name };
    this.villagesFound.add(ws.key);
    this.hud.toast('Spawn point set: ' + ws.name, 'gold');
    this.audio.playSFX('ascend', 0);
    this.saveGame();
    this.hud.closePanel();
  }
  travelTo(id) {
    const doTravel = () => {
      if (id === '-1' || id === -1) { this.player.x = SPAWN.x; this.player.y = SPAWN.y; }
      else if (id === 'point') { if (this.setPoint) { this.player.x = this.setPoint.x; this.player.y = this.setPoint.y; } }
      else if (typeof id === 'string' && id.startsWith('v:')) {
        const [cx, cy] = id.slice(2).split(',').map(Number);
        const ws = villageWaystone(cx, cy);
        if (ws) { this.player.x = ws.x; this.player.y = ws.y + 16; }
      }
      else {
        const b = this.buildings.buildings.find((bb) => bb.id === parseInt(id, 10));
        if (b) { this.player.x = b.x; this.player.y = b.y + 14; }
      }
      this.chunks.update(this.player.x, this.player.y);
      this.updateBiome();
      this.audio.playSFX('ascend', 0);
    };
    this.bridge.showMidgameAd(doTravel);
    if (!this.bridge.enabled) doTravel();
  }
  startFishing() {
    if (this.fishing || this.dead || this.panelOpen) return;
    const it = this.nearestInteractable();
    if (!it || it.kind !== 'fish') { this.hud.toast('Stand next to water to fish'); return; }
    const zoneStart = rand(0.5, 0.78);
    this.fishing = { t: 0, dir: 1, pos: 0, zoneStart, zoneEnd: zoneStart + 0.17, speed: rand(0.85, 1.15) };
    this.audio.playSFX('splash', 0);
  }
  stopFishing() { this.fishing = null; this.hud.setFishing(null); }
  fishingCatch() {
    const f = this.fishing; if (!f) return;
    this.stopFishing();
    const p = this.player;
    if (f.pos >= f.zoneStart && f.pos <= f.zoneEnd) {
      this.audio.playSFX('fish', 0);
      const roll = Math.random();
      if (roll < 0.05 + this.skills.perkTier('fishing') * 0.02) {
        this.player.gold += 40; this.giveItem('spirit_koi', 1);
        this.hud.toast('A SUNKEN CHEST and a Spirit Koi!', 'gold');
        this.gainXP('fishing', 30);
      } else if (roll < this.skills.rareFishChance() + 0.1) {
        this.giveItem('spirit_koi', 1);
        this.hud.toast('You caught a Spirit Koi!', 'good');
        this.gainXP('fishing', 22);
      } else {
        this.giveItem('fish', 1);
        this.hud.toast('You caught a Pixel Trout');
        this.gainXP('fishing', 12);
      }
      this.stats.fished++;
      this.vfx.burst(p.x, p.y - 8, '#4ef2ff', 10, 2);
    } else {
      this.audio.playSFX('splash', 0);
      this.hud.toast('It got away... watch the green zone');
      this.gainXP('fishing', 2);
    }
  }

  // ---------------- economy / crafting ----------------
  /** Minecraft-style hotbar selection: selecting a gear slot equips that
   *  gear; pressing the already-selected consumable slot again uses one. */
  selectHotbar(i) {
    const inv = this.inventory;
    if (i < 0 || i > 8) return;
    const was = inv.selected;
    inv.selected = i;
    const s = inv.slots[i];
    if (s && s.kind === 'gear') {
      if (inv.equip(s.uid)) { this.audio.playSFX('ui', 0); this.recalcMaxHp(); }
    } else if (s && s.kind === 'item' && was === i) {
      const it = ITEMS[s.id];
      if (it && (it.heal || it.buff || it.cure)) this.useItem(s.id);
    } else {
      this.audio.playSFX('ui', 0);
    }
  }

  useItem(id) {
    const it = ITEMS[id]; if (!it) return;
    const p = this.player;
    if (it.cure && p.poisonT <= 0) { this.hud.toast('No poison in your veins.'); return; }
    if (!this.inventory.remove(id, 1)) return;
    if (it.cure) { p.poisonT = 0; p.poisonTick = 0; this.vfx.text(p.x, p.y - 22, 'POISON CURED', '#8be66b'); }
    if (it.heal) { p.hp = Math.min(p.maxHp, p.hp + it.heal); this.vfx.damageNumber(p.x, p.y - 22, '+' + it.heal, 'heal'); }
    if (it.buff) p.buffs[it.buff.stat] = { mult: it.buff.mult, until: this.time + it.buff.secs * (1 + this.skills.perkTier('arcane') * 0.15) };
    this.audio.playSFX('potion', 0);
    if (this.hud.panel) this.hud.renderPanel();
  }
  craftRecipe(id) {
    const r = RECIPES.find((x) => x.id === id); if (!r) return;
    if (this.skills.level(r.skill) < r.lvl) { this.hud.toast('Mastery level too low'); return; }
    const cost = discountedCost(r.cost, this.skills.craftDiscount());
    if (!this.inventory.canAdd(r.out, r.count)) { this.hud.toast('Bag full — make room before crafting.'); return; }
    if (!this.inventory.pay(cost)) { this.audio.playSFX('error', 0); return; }
    this.inventory.add(r.out, r.count);
    this.stats.crafted++;
    this.gainXP(r.skill, 9);
    this.audio.playSFX('craft', 0);
    this.hud.toast(`Crafted: ${ITEMS[r.out].name}`, 'good');
  }
  forgeGear(kind, tierIdx) {
    if (!this.inventory.canAddGear()) { this.hud.toast('Bag full — make room before forging.'); return; }
    const cost = discountedCost(GEAR_BASES[kind].tiers[tierIdx].cost, this.skills.craftDiscount());
    if (!this.inventory.pay(cost)) { this.audio.playSFX('error', 0); this.hud.toast('Not enough materials'); return; }
    const gear = createGear(kind, tierIdx, Math.random, this.skills.rarityBonus() + this.luckMult());
    this.inventory.addGear(gear);
    this.lastForgedUid = gear.uid;
    this.stats.crafted++;
    this.gainXP('smithing', 12);
    this.audio.playSFX('craft', 0);
    this.hud.toast(`Forged ${gear.name} [${gear.rarity}]${gear.affixes.length ? ' · ' + gear.affixes.map((a) => a.text).join(', ') : ''}`, gear.rarity === 'mythic' || gear.rarity === 'astral' ? 'gold' : 'good');
    if (gear.rarity === 'mythic' || gear.rarity === 'astral') this.bridge.happytime();
  }
  repairGear(uid) {
    const g = this.inventory.gear.find((item) => item.uid === uid);
    if (!g || g.durability >= g.maxDurability) return;
    const mats = ['wood', 'copper_bar', 'iron_bar', 'gold_bar', 'astral_shard'];
    const material = mats[Math.min(4, Math.max(0, g.tier - 1))];
    const amount = g.tier >= 5 ? 2 : 1;
    if (!this.inventory.remove(material, amount)) { this.hud.toast(`Need ${amount} ${ITEMS[material].name} to repair.`); return; }
    g.durability = g.maxDurability;
    this.hud.toast(`${g.name} repaired to full durability.`, 'good');
    this.audio.playSFX('craft', 0);
    this.recalcMaxHp();
    if (this.hud.panel) this.hud.renderPanel();
  }
  currentTrader() {
    return (this.hud.special && this.hud.special.kind === 'shop' && this.hud.special.data) || this.merchant;
  }
  shopSell(id) {
    const base = SELL_PRICES[id]; if (!base) return;
    const tr = this.currentTrader();
    const bonus = tr.def && tr.def.buys.includes(id);
    if (this.inventory.remove(id, 1)) { this.player.gold += bonus ? Math.round(base * 1.5) : base; this.audio.playSFX('coin', 0); }
  }
  shopBuy(i) {
    const stock = (this.hud.special && this.hud.special.stock) || SHOP_STOCK;
    const s = stock[i]; if (!s) return;
    const p = this.player;
    if (!this.inventory.canAdd(s.item, 1)) { this.hud.toast('Bag full — make room before buying.'); return; }
    if (s.cur === 'gold' && p.gold >= s.price) { p.gold -= s.price; this.inventory.add(s.item, 1); this.audio.playSFX('coin', 0); }
    else if (s.cur === 'gem' && p.gems >= s.price) { p.gems -= s.price; this.inventory.add(s.item, 1); this.audio.playSFX('coin', 0); }
    else { this.audio.playSFX('error', 0); this.hud.toast('Not enough ' + s.cur); }
  }
  doAscend() {
    const gained = this.ascension.ascend(this.skills.totalLevel());
    if (gained === null) { this.hud.toast(`Need Total Mastery ${this.ascension.requirement()}`); return; }
    this.audio.playSFX('ascend', 0);
    this.bridge.happytime();
    this.vfx.shockwave(this.player.x, this.player.y, '#c792ff');
    this.hud.toast(`ASCENDED! ${worldRankName(this.ascension.worldTier)} · Tier ${this.ascension.worldTier} · +${gained} Astral Stars`, 'gold');
    this.saveGame();
    this.bridge.showMidgameAd(() => {});
  }
  rewarded(kind) {
    const grant = () => {
      if (kind === 'surge') { this.player.surgeUntil = this.time + 300; this.hud.toast('SURGE ACTIVE: 2x XP & drops for 5 min!', 'gold'); }
      if (kind === 'reroll') {
        const gear = this.inventory.gear.find((g) => g.uid === this.lastForgedUid) || this.inventory.equippedGear('weapon');
        if (!gear) { this.hud.toast('Forge or equip a weapon first'); return; }
        const fresh = createGear(gear.kind, gear.tier - 1, Math.random, this.luckMult());
        gear.affixes = fresh.affixes; gear.rarity = fresh.rarity; gear.baseValue = fresh.baseValue;
        this.hud.toast(`Rerolled: ${gear.name} [${gear.rarity}]`, 'gold');
        this.recalcMaxHp();
      }
    };
    if (!this.bridge.enabled || this.bridge.hasAdblock) { grant(); this.hud.toast('(Dev mode: reward granted without ad)'); return; }
    this.bridge.showRewardedAd({ onReward: grant, onDismiss: () => this.hud.toast('Reward skipped') });
  }

  // ---------------- building placement ----------------
  handleBuildClick(wx, wy) {
    const tx = Math.floor(wx / TILE), ty = Math.floor(wy / TILE);
    if (this.buildSelection === '__remove') {
      const b = this.buildings.removeAt(tx, ty);
      if (b) {
        for (const [id, n] of Object.entries(BUILD_DEFS[b.type].cost)) this.giveItem(id, n, b.x, b.y);
        if (b.storage) for (const [id, n] of Object.entries(b.storage)) this.giveItem(id, n, b.x, b.y);
        this.hud.toast(`Removed ${BUILD_DEFS[b.type].name}, materials refunded`);
        this.audio.playSFX('break', 0);
      }
      this.buildSelection = null;
      return;
    }
    const type = this.buildSelection;
    const def = BUILD_DEFS[type];
    if (isWater(tx, ty)) { this.hud.toast('Cannot build on water'); return; }
    if (!this.buildings.canPlace(tx, ty)) { this.hud.toast('That tile is occupied'); return; }
    if (this.chunks.nodeAtWorld(tx * TILE + 8, ty * TILE + 8, 8)) { this.hud.toast('Clear the resource first'); return; }
    if (!this.inventory.pay(def.cost)) { this.audio.playSFX('error', 0); this.hud.toast('Not enough materials'); this.buildSelection = null; return; }
    this.buildings.place(type, tx, ty);
    this.stats.placed++;
    this.gainXP('arcane', 4);
    if (!this.keys.has('ShiftLeft') && !this.keys.has('ShiftRight')) this.buildSelection = null;
  }
  buildGhost() {
    if (!this.buildSelection || this.buildSelection === '__remove') return null;
    let tx, ty;
    if (this.mouse.active) { tx = Math.floor(this.mouse.worldX / TILE); ty = Math.floor(this.mouse.worldY / TILE); }
    else { tx = Math.floor((this.player.x + this.player.aimX * 24) / TILE); ty = Math.floor((this.player.y + this.player.aimY * 24) / TILE); }
    const ok = !isWater(tx, ty) && this.buildings.canPlace(tx, ty);
    return { tx, ty, ok, type: this.buildSelection };
  }

  // ---------------- simulation ----------------
  _loop() {
    let last = performance.now();
    let acc = 0;
    const frame = (now) => {
      requestAnimationFrame(frame);
      let dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      if (this.hitStopT > 0) { this.hitStopT -= dt; this.vfx.update(dt); this._render(); return; }
      acc += dt;
      const step = 1 / 60;
      let n = 0;
      while (acc >= step && n < 5) { this._update(step); acc -= step; n++; }
      if (n === 5) acc = 0;
      this.vfx.update(dt);
      this._render(acc / step, dt);
      if (this.started) { this.hud.update(dt); this._pollMusicScene(dt); }
    };
    requestAnimationFrame(frame);
  }

  _update(dt) {
    if (!this.started || this.dead || this.panelOpen || this.pauseOverlay || this.adPaused) return;
    this.time += dt;
    this.timeOfDay += dt;
    const p = this.player;
    // Snapshot only for presentation; gameplay continues to use authoritative state.
    this.prevPlayer.x = p.x; this.prevPlayer.y = p.y;
    this.prevMerchant.x = this.merchant.x; this.prevMerchant.y = this.merchant.y;
    p.atkCd = Math.max(0, p.atkCd - dt); p.atkT = Math.max(0, p.atkT - dt);
    p.hurtT = Math.max(0, p.hurtT - dt); p.invulnT = Math.max(0, p.invulnT - dt);
    p.dashCd = Math.max(0, p.dashCd - dt);
    // bee/hornet venom: 2 HP every 0.5s until it runs out or is cured
    if (p.poisonT > 0 && !this.dead) {
      p.poisonT -= dt; p.poisonTick += dt;
      if (p.poisonTick >= 0.5) {
        p.poisonTick = 0; p.hp -= 2;
        this.vfx.damageNumber(p.x + (Math.random() * 10 - 5), p.y - 16, 2, 'hit');
        if (p.hp <= 0) { p.hp = 0; this.die(); }
      }
    }

    // fishing minigame runs on its own clock
    if (this.fishing) {
      const f = this.fishing;
      f.t += dt; f.pos += f.dir * f.speed * dt;
      if (f.pos > 1) { f.pos = 1; f.dir = -1; } if (f.pos < 0) { f.pos = 0; f.dir = 1; }
      this.hud.setFishing(f.pos, f.zoneStart, f.zoneEnd);
    }

    // movement
    let mx = 0, my = 0;
    if (!this.fishing) {
      if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) mx -= 1;
      if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) mx += 1;
      if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) my -= 1;
      if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) my += 1;
      mx += this.hud.joyX; my += this.hud.joyY;
      if (this.hud.touchAttack && p.atkCd <= 0) this.tryAttack();
    }
    const md = Math.hypot(mx, my);
    p.moving = md > 0.12;
    if (p.moving) {
      mx /= (md > 1 ? md : 1); my /= (md > 1 ? md : 1);
      p.aimX = mx; p.aimY = my;
      if (Math.abs(mx) > 0.1) p.faceLeft = mx < 0;
    }
    const inWater = isWater(Math.floor(p.x / TILE), Math.floor(p.y / TILE));
    let speed = 64 * this.skills.moveSpeedMult() * this.buffMult('speed') * (1 + this.inventory.gearStat('speedPct') / 100) * (inWater ? 0.55 : 1);
    if (p.dashT > 0) {
      p.dashT -= dt;
      speed = 215;
      mx = p.dashDirX; my = p.dashDirY;
      p.dashGhostT = (p.dashGhostT || 0) - dt;
      if (p.dashGhostT <= 0) {
        p.dashGhostT = 0.03;
        const img = this.sprites.frame('player', 'run', this.time, { flip: p.faceLeft });
        const sz = this.sprites.frameSize('player');
        this.vfx.ghost(p.x - sz.w / 2, p.y + 8 - sz.h, img, p.faceLeft);
      }
    }
    if (p.moving || p.dashT > 0) {
      const nx = p.x + mx * speed * dt, ny = p.y + my * speed * dt;
      if (!this.isBlocked(nx, p.y)) p.x = nx;
      if (!this.isBlocked(p.x, ny)) p.y = ny;
      if (p.moving && Math.random() < dt * 2.2) this.vfx.sparkle(p.x - mx * 6, p.y + 6, 'rgba(200,190,170,0.6)');
    }

    // world systems
    this.chunks.update(p.x, p.y);
    this.updateBiome();
    for (const chunk of this.chunks.chunks.values()) for (const node of chunk.nodes.values()) node.hitT = Math.max(0, node.hitT - dt);
    this.combat.update(dt, { player: p, vfx: this.vfx, audio: this.audio, isBlocked: (x, y) => this.buildings.isSolidAt(x, y), worldTier: this.ascension.worldTier });
    this.critters.update(dt, p);
    this.villagers.update(dt, p, { night: this.isNight() });
    this.traders.update(dt, p);
    if (!isDepth()) this.guardians.update(dt, { player: p, combat: this.combat, villagers: this.villagers.list, onDown: (g) => this.hud.toast(t('guardianDown'), 'bad') });
    this._updateVillageDiscovery(dt);
    // Keep ambient pressure on the simulation clock; spawnDirector applies its own
    // cooldown and safe-radius checks, while this hook respects player buildings.
    this.spawnDirectorT = (this.spawnDirectorT || 0) - dt;
    if (this.spawnDirectorT <= 0) {
      this.spawnDirectorT = 0.5;
      this.combat.hooks.isBlocked = (x, y) => this.isBlocked(x, y);
      this.combat.spawnDirector(p.x, p.y, this.ascension.worldTier, 0.5, this.dayFrac());
    }
    this.abilities.update(dt);
    // pending ability meteors: fuse burns, then the sky falls
    for (const m of this.pendingMeteors) {
      m.t -= dt;
      if (m.t <= 0 && !m.done) {
        m.done = true;
        const dmg = (26 + this.skills.level('smithing') * 2) * this.abilities.powerMult('meteor');
        const near = this.combat.hash.query(m.x, m.y, 60, []);
        for (const e of near) if (e.hp > 0 && Math.hypot(e.x - m.x, e.y - m.y) < 34 + e.radius) this.combat.damageEnemy(e, dmg, { source: 'player' });
        this.vfx.burst(m.x, m.y, '#ff9d5c', 26, 3, true);
        this.vfx.shockwave(m.x, m.y, '#ff9d5c');
        this.vfx.addShake(0, 1, 120);
        this.audio.playSFX('meteor', 0);
        this.hitStop(0.05);
      }
    }
    this.pendingMeteors = this.pendingMeteors.filter((m) => !m.done);
    this.buildings.update(dt, { player: p });
    this._updateMerchant(dt);
    this._updateDayEvents();
    this._updateWeather(dt);
    this._updateRipples(dt);

    // interact prompt
    const it = this.fishing ? null : this.nearestInteractable();
    this.hud.setInteract(it ? it.label : (this.buildSelection ? 'Click a tile to place · B for build menu' : null));
    this.currentTarget = (!this.buildSelection && it && it.kind === 'node') ? it.node : (this.chunks.nodeAtWorld(p.x + p.aimX * 20, p.y + p.aimY * 20, 24));

    // autosave
    this.saveT = (this.saveT || 0) + dt;
    if (this.saveT > 15) { this.saveT = 0; this.saveGame(); }
  }

  _updateMerchant(dt) {
    const m = this.merchant;
    m.wanderT -= dt;
    if (m.wanderT <= 0) {
      m.wanderT = rand(2.5, 5);
      const a = Math.random() * Math.PI * 2, r = rand(14, 62);
      m.wx = SPAWN.x + Math.cos(a) * r; m.wy = SPAWN.y + Math.sin(a) * r;
    }
    const dx = m.wx - m.x, dy = m.wy - m.y, d = Math.hypot(dx, dy);
    if (d > 3) { m.x += dx / d * 17 * dt; m.y += dy / d * 17 * dt; }
  }

  _updateDayEvents() {
    const dayNum = Math.floor(this.timeOfDay / DAY_LEN);
    const frac = this.dayFrac();
    if (this.isNight() && this.ambushNight !== dayNum && frac > 0.6) {
      this.ambushNight = dayNum;
      const count = 3 + this.ascension.worldTier;
      this.combat.spawnAmbush(this.player.x, this.player.y, count, this.ascension.worldTier);
      this.hud.toast('NIGHT AMBUSH! Defend yourself!', 'gold');
      this.audio.playSFX('boss', 0);
    }
    if (!isDepth() && this.isNight() && this.bossNight !== dayNum && frac > 0.68 && dayNum % 3 === 2 && !this.combat.boss) {
      this.bossNight = dayNum;
      const kind = (this.currentBiome && this.currentBiome.boss) || 'boss';
      const boss = this.combat.spawnBoss(this.player.x, this.player.y, this.ascension.worldTier, kind);
      this.hud.toast(`${boss ? boss.name : 'A WORLD BOSS'} AWAKENS!`, 'gold');
    }
  }

  _updateWeather(dt) {
    if (isDepth()) { this.weather = 'clear'; this.weatherLabel = ''; return; }
    this.weatherT -= dt;
    if (this.weatherT <= 0) {
      this.weatherT = rand(55, 95);
      const biome = this.currentBiome || biomeAt(Math.floor(this.player.x / TILE), Math.floor(this.player.y / TILE));
      const list = biome.weather;
      this.weather = list[Math.floor(Math.random() * list.length)];
      const labels = { clear: '', rain: '🌧 Rain', snow: '❄ Snow', blizzard: '🌨 Blizzard', embers: '🔥 Embers', fireflies: '✨ Fireflies', voidstorm: '🌀 Voidstorm' };
      this.weatherLabel = labels[this.weather] || '';
      if (this.weather === 'blizzard') this.hud.toast('A blizzard rolls over the tundra!');
    }
  }

  _updateRipples(dt) {
    const p = this.player;
    for (const r of this.ripples) {
      r.t -= dt;
      if (r.t <= 0) {
        r.t = rand(2, 5);
        // find a water tile near the player
        const tx = Math.floor(p.x / TILE) + Math.floor(rand(-6, 6));
        const ty = Math.floor(p.y / TILE) + Math.floor(rand(-6, 6));
        if (isWater(tx, ty)) { r.x = tx * TILE + 8; r.y = ty * TILE + 8; }
        else { r.x = -9999; r.y = -9999; }
      }
    }
  }

  _render(renderAlpha = 1, renderDt = 1 / 60) {
    const target = this.currentTarget;
    this.renderer.render({
      player: this.player, chunks: this.chunks, combat: this.combat, buildings: this.buildings,
      vfx: this.vfx, time: this.time, weather: this.weather, isNight: this.isNight(), dayFrac: this.dayFrac(),
      darkness: this.started ? this.darkness() : 0.25,
      ripples: this.ripples.filter((r) => r.x > -1000),
      meteors: this.pendingMeteors,
      biomeId: this.currentBiome ? this.currentBiome.id : 'meadow',
      inCave: isDepth(),
      buildGhost: this.started ? this.buildGhost() : null,
      targetNode: target || null,
      merchant: this.merchant, critters: this.critters, villagers: this.villagers, traders: this.traders, guardians: this.guardians, villagesFound: this.villagesFound, setPoint: this.setPoint,
      fx: (() => { const w = this.inventory.equippedGear('weapon'); return w && w.element ? ELEMENTS[w.element] : null; })(),
      weaponIcon: (() => { const w = this.inventory.equippedGear('weapon'); return w ? gearIconFor(w) : null; })(),
      prevPlayer: this.prevPlayer, prevMerchant: this.prevMerchant, renderAlpha, renderDt,
    });
  }
}

const game = new Game();
window.__aetheria = game; // debug/testing handle
game.boot();
