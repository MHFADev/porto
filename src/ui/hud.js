/**
 * DOM HUD: vitals, currencies, goal tracker, minimap, hotbar, toasts,
 * and every panel (bag & gear, crafting, mastery skills, building,
 * bounty board, merchant shop, chest, waystone travel, constellation).
 * Opening a panel pauses gameplay through the hooks from main.
 */
import { ITEMS, RECIPES, BUILD_DEFS, BUILD_ORDER, GEAR_BASES, RARITIES, SHOP_STOCK, SELL_PRICES, ELEMENTS, BLADES, gearIconFor , TRADER_PRICES, PRICE_CUR } from '../data/items.js';
import { SKILL_DEFS, CONSTELLATION, xpForLevel, worldRankName, masteryRank } from '../systems/skills.js';
import { ABILITY_DEFS, ABILITY_NODES } from '../systems/abilities.js';
import { biomeAt, isWater, TILE, CHUNK, groundAt, nodeAt, settlementAt } from '../world/generator.js';
import { caveEntranceAt } from '../world/caves.js';
import { villageWaystone } from '../world/villages.js';
import { portraitPath } from '../art/aiIcons.js';
import { t } from '../i18n.js';
import { HOTBAR_SLOTS, INVENTORY_SLOT_LIMIT } from '../systems/inventory.js';

const SKILL_SVG = { combat: 'sword', mining: 'pick', foraging: 'leaf', fishing: 'fish', smithing: 'hammer', arcane: 'star' };

const $ = (id) => document.getElementById(id);

export class HUD {
  constructor(hooks) {
    this.h = hooks; // {sprites, state(), actions:{...}, onPanelOpen, onPanelClose, sfx}
    this.panel = null; this.tab = 'bag';
    this.special = null; // {kind:'shop'|'chest'|'travel', data}
    this.joyX = 0; this.joyY = 0; this.touchAttack = false; this.touchDash = false;
    this._minimapT = 0;
    this._bagSel = null; // panel slot picked up for swapping (bag tab)
    this._bindStatic();
  }

  /** Draw a sprite at an integer multiple of its native size so every pixel stays square. */
  iconCanvas(key, scale = 2) {
    const c = document.createElement('canvas');
    const img = this.h.sprites.get(key);
    const sz = this.h.sprites.size(key);
    c.width = sz.w; c.height = sz.h;
    const g = c.getContext('2d'); g.imageSmoothingEnabled = false; g.drawImage(img, 0, 0);
    c.style.width = sz.w * scale + 'px'; c.style.height = sz.h * scale + 'px';
    c.classList.add('px-icon');
    return c;
  }
  iconHTML(key) { return `<span class="ic-slot" data-icon="${key}"></span>`; }
  fillIcons(root) {
    root.querySelectorAll('[data-icon]').forEach((el) => {
      const c = this.iconCanvas(el.dataset.icon, 2);
      if (el.dataset.icon.startsWith('blade_')) {
        const bl = BLADES.find((b) => 'blade_' + b.id === el.dataset.icon);
        if (bl) { c.classList.add('elem-glow'); c.style.setProperty('--glow', ELEMENTS[bl.element].glow); }
      }
      el.replaceWith(c);
    });
  }

  _bindStatic() {
    $('panel-close').addEventListener('click', () => this.closePanel());
    $('minimap').addEventListener('click', () => this.togglePanel('map'));
    $('panel-backdrop').addEventListener('click', (e) => { if (e.target === $('panel-backdrop')) this.closePanel(); });
    // joystick
    const joy = $('joystick'), knob = $('joystick-knob');
    let joyId = null;
    const setKnob = (dx, dy) => { knob.style.left = (32 + dx * 26) + 'px'; knob.style.top = (32 + dy * 26) + 'px'; };
    joy.addEventListener('pointerdown', (e) => { joyId = e.pointerId; joy.setPointerCapture(joyId); });
    joy.addEventListener('pointermove', (e) => {
      if (e.pointerId !== joyId) return;
      const r = joy.getBoundingClientRect();
      let dx = (e.clientX - (r.left + r.width / 2)) / (r.width / 2);
      let dy = (e.clientY - (r.top + r.height / 2)) / (r.height / 2);
      const d = Math.hypot(dx, dy); if (d > 1) { dx /= d; dy /= d; }
      this.joyX = dx; this.joyY = dy; setKnob(dx, dy);
    });
    const endJoy = (e) => { if (e.pointerId === joyId) { joyId = null; this.joyX = 0; this.joyY = 0; setKnob(0, 0); } };
    joy.addEventListener('pointerup', endJoy); joy.addEventListener('pointercancel', endJoy);
    const bindBtn = (id, down, up) => {
      const el = $(id);
      el.addEventListener('pointerdown', (e) => { e.preventDefault(); down(); });
      el.addEventListener('pointerup', () => up && up());
      el.addEventListener('pointercancel', () => up && up());
    };
    bindBtn('tbtn-attack', () => { this.touchAttack = true; }, () => { this.touchAttack = false; });
    bindBtn('tbtn-dash', () => { this.h.actions.touchAction('dash'); });
    bindBtn('tbtn-interact', () => { this.h.actions.touchAction('interact'); });
    bindBtn('tbtn-fish', () => { this.h.actions.touchAction('fish'); });
    bindBtn('tbtn-bag', () => { this.h.actions.touchAction('bag'); });
    if ('ontouchstart' in window || navigator.maxTouchPoints > 0) $('touch-controls').classList.remove('hidden');
  }

  /** Single-queue top-center banner (Bible 7.3): never stacks boxes. */
  toast(msg, cls = '') {
    if (!this._toastQ) this._toastQ = [];
    this._toastQ.push({ msg, cls });
    if (!this._toastBusy) this._nextToast();
  }
  _nextToast() {
    const q = this._toastQ || [];
    if (!q.length) { this._toastBusy = false; return; }
    this._toastBusy = true;
    const { msg, cls } = q.shift();
    const stack = $('toast-stack');
    stack.innerHTML = '';
    const el = document.createElement('div');
    el.className = 'toast ' + cls; el.textContent = msg;
    stack.appendChild(el);
    setTimeout(() => { el.style.opacity = '0'; el.style.transition = 'opacity .3s'; }, 2300);
    setTimeout(() => { el.remove(); this._nextToast(); }, 2650);
  }

