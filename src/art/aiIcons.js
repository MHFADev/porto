/**
 * v2.0: art now comes from one generated pixel atlas (see pixelBaker.js),
 * so the old painted-icon tables are gone. This module only keeps the HUD
 * portrait lookup and thin compatibility exports.
 */
export const AI_ICONS = {};
export const PORTRAITS = {
  slime: 'assets/portraits/mon_slime.png', scorpion: 'assets/portraits/mon_scorpion.png',
  wolf: 'assets/portraits/mon_wolf.png', witch: 'assets/portraits/mon_witch.png',
  anomaly: 'assets/portraits/mon_anomaly.png', boss: 'assets/portraits/mon_boss.png',
  kingslime: 'assets/portraits/mon_kingslime.png', matriarch: 'assets/portraits/mon_matriarch.png',
  frostalpha: 'assets/portraits/mon_frostalpha.png', witchqueen: 'assets/portraits/mon_witchqueen.png',
  merchant: 'assets/portraits/mon_merchant.png', hero: 'assets/portraits/mon_hero.png',
};
export function loadPaintedWorld() {}
export function aiImage() { return null; }
export function portraitPath(kind) { const p = PORTRAITS[kind]; if (!p) return null; return (typeof window !== 'undefined' && window.__IMG_DATA && window.__IMG_DATA[p]) || p; }