  // ---------------- per-frame HUD refresh ----------------
  update(dt) {
    const S = this.h.state();
    const p = S.player;
    const hudRoot = $('hud');
    if (hudRoot) {
      hudRoot.classList.toggle('low-health', p.hp > 0 && p.hp / p.maxHp < 0.28);
      hudRoot.classList.toggle('hurt', p.hurtT > 0.18);
    }
    const reticle = $('aim-reticle');
    if (reticle && S.mouse && S.mouse.active && !this.panel) {
      reticle.classList.remove('hidden');
      reticle.style.left = `${S.mouse.x}px`;
      reticle.style.top = `${S.mouse.y}px`;
    } else if (reticle) reticle.classList.add('hidden');
    $('hp-fill').style.width = Math.max(0, p.hp / p.maxHp * 100) + '%';
    // white damage-trail bar (Bible 7.2): ghosts recent damage, then drains
    if (this._ghostHp === undefined || p.hp > this._ghostHp) this._ghostHp = p.hp;
    else this._ghostHp = Math.max(p.hp, this._ghostHp - dt * p.maxHp * 0.22);
    $('hp-ghost').style.width = Math.max(0, this._ghostHp / p.maxHp * 100) + '%';
    $('hp-text').textContent = Math.ceil(p.hp) + ' / ' + p.maxHp;
    const total = S.skills.totalLevel();
    const xpFrac = Math.min(1, (total % 5) / 5 + 0.0);
    $('xp-fill').style.width = (xpFrac * 100) + '%';
    $('xp-text').textContent = t('masteryLevel') + ' ' + total + ' · ' + worldRankName(S.ascension.worldTier) + ' ' + S.ascension.worldTier;
    $('cur-gold').textContent = p.gold;
    $('cur-gem').textContent = p.gems;
    $('cur-dust').textContent = p.dust;
    $('cur-rep').textContent = p.rep;
    // clock
    const dayLen = 240;
    const dayNum = Math.floor(S.timeOfDay / dayLen) + 1;
    const frac = (S.timeOfDay % dayLen) / dayLen;
    const isNight = frac > 0.55 && frac < 0.97;
    $('clock-icon').innerHTML = isNight ? '&#9790;' : '&#9728;';
    $('clock-text').textContent = t('day') + ' ' + dayNum + (isNight ? ' · ' + t('night') : frac > 0.45 ? ' · ' + t('dusk') : ' · ' + t('day'));
    const dial = $('dial-marker');
    if (dial) { dial.style.left = (frac * 100) + '%'; dial.innerHTML = isNight ? '&#9790;' : '&#9728;'; }
    $('weather-text').textContent = S.weatherLabel || '';
    // buffs
    const buffs = [];
    for (const [stat, b] of Object.entries(p.buffs)) if (b.until > S.time) buffs.push(`${stat} x${b.mult} ${Math.ceil(b.until - S.time)}s`);
    if (p.surgeUntil > S.time) buffs.push(`SURGE x2 XP ${Math.ceil(p.surgeUntil - S.time)}s`);
    $('buff-tray').innerHTML = buffs.map((b) => `<span class="buff-chip">${b}</span>`).join('');
    // boss bar (v1.5: AI portrait in an ornate frame)
    if (S.boss) {
      $('boss-bar').classList.remove('hidden');
      $('boss-name').textContent = S.boss.name;
      $('boss-fill').style.width = Math.max(0, S.boss.hp / S.boss.maxHp * 100) + '%';
      const pp = portraitPath(S.boss.kind || 'boss');
      const bp = $('boss-portrait');
      if (pp && bp && bp.getAttribute('src') !== pp) bp.src = pp;
    } else $('boss-bar').classList.add('hidden');
    this._renderGoals(S);
    this._renderHotbar(S);
    this._renderAbilityBar(S);
    this._minimapT -= dt;
    if (this._minimapT <= 0) { this._minimapT = 0.3; this._drawMinimap(S); const ce = $('coords'); if (ce && S.coords) { const txt = `X ${S.coords.x} · Y ${S.coords.y} · Z ${S.coords.z}`; if (ce.textContent !== txt) ce.textContent = txt; } }
    if (this.panel) this._panelTick = (this._panelTick || 0) + dt;
  }

  _renderGoals(S) {
    const st = S.stats, inv = S.inventory;
    const goals = [
      { label: t('chopTree'), done: (st.chopped || 0) >= 1, prog: `${Math.min(1, st.chopped || 0)}/1` },
      { label: t('mineCopper'), done: inv.count('copper_ore') + (st.mined || 0) >= 1 && (st.mined || 0) >= 1, prog: `${Math.min(1, st.mined || 0)}/1` },
      { label: t('defeatMonsters'), done: (st.kills || 0) >= 3, prog: `${Math.min(3, st.kills || 0)}/3` },
      { label: t('healthPotion'), done: inv.count('potion_hp') >= 1 || (st.crafted || 0) >= 1, prog: inv.count('potion_hp') >= 1 ? (t('bagGear')) : (t('craft') + '/' + t('shop')) },
      { label: t('unlockAbility'), done: ABILITY_DEFS.some((d) => S.abilities && S.abilities.unlocked(d, S.skills)), prog: t('mastery') },
      { label: t('placeBuilding'), done: (st.placed || 0) >= 1, prog: `${Math.min(1, st.placed || 0)}/1` },
      { label: t('openChest'), done: (st.chests || 0) >= 1, prog: `${Math.min(1, st.chests || 0)}/1` },
      { label: t('reachMastery'), done: S.skills.totalLevel() >= 15, prog: `${S.skills.totalLevel()}/15` },
      { label: t('ascendTier'), done: S.ascension.worldTier >= 2, prog: `${worldRankName(S.ascension.worldTier)} ${S.ascension.worldTier}` },
    ];
    const show = [];
    let lastDone = null;
    for (const g of goals) { if (g.done) lastDone = g; else if (show.length < 3) show.push(g); }
    const rows = [];
    if (lastDone && show.length) rows.push(`<div class="goal done">✔ ${lastDone.label}</div>`);
    for (const g of show) rows.push(`<div class="goal">▸ ${g.label} <span class="gp">${g.prog}</span></div>`);
    if (!show.length) rows.push(`<div class="goal done">✔ ${t('wildsYours')}</div>`);
    $('goal-tracker').innerHTML = `<div class="g-title">${t('goals')}</div>` + rows.join('');
  }

  /** One hotbar/bag cell's visual model from a real inventory slot. */
  _slotCell(inv, idx) {
    const s = inv.slots[idx];
    if (!s) return { empty: true };
    if (s.kind === 'gear') {
      const g = inv.slotGear(idx);
      if (!g) return { empty: true };
      return { icon: gearIconFor(g), gear: g, dur: g.maxDurability ? g.durability / g.maxDurability : 0, glow: g.element ? ELEMENTS[g.element].glow : null };
    }
    const it = ITEMS[s.id];
    if (!it) return { empty: true };
    return { icon: it.icon, item: s.id, count: s.n };
  }

  _renderHotbar(S) {
    const inv = S.inventory;
    const cells = [];
    for (let i = 0; i < HOTBAR_SLOTS; i++) cells.push(this._slotCell(inv, i));
    const hb = $('hotbar');
    let sig = 'sel' + inv.selected + '|' + cells.map((c) => c.empty ? '_' : (c.icon || '') + (c.count || '') + (c.gear ? Math.round((c.dur || 0) * 20) : '')).join('|');
    if (S.buildSelection) sig += '|B' + S.buildSelection;
    if (this._hbSig === sig) return;
    this._hbSig = sig;
    hb.innerHTML = '';
    cells.forEach((c, i) => {
      const el = document.createElement('div');
      el.className = 'slot' + (c.empty ? ' empty' : '') + (inv.selected === i ? ' sel' : '');
      if (!c.empty) {
        const ic = this.iconCanvas(c.icon, 2);
        if (c.glow) { ic.classList.add('elem-glow'); ic.style.setProperty('--glow', c.glow); }
        el.appendChild(ic);
        if (c.count > 1) { const n = document.createElement('span'); n.className = 'cnt'; n.textContent = c.count; el.appendChild(n); }
        if (c.gear) {
          const d = document.createElement('span');
          d.className = 'dur' + (c.dur <= 0.25 ? ' low' : '');
          d.innerHTML = `<i style="width:${Math.max(0, Math.round(c.dur * 100))}%"></i>`;
          el.appendChild(d);
        }
      }
      const k = document.createElement('span'); k.className = 'key'; k.textContent = '' + (i + 1); el.appendChild(k);
      el.addEventListener('click', () => this.h.actions.selectSlot(i));
      hb.appendChild(el);
    });
    if (S.buildSelection) {
      const def = BUILD_DEFS[S.buildSelection];
      const el = document.createElement('div');
      el.className = 'slot sel';
      el.appendChild(this.iconCanvas(def.icon, 2));
      const k = document.createElement('span'); k.className = 'key'; k.textContent = 'B'; el.appendChild(k);
      hb.appendChild(el);
    }
  }

  _drawMinimap(S) {
    const c = $('minimap'); if (!c) return;
    const ctx = c.getContext('2d');
    const ptx = Math.floor(S.player.x / TILE), pty = Math.floor(S.player.y / TILE);
    const R = 30;
    const TREES = new Set(['tree', 'tree_hive', 'pine', 'deserttree', 'swamptree', 'voidtree', 'hitree', 'lotree']);
    for (let y = 0; y < 60; y++) for (let x = 0; x < 60; x++) {
      const tx = ptx - R + x, ty = pty - R + y;
      const g = groundAt(tx, ty);
      ctx.fillStyle = g.caveWall ? '#0d0a08' : g.water ? g.biome.waterRamp[2] : g.cave ? '#241d16' : g.dirt ? g.biome.dirt[1] : g.biome.ground[2 + g.variant];
      ctx.fillRect(x * 2, y * 2, 2, 2);
      if (!g.water && !g.cave) { const nt = nodeAt(tx, ty); if (nt && TREES.has(nt)) { ctx.fillStyle = 'rgba(14,38,18,0.9)'; ctx.fillRect(x * 2, y * 2, 2, 1); } }
    }
    const pcx = Math.floor(ptx / CHUNK), pcy = Math.floor(pty / CHUNK);
    for (let cx = pcx - 2; cx <= pcx + 2; cx++) for (let cy = pcy - 2; cy <= pcy + 2; cy++) {
      const st = settlementAt(cx, cy);
      if (st) {
        const x = (cx * CHUNK + 8 - ptx + R) * 2, y = (cy * CHUNK + 8 - pty + R) * 2;
        if (x >= 0 && y >= 0 && x < 120 && y < 120) { ctx.fillStyle = '#ffc94d'; ctx.fillRect(x - 2, y - 2, 5, 5); ctx.fillStyle = '#fff3c9'; ctx.fillRect(x - 1, y - 1, 3, 3); }
      }
      const ce = caveEntranceAt(cx, cy);
      if (ce) {
        const x = (ce.tx - ptx + R) * 2, y = (ce.ty - pty + R) * 2;
        if (x >= 0 && y >= 0 && x < 120 && y < 120) { ctx.fillStyle = '#c9a86a'; ctx.fillRect(x - 2, y - 2, 5, 5); ctx.fillStyle = '#120c08'; ctx.fillRect(x - 1, y - 1, 3, 3); }
      }
    }
    ctx.fillStyle = '#ffc94d';
    for (const b of S.buildings.buildings) {
      const x = (Math.floor(b.x / TILE) - ptx + R) * 2, y = (Math.floor(b.y / TILE) - pty + R) * 2;
      if (x >= 0 && y >= 0 && x < 120 && y < 120) { ctx.fillStyle = b.type === 'waystone' ? '#4ef2ff' : '#ffc94d'; ctx.fillRect(x - 1, y - 1, 3, 3); }
    }
    if (S.merchant) { // gold merchant icon (Bible 7.3 minimap)
      const x = (Math.floor(S.merchant.x / TILE) - ptx + R) * 2, y = (Math.floor(S.merchant.y / TILE) - pty + R) * 2;
      if (x >= 0 && y >= 0 && x < 120 && y < 120) { ctx.fillStyle = '#ffd875'; ctx.fillRect(x - 1, y - 1, 3, 3); ctx.fillStyle = '#8a5a12'; ctx.fillRect(x, y, 1, 1); }
    }
    if (S.boss) { // pulsing boss skull marker
      const x = (Math.floor(S.boss.x / TILE) - ptx + R) * 2, y = (Math.floor(S.boss.y / TILE) - pty + R) * 2;
      if (x >= 0 && y >= 0 && x < 120 && y < 120) { ctx.fillStyle = '#e07bff'; const s = (S.time % 1) < 0.5 ? 4 : 3; ctx.fillRect(x - 1, y - 1, s, s); }
    }
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(59, 59, 3, 3);
    ctx.fillStyle = '#120e16';
    ctx.fillRect(60, 60, 1, 1);
  }

  /** Big map: a 230-tile survey of the surrounding world — terrain,
   * forests, settlements with names, cave mouths, your set point. */
  _mapHTML(S) {
    const ptx = Math.floor(S.player.x / TILE), pty = Math.floor(S.player.y / TILE);
    const cacheKey = `${Math.floor(ptx / 8)},${Math.floor(pty / 8)},${S.inCave ? 1 : 0}`;
    if (!this._mapCache || this._mapCache.key !== cacheKey) {
      const cv = document.createElement('canvas'); cv.width = 460; cv.height = 460;
      const ctx = cv.getContext('2d');
      const R = 115, TREES = new Set(['tree', 'tree_hive', 'pine', 'deserttree', 'swamptree', 'voidtree', 'hitree', 'lotree']);
      for (let y = 0; y < 115; y++) for (let x = 0; x < 115; x++) {
        const tx = ptx - R + x * 2, ty = pty - R + y * 2;
        const g = groundAt(tx, ty);
        ctx.fillStyle = g.caveWall ? '#0d0a08' : g.water ? g.biome.waterRamp[2] : g.cave ? '#241d16' : g.dirt ? g.biome.dirt[1] : g.biome.ground[2 + g.variant];
        ctx.fillRect(x * 4, y * 4, 4, 4);
        if (!g.water && !g.cave) { const nt = nodeAt(tx, ty); if (nt && TREES.has(nt)) { ctx.fillStyle = 'rgba(14,38,18,0.9)'; ctx.fillRect(x * 4, y * 4, 4, 2); } }
      }
      const toPx = (tx, ty) => [(tx - ptx + R) * 2, (ty - pty + R) * 2];
      const pcx = Math.floor(ptx / CHUNK), pcy = Math.floor(pty / CHUNK);
      ctx.font = 'bold 10px sans-serif'; ctx.textAlign = 'center';
      const named = new Set();
      for (let cx = pcx - 8; cx <= pcx + 8; cx++) for (let cy = pcy - 8; cy <= pcy + 8; cy++) {
        const st = settlementAt(cx, cy);
        if (st) {
          const [x, y] = toPx(cx * CHUNK + 8, cy * CHUNK + 8);
          if (x < -20 || y < -20 || x > 480 || y > 480) continue;
          ctx.fillStyle = '#ffc94d'; ctx.fillRect(x - 3, y - 3, 7, 7);
          ctx.fillStyle = '#fff3c9'; ctx.fillRect(x - 1, y - 1, 3, 3);
          // one label per settlement name — a village spans several chunks
          if (!named.has(st.name) && x > 46 && x < 414 && y > 14) {
            named.add(st.name);
            ctx.fillStyle = 'rgba(10,6,3,0.85)'; ctx.fillText(st.name, x + 1, y - 6);
            ctx.fillStyle = '#ffe9a8'; ctx.fillText(st.name, x, y - 7);
          }
        }
        const ce = caveEntranceAt(cx, cy);
        if (ce) {
          const [x, y] = toPx(ce.tx, ce.ty);
          if (x < 0 || y < 0 || x > 460 || y > 460) continue;
          ctx.fillStyle = '#c9a86a'; ctx.fillRect(x - 3, y - 3, 7, 7);
          ctx.fillStyle = '#120c08'; ctx.fillRect(x - 2, y - 2, 5, 5);
        }
      }
      if (S.setPoint) {
        const [x, y] = toPx(Math.floor(S.setPoint.x / TILE), Math.floor(S.setPoint.y / TILE));
        if (x >= 0 && y >= 0 && x < 460 && y < 460) { ctx.fillStyle = '#4ef2ff'; ctx.fillRect(x - 2, y - 6, 4, 12); ctx.fillRect(x - 6, y - 2, 12, 4); }
      }
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(230, 230, 5, 0, 6.29); ctx.fill();
      ctx.fillStyle = '#c0392b'; ctx.beginPath(); ctx.arc(230, 230, 3, 0, 6.29); ctx.fill();
      this._mapCache = { key: cacheKey, url: cv.toDataURL() };
    }
    const biomeName = S.inCave ? 'The Sunken Deep' : (biomeAt(Math.floor(S.player.x / TILE), Math.floor(S.player.y / TILE)).name);
    return `<div class="map-wrap"><img src="${this._mapCache.url}" alt="World map"><div class="map-coords">X ${S.coords.x} · Y ${S.coords.y} · Z ${S.coords.z} — ${biomeName}</div><div class="map-legend">◆ gold square: village / city &nbsp;·&nbsp; ◆ brown ring: cave entrance &nbsp;·&nbsp; ✚ cyan: your set point &nbsp;·&nbsp; ● red: you<br>Dark green flecks are forests. The map surveys 230 tiles around you and refreshes as you travel.</div></div>`;
  }

  refreshAbilityBar() { this._abSig = null; }
  _renderAbilityBar(S) {
    const bar = $('ability-bar'); if (!bar || !S.abilities) return;
    const A = S.abilities;
    const sig = ABILITY_DEFS.map((d) => {
      const un = A.unlocked(d, S.skills);
      return (un ? '1' : '0') + A.level(d.id) + Math.round(A.cooldownFrac(d.id) * 12);
    }).join('|');
    if (this._abSig === sig) return;
    this._abSig = sig;
    bar.innerHTML = '';
    for (const d of ABILITY_DEFS) {
      const un = A.unlocked(d, S.skills);
      const el = document.createElement('div');
      el.className = 'ab-slot' + (un ? '' : ' locked');
      el.title = un ? `${d.name} (${d.key}) - ${d.desc}` : `${d.name}: unlocks at ${SKILL_DEFS[d.skill].name} Lv ${d.req}`;
      el.innerHTML = `<span class="ic"><img class="ab-ico" src="${window.__U('assets/ui/ui_ab_' + d.id + '.png')}" alt=""></span><span class="key">${d.key}</span>` +
        (un ? `<span class="lvl">Lv${A.level(d.id)}</span>` : `<span class="req">LV${d.req}</span>`);
      if (un && A.cooldownLeft(d.id) > 0) {
        const cd = document.createElement('div');
        cd.className = 'cd'; cd.style.height = (A.cooldownFrac(d.id) * 100) + '%';
        el.appendChild(cd);
        const t = document.createElement('span');
        t.className = 'cdt'; t.textContent = Math.ceil(A.cooldownLeft(d.id));
        el.appendChild(t);
      }
      el.addEventListener('click', () => this.h.actions.castAbility(d.id));
      bar.appendChild(el);
    }
  }

  showBiome(name) {
    const el = $('biome-banner');
    el.textContent = name; el.classList.add('show');
    clearTimeout(this._biomeT);
    this._biomeT = setTimeout(() => el.classList.remove('show'), 2600);
  }
  setInteract(text) {
    const el = $('interact-prompt');
    if (!text) { el.classList.add('hidden'); return; }
    el.textContent = text; el.classList.remove('hidden');
  }
  setFishing(frac, zoneStart, zoneEnd) {
    const ui = $('fishing-ui');
    if (frac === null) { ui.classList.add('hidden'); return; }
    ui.classList.remove('hidden');
    $('fish-marker').style.left = (frac * 100) + '%';
    const z = $('fish-zone');
    z.style.left = (zoneStart * 100) + '%'; z.style.width = ((zoneEnd - zoneStart) * 100) + '%';
  }

  // ---------------- panels ----------------
  openPanel(tab = 'bag') {
    this.tab = tab; this.special = null;
    this.panel = true;
    $('panel-backdrop').classList.remove('hidden');
    this.h.onPanelOpen();
    this.renderPanel();
  }
  openSpecial(kind, data) {
    this.special = { kind, data }; this.panel = true;
    $('panel-backdrop').classList.remove('hidden');
    this.h.onPanelOpen();
    this.renderPanel();
  }
  closePanel() {
    if (!this.panel) return;
    this.panel = false; this.special = null;
    $('panel-backdrop').classList.add('hidden');
    this.h.onPanelClose();
  }
  togglePanel(tab) { if (this.panel && !this.special) this.closePanel(); else this.openPanel(tab); }

  renderPanel() {
    if (!this.panel) return;
    const S = this.h.state();
    const tabsEl = $('panel-tabs');
    if (this.special) {
      tabsEl.innerHTML = '';
      $('panel-title').textContent = this.special.kind === 'shop'
        ? ((this.special.data && this.special.data.def) ? this.special.data.def.name.toUpperCase() + ' — ' + (this.special.data.def.title || 'SHOP').toUpperCase() : 'WANDERING MERCHANT')
        : this.special.kind === 'chest' ? 'STORAGE CHEST' : 'WAYSTONE TRAVEL';
      $('panel-body').innerHTML = this.special.kind === 'shop' ? this._shopHTML(S) : this.special.kind === 'chest' ? this._chestHTML(S) : this._travelHTML(S);
    } else {
      const tabs = [['bag', 'BAG & GEAR'], ['craft', 'CRAFT'], ['skills', 'MASTERY'], ['abilities', 'ABILITIES'], ['build', 'BUILD'], ['bounties', 'BOUNTIES'], ['stars', 'ASCENSION'], ['map', 'MAP']];
      tabsEl.innerHTML = tabs.map(([id, label]) => `<button class="ptab ${this.tab === id ? 'sel' : ''}" data-tab="${id}">${label}</button>`).join('');
      tabsEl.querySelectorAll('[data-tab]').forEach((b) => b.addEventListener('click', () => { this.tab = b.dataset.tab; this.h.sfx('ui'); this.renderPanel(); }));
      $('panel-title').textContent = tabs.find(([id]) => id === this.tab)[1];
      const body = { bag: () => this._bagHTML(S), craft: () => this._craftHTML(S), skills: () => this._skillsHTML(S), abilities: () => this._abilitiesHTML(S), build: () => this._buildHTML(S), bounties: () => this._bountiesHTML(S), stars: () => this._starsHTML(S), map: () => this._mapHTML(S) };
      $('panel-body').innerHTML = body[this.tab]();
    }
    this.fillIcons($('panel-body'));
    this._bindPanelButtons(S);
  }

  _bindPanelButtons(S) {
    const A = this.h.actions;
    const bind = (sel, fn) => document.querySelectorAll(sel).forEach((el) => el.addEventListener('click', () => { fn(el); this.renderPanel(); }));
    bind('[data-use]', (el) => A.useItem(el.dataset.use));
    bind('[data-slot]', (el) => this._slotClick(parseInt(el.dataset.slot, 10)));
    bind('[data-equip]', (el) => A.equipGear(parseInt(el.dataset.equip, 10)));
    bind('[data-repair]', (el) => A.repairGear(parseInt(el.dataset.repair, 10)));
    bind('[data-sellgear]', (el) => A.sellGear(parseInt(el.dataset.sellgear, 10)));
    bind('[data-craft]', (el) => A.craft(el.dataset.craft));
    bind('[data-forge]', (el) => A.craftGear(el.dataset.forge, parseInt(el.dataset.tier, 10)));
    bind('[data-build]', (el) => { A.selectBuild(el.dataset.build); this.closePanel(); });
    bind('[data-accept]', (el) => A.acceptBounty(parseInt(el.dataset.accept, 10)));
    bind('[data-claim]', (el) => A.claimBounty(parseInt(el.dataset.claim, 10)));
    bind('[data-reroll]', () => A.rerollBounties());
    bind('[data-buy]', (el) => A.shopBuy(parseInt(el.dataset.buy, 10)));
    bind('[data-sell]', (el) => A.shopSell(el.dataset.sell));
    bind('[data-take]', (el) => A.chestTake(el.dataset.take));
    bind('[data-travel]', (el) => { A.travelTo(el.dataset.travel); this.closePanel(); });
    bind('[data-setpoint]', (el) => { A.setPoint(el.dataset.setpoint); });
    bind('[data-ascend]', () => A.ascend());
    bind('[data-star]', (el) => A.buyStar(el.dataset.star));
    bind('[data-rewarded]', (el) => A.rewarded(el.dataset.rewarded));
    bind('[data-ability]', (el) => { A.castAbility(el.dataset.ability); this.closePanel(); });
    bind('[data-upgrade-ability]', (el) => A.upgradeAbility(el.dataset.upgradeAbility, el.dataset.node));
    bind('[data-infuse]', (el) => A.infuse(el.dataset.infuse));
    bind('[data-blade]', (el) => A.forgeBlade(el.dataset.blade));
  }

  _abilitiesHTML(S) {
    const A = S.abilities;
    let html = `<div class="ability-tree-intro"><b>ABILITY CONSTELLATIONS</b><span>Spend Astral Dust to light branches. Dust: <strong>${S.player.dust}</strong></span></div>`;
    for (const d of ABILITY_DEFS) {
      const un = A.unlocked(d, S.skills), pr = A.progress(d.id), nodes = ABILITY_NODES[d.id] || [];
      html += `<section class="ability-tree ${un ? '' : 'tree-locked'}"><header><img class="ab-ico sm" src="${window.__U('assets/ui/ui_ab_' + d.id + '.png')}" alt=""><div class="grow"><b>${d.name}</b><div class="sub">${d.desc}</div><div class="ability-xp"><i style="width:${Math.min(100, pr.xp / pr.need * 100)}%"></i></div><small>ABILITY LV ${pr.level} · ${un ? 'READY TO GROW' : `LOCKED · ${SKILL_DEFS[d.skill].name} LV ${d.req}`}</small></div><button class="px-btn small-btn" data-ability="${d.id}" ${un && A.cooldownLeft(d.id) <= 0 ? '' : 'disabled'}>CAST ${d.key}</button></header>`;
      html += `<div class="constellation"><div class="const-line l1"></div><div class="const-line l2"></div><div class="const-line l3"></div>`;
      nodes.forEach((n, i) => { const lv=A.nodeLevel(d.id,n.id), cost=A.nodeCost(d.id,n.id), ok=un && A.canUpgrade(d.id,n.id,S.player.dust); html += `<div class="const-node n${i} ${lv ? 'lit' : ''} ${n.requires && !A.nodeLevel(d.id,n.requires) ? 'blocked' : ''}"><button data-upgrade-ability="${d.id}" data-node="${n.id}" ${ok ? '' : 'disabled'}><span>${lv ? '✦' : '◇'}</span><b>${n.name}</b><em>${lv}/${n.max}</em></button><small>${n.desc}<br>${lv >= n.max ? 'MAXED' : `COST ${cost} DUST`}</small></div>`; });
      html += `</div></section>`;
    }
    return html;
  }

  /** Bag-grid click: pick a slot up, click another to swap; clicking a
   *  selected consumable again uses one. */
  _slotClick(idx) {
    const inv = this.h.state().inventory;
    if (this._bagSel === idx) {
      const c = this._slotCell(inv, idx);
      this._bagSel = null;
      if (c.item) { const it = ITEMS[c.item]; if (it && (it.heal || it.buff || it.cure)) this.h.actions.useItem(c.item); }
      return;
    }
    if (this._bagSel == null) { this._bagSel = idx; this.h.sfx('ui'); return; }
    inv.swapSlots(this._bagSel, idx);
    this._bagSel = null;
    this.h.sfx('ui');
  }

  _slotGridHTML(inv, from, to) {
    let out = '';
    for (let i = from; i < to; i++) {
      const c = this._slotCell(inv, i);
      const psel = this._bagSel === i ? ' psel' : '';
      const hsel = i < HOTBAR_SLOTS && inv.selected === i ? ' hsel' : '';
      if (c.empty) { out += `<div class="inv-cell empty${psel}${hsel}" data-slot="${i}"></div>`; continue; }
      const dur = c.gear ? `<span class="dur${c.dur <= 0.25 ? ' low' : ''}"><i style="width:${Math.max(0, Math.round(c.dur * 100))}%"></i></span>` : '';
      const cnt = c.count > 1 ? `<span class="cnt">${c.count}</span>` : '';
      out += `<div class="inv-cell${psel}${hsel}" data-slot="${i}"><span class="ic-slot" data-icon="${c.icon}"></span>${cnt}${dur}</div>`;
    }
    return out;
  }

  _bagHTML(S) {
    const inv = S.inventory;
    const occupied = inv.usedSlots();
    const full = occupied >= INVENTORY_SLOT_LIMIT;
    let html = `<h3 class="px-h">INVENTORY <span class="sub">${occupied}/${INVENTORY_SLOT_LIMIT} SLOTS${full ? ' · FULL' : ''}</span></h3>`;
    if (full) html += '<div class="note">Bag full. Store, sell, or use items before collecting more; loose loot despawns after a short time, so clear space soon.</div>';
    if (!occupied) html += '<div class="note">Your bag is empty. Chop, mine and fish to fill it — new finds land in the hotbar first, like Minecraft.</div>';
    html += `<div class="inv-label">HOTBAR <span class="sub">keys 1–9 · scroll to switch · click a slot, click another to swap</span></div><div class="inv-grid">${this._slotGridHTML(inv, 0, HOTBAR_SLOTS)}</div>`;
    html += `<div class="inv-label">BAG</div><div class="inv-grid">${this._slotGridHTML(inv, HOTBAR_SLOTS, INVENTORY_SLOT_LIMIT)}</div>`;
    if (this._bagSel != null) {
      const c = this._slotCell(inv, this._bagSel);
      if (c.gear) html += `<div class="note">Selected: <b>${c.gear.name}</b> — equip, repair or sell it in the GEAR list below. Click another slot to swap places.</div>`;
      else if (c.item) { const it = ITEMS[c.item]; const use = it.heal || it.buff || it.cure ? ` <button class="px-btn small-btn" data-use="${c.item}">USE</button>` : ''; html += `<div class="note">Selected: <b>${it.name}</b> x${c.count} — ${it.desc}${use}</div>`; }
    }
    html += '<h3 class="px-h">GEAR (click to equip · sell for gold)</h3>';
    if (!inv.gear.length) html += '<div class="note">No gear yet. Craft gear in the CRAFT tab or find it in chests.</div>';
    html += inv.gear.map((g) => {
      const equipped = inv.equipped[g.slot] === g.uid;
      const aff = g.affixes.map((a) => `<div class="perk">✦ ${a.text}</div>`).join('');
      const el = g.element ? ELEMENTS[g.element] : null;
      const elLine = el ? `<div class="perk" style="color:${el.glow}">◆ ${el.name} — ${el.desc}</div>` : '';
      const tierTag = g.blade ? 'TIER VI · LEGENDARY BLADE' : 'TIER ' + ['I', 'II', 'III', 'IV', 'V'][g.tier - 1];
      return `<div class="row bord-${g.rarity}">${this.iconHTML(gearIconFor(g))}<div class="grow"><span class="nm rar-${g.rarity}">${g.name}</span> <span class="sub">${RARITIES[g.rarity].name} · ${tierTag} · ${GEAR_BASES[g.kind].stat} ${g.baseValue}</span>${elLine}${aff}</div>
      <div class="sub durability ${g.durability <= g.maxDurability * 0.25 ? 'low' : ''}">DURABILITY ${g.durability}/${g.maxDurability}</div>
      ${equipped ? '<span class="perk">EQUIPPED</span>' : `<button class="px-btn small-btn" data-equip="${g.uid}" ${g.durability <= 0 ? 'disabled' : ''}>EQUIP</button>`}
      ${g.durability < g.maxDurability ? `<button class="px-btn small-btn" data-repair="${g.uid}">REPAIR</button>` : ''}
      <button class="px-btn small-btn" data-sellgear="${g.uid}">SELL</button></div>`;
    }).join('');
    return html;
  }

  _craftHTML(S) {
    const inv = S.inventory, skills = S.skills;
    let html = '<h3 class="px-h">CONSUMABLES & SMELTING (Smithing discounts & rarity luck apply)</h3>';
    html += RECIPES.map((r) => {
      const cost = Object.entries(r.cost).map(([id, n]) => `${ITEMS[id].name} x${n}`).join(', ');
      const afford = inv.canAfford(r.cost) && skills.level(r.skill) >= r.lvl;
      return `<div class="row"><div class="grow"><span class="nm">${r.label}</span><div class="sub">Needs ${SKILL_DEFS[r.skill].name} Lv ${r.lvl} · ${cost}</div></div>
      <button class="px-btn small-btn" data-craft="${r.id}" ${afford ? '' : 'disabled'}>CRAFT</button></div>`;
    }).join('');
    html += '<h3 class="px-h">FORGE GEAR (rarity & affixes are rolled)</h3>';
    for (const [kind, base] of Object.entries(GEAR_BASES)) {
      html += base.tiers.map((t, i) => {
        const cost = Object.entries(t.cost).map(([id, n]) => `${ITEMS[id].name} x${n}`).join(', ');
        const afford = inv.canAfford(t.cost) && inv.canAddGear();
        const icon = kind === 'ring' ? 'icon_ring_t' + i : `icon_${kind}_t${i}`;
        return `<div class="row">${this.iconHTML(icon)}<div class="grow"><span class="nm">${t.label} ${base.name}</span> <span class="sub">TIER ${['I', 'II', 'III', 'IV', 'V'][i]}</span><div class="sub">${base.stat} ${t.base} · ${cost}</div></div>
        <button class="px-btn small-btn" data-forge="${kind}" data-tier="${i}" ${afford ? '' : 'disabled'}>FORGE</button></div>`;
      }).join('');
    }
    // ---- elemental infusion (v1.2) ----
    const w = inv.equippedGear('weapon');
    html += '<h3 class="px-h">ELEMENTAL INFUSION — ' + (w ? `equipped: ${w.name}${w.element ? ' (' + ELEMENTS[w.element].name + ')' : ''}` : 'equip a sword first') + '</h3>';
    html += '<div class="note">Infuse your equipped sword with one of the 20 elements: a flat damage bonus, an aura, colored swings and a combat proc. Re-infusing replaces the element.</div>';
    html += Object.entries(ELEMENTS).map(([id, el]) => {
      const cost = Object.entries(el.cost).map(([cid, n]) => `${ITEMS[cid].name} x${n}`).join(', ');
      const afford = w && w.kind === 'sword' && !w.blade && inv.canAfford(el.cost);
      const cur = w && w.element === id;
      return `<div class="row"><div class="grow"><span class="nm" style="color:${el.glow}">◆ ${el.name}</span><div class="sub">${el.desc} · ${cost}</div></div>
      <button class="px-btn small-btn" data-infuse="${id}" ${afford && !cur ? '' : 'disabled'}>${cur ? 'ACTIVE' : 'INFUSE'}</button></div>`;
    }).join('');
    // ---- the 20 legendary blades ----
    html += '<h3 class="px-h">LEGENDARY BLADES — TIER VI (bosses drop their themed pair)</h3>';
    html += BLADES.map((b) => {
      const owned = inv.gear.some((g) => g.blade === b.id);
      const el = ELEMENTS[b.element];
      if (!b.cost) return `<div class="row">${this.iconHTML('blade_' + b.id)}<div class="grow"><span class="nm" style="color:${el.glow}">${b.name}</span><div class="sub">${el.name} · DMG ${b.dmg} · drops from a world boss</div></div><span class="perk">${owned ? 'OWNED' : 'BOSS DROP'}</span></div>`;
      const cost = Object.entries(b.cost).map(([cid, n]) => `${ITEMS[cid].name} x${n}`).join(', ');
      const afford = !owned && inv.canAfford(b.cost) && inv.canAddGear();
      return `<div class="row">${this.iconHTML('blade_' + b.id)}<div class="grow"><span class="nm" style="color:${el.glow}">${b.name}</span><div class="sub">${el.name} · DMG ${b.dmg} · ${cost}</div></div>
      <button class="px-btn small-btn" data-blade="${b.id}" ${afford ? '' : 'disabled'}>${owned ? 'OWNED' : 'FORGE'}</button></div>`;
    }).join('');
    return html;
  }

  _skillsHTML(S) {
    const skills = S.skills;
    let html = '<div class="note">Every action trains its mastery. Every 10 levels unlocks a stronger perk tier.</div>';
    for (const [id, def] of Object.entries(SKILL_DEFS)) {
      const pr = skills.progress(id);
      html += `<div class="skill-row"><div class="ic"><img class="skill-ico" src="${window.__U('assets/ui/ui_' + (SKILL_SVG[id] || 'star') + '.png')}" alt=""></div><div class="grow">
        <div><b>${def.name}</b> · Lv ${pr.level} · <b style="color:#ffd24d">${masteryRank(pr.level)}</b> <span class="sub">${def.desc}</span></div>
        <div class="bar xp-bar"><div style="width:${Math.min(100, pr.xp / pr.need * 100)}%;background:#57b7ff;height:100%"></div></div>
        <div class="sub">${Math.floor(pr.xp)} / ${pr.need} XP · Perk tier ${skills.perkTier(id)}</div></div></div>`;
    }
    html += `<div class="kv"><span>Total Mastery</span><b>${skills.totalLevel()}</b></div>`;
    html += `<div class="kv"><span>Ascension needs Total Mastery</span><b>${S.ascension.requirement()}</b></div>`;
    return html;
  }

  _buildHTML(S) {
    const inv = S.inventory;
    let html = '<div class="note">Pick a building, then click a tile in the world to place it (hold Shift to place several). Use REMOVE mode below to reclaim a placed building with a full refund.</div><div class="grid">';
    for (const id of BUILD_ORDER) {
      const def = BUILD_DEFS[id];
      const cost = Object.entries(def.cost).map(([cid, n]) => `${ITEMS[cid].name} x${n}`).join(', ');
      const afford = inv.canAfford(def.cost);
      html += `<div class="card">${this.iconHTML(def.icon)}<div class="nm">${def.name}</div><div class="sub">${def.desc}</div><div class="sub cost ${afford ? '' : 'lack'}">${cost}</div>
      <button class="px-btn small-btn" data-build="${id}" ${afford ? '' : 'disabled'}>PLACE</button></div>`;
    }
    html += '</div>';
    html += `<button class="px-btn" data-build="__remove">REMOVE MODE (refund a building)</button>`;
    html += '<h3 class="px-h">YOUR BUILDINGS</h3>';
    if (!S.buildings.buildings.length) html += '<div class="note">Nothing placed yet.</div>';
    html += S.buildings.buildings.map((b) => `<div class="kv"><span>${BUILD_DEFS[b.type].name}</span><span>tile ${b.tx}, ${b.ty}${b.storage ? ' · holding ' + Object.values(b.storage).reduce((a, n) => a + n, 0) + ' items' : ''}</span></div>`).join('');
    return html;
  }

  _bountiesHTML(S) {
    const B = S.bounties;
    let html = '<h3 class="px-h">ACTIVE CONTRACTS</h3>';
    if (!B.active.length) html += '<div class="note">No active contracts. Accept up to 3 below.</div>';
    html += B.active.map((b) => {
      const prog = B.progress(b, S.stats);
      const done = prog >= b.need;
      return `<div class="row"><div class="grow"><span class="nm">${b.label}</span><div class="sub">${prog} / ${b.need} · Reward: ${b.reward.gold} gold${b.reward.gems ? ', ' + b.reward.gems + ' gems' : ''}, ${b.reward.rep} rep</div></div>
      ${done ? `<button class="px-btn small-btn" data-claim="${b.uid}">CLAIM</button>` : '<span class="sub">in progress</span>'}</div>`;
    }).join('');
    html += '<h3 class="px-h">OFFERED CONTRACTS</h3>';
    html += B.offered.map((b) => `<div class="row"><div class="grow"><span class="nm">${b.label}</span><div class="sub">Reward: ${b.reward.gold} gold${b.reward.gems ? ', ' + b.reward.gems + ' gems' : ''}, ${b.reward.rep} rep</div></div>
    <button class="px-btn small-btn" data-accept="${b.uid}" ${B.active.length >= 3 ? 'disabled' : ''}>ACCEPT</button></div>`).join('');
    html += `<button class="px-btn" data-reroll="1">NEW OFFERS (free)</button>`;
    if (!S.sdkHasAdblock) {
      html += '<h3 class="px-h">SPONSORED SURGE</h3><button class="px-btn gold" data-rewarded="surge">WATCH AD: 2x XP & DROP SURGE (5 MIN)</button>';
    }
    return html;
  }

  _starsHTML(S) {
    const A = S.ascension;
    let html = `<div class="kv"><span>World Rank</span><b>${worldRankName(A.worldTier)} · Tier ${A.worldTier}</b></div>
    <div class="kv"><span>Total Mastery</span><b>${S.skills.totalLevel()} / ${A.requirement()}</b></div>
    <div class="kv"><span>Astral Stars to spend</span><b>${A.stars}</b></div>`;
    if (A.canAscend(S.skills.totalLevel())) {
      html += `<button class="px-btn big" data-ascend="1">ASCEND → ${worldRankName(A.worldTier + 1).toUpperCase()} (TIER ${A.worldTier + 1})</button>
      <div class="note">Monsters grow stronger, but Mythic & Astral drops surge. You keep everything; constellations are permanent.</div>`;
    } else {
      html += `<div class="note">Reach Total Mastery ${A.requirement()} to ascend. Enemies in higher World Tiers are tougher and far more generous.</div>`;
    }
    html += '<h3 class="px-h">CONSTELLATION</h3>';
    html += CONSTELLATION.map((c) => {
      const cur = A.nodes[c.id] || 0;
      return `<div class="row"><div class="grow"><span class="nm">${c.name}</span><div class="sub">${c.desc} · ${cur}/${c.max}</div></div>
      <button class="px-btn small-btn" data-star="${c.id}" ${A.stars < 1 || cur >= c.max ? 'disabled' : ''}>+1 STAR</button></div>`;
    }).join('');
    if (!S.sdkHasAdblock) html += '<h3 class="px-h">SPONSORED</h3><button class="px-btn gold" data-rewarded="reroll">WATCH AD: REROLL LAST GEAR AFFIXES</button>';
    return html;
  }

  _shopHTML(S) {
    const p = S.player;
    const sign = '<div class="shop-sign"><img src="' + ((typeof window !== 'undefined' && window.__U) ? window.__U('assets/ui/flow/shop_sign.png') : 'assets/ui/flow/shop_sign.png') + '" alt=""></div>';
    const trader = (this.special && this.special.data) || null;
    const def = trader ? (trader.def || TRADER_TYPES[trader.type || 'general']) : TRADER_TYPES.general;
    const prices = TRADER_PRICES[trader ? (trader.type || 'general') : 'general'] || {};
    const stock = def.stock.map((item) => ({ item, price: prices[item] ?? 10, cur: PRICE_CUR[item] || 'gold' }));
    if (this.special) this.special.stock = stock;
    const who = trader && trader.name && trader.def ? `${def.name} of ${trader.name}` : 'The merchant wanders the spawn meadow.';
    let html = sign + `<div class="note">${who} · ${def.title}. You have ${p.gold} gold · ${p.gems} gems.</div><h3 class="px-h">BUY</h3>`;
    html += stock.map((s, i) => `<div class="row"><div class="grow"><span class="nm">${ITEMS[s.item].name}</span><div class="sub">${ITEMS[s.item].desc}</div></div>
    <span class="cost">${s.price} ${s.cur}</span><button class="px-btn small-btn" data-buy="${i}">BUY</button></div>`).join('');
    html += '<h3 class="px-h">SELL (from your bag)</h3>';
    const sellable = S.inventory.entries().filter(([id, n]) => n > 0 && SELL_PRICES[id]);
    if (!sellable.length) html += '<div class="note">Nothing sellable yet.</div>';
    html += sellable.map(([id, n]) => {
      const bonus = def.buys.includes(id);
      const price = bonus ? Math.round(SELL_PRICES[id] * 1.5) : SELL_PRICES[id];
      return `<div class="row"><div class="grow"><span class="nm">${ITEMS[id].name}</span><div class="sub">x${n} in bag${bonus ? ' · ★ specialty +50%' : ''}</div></div>
    <span class="cost">${price} gold each</span><button class="px-btn small-btn" data-sell="${id}">SELL 1</button></div>`;
    }).join('');
    return html;
  }

  _chestHTML(S) {
    const chest = this.special.data;
    const storage = chest.storage || {};
    const entries = Object.entries(storage).filter(([, n]) => n > 0);
    let html = '<div class="note">Machines deposit their harvest here. Take everything back into your bag:</div>';
    if (!entries.length) html += '<div class="note">This chest is empty.</div>';
    html += entries.map(([id, n]) => `<div class="row"><div class="grow"><span class="nm">${ITEMS[id].name}</span><div class="sub">x${n}</div></div>
    <button class="px-btn small-btn" data-take="${id}">TAKE ALL</button></div>`).join('');
    return html;
  }

  _travelHTML(S) {
    const stones = S.buildings.waystones();
    const here = (this.special && this.special.data && this.special.data.key) ? this.special.data : null;
    let html = '<div class="note">Fast travel between the spawn meadow, your set point and discovered villages. There is exactly one waystone in the world for each village — this one. (A short sponsor break may play on travel.)</div>';
    if (here) html += `<div class="row"><div class="grow"><span class="nm">${here.name}</span><div class="sub">You are here · set this village as your spawn point</div></div><button class="px-btn small-btn" data-setpoint="${here.key}">SET POINT</button></div>`;
    html += `<div class="row"><div class="grow"><span class="nm">Spawn Meadow</span><div class="sub">Where your journey began</div></div><button class="px-btn small-btn" data-travel="-1">TRAVEL</button></div>`;
    if (S.setPoint) html += `<div class="row"><div class="grow"><span class="nm">⚑ ${S.setPoint.name}</span><div class="sub">Your set point — you revive here</div></div><button class="px-btn small-btn" data-travel="point">TRAVEL</button></div>`;
    const found = [...(S.villagesFound || [])];
    if (found.length) {
      html += '<h3 class="px-h">VILLAGES</h3>';
      html += found.map((key) => {
        const [cx, cy] = key.split(',').map(Number);
        const ws = villageWaystone(cx, cy);
        if (!ws) return '';
        const isHere = here && here.key === key;
        return `<div class="row"><div class="grow"><span class="nm">${ws.name}</span><div class="sub">${ws.biome} village${isHere ? ' · you are here' : ''}</div></div>${isHere ? '' : `<button class="px-btn small-btn" data-travel="v:${key}">TRAVEL</button>`}</div>`;
      }).join('');
    }
    if (stones.length) html += '<h3 class="px-h">OLD WAYSTONES</h3>' + stones.map((b, i) => `<div class="row"><div class="grow"><span class="nm">Waystone ${i + 1}</span><div class="sub">tile ${b.tx}, ${b.ty}</div></div><button class="px-btn small-btn" data-travel="${b.id}">TRAVEL</button></div>`).join('');
    return html;
  }
}
