/**
 * Infinite procedural Bounty Board: contracts generated from the
 * player's unlocked biomes and current stats, refreshing forever.
 * Progress is measured against a snapshot of lifetime stats taken when
 * the contract is accepted, so old progress never auto-completes one.
 */

const TEMPLATES = [
  { kind: 'kill', stat: 'kills', label: 'Defeat {n} monsters', base: [8, 20], reward: { gold: 45, rep: 2 } },
  { kind: 'killKind', stat: 'kill_slime', label: 'Squash {n} Pixel Slimes', base: [5, 12], reward: { gold: 35, rep: 1 } },
  { kind: 'killKind', stat: 'kill_scorpion', label: 'Crush {n} Amber Scorpions', base: [4, 10], reward: { gold: 55, rep: 2 } },
  { kind: 'killKind', stat: 'kill_wolf', label: 'Hunt {n} Frost Wolves', base: [4, 9], reward: { gold: 70, rep: 2 } },
  { kind: 'killKind', stat: 'kill_witch', label: 'Banish {n} Bog Witches', base: [3, 8], reward: { gold: 85, rep: 3 } },
  { kind: 'killKind', stat: 'kill_anomaly', label: 'Collapse {n} Void Anomalies', base: [3, 7], reward: { gold: 110, rep: 3, gems: 1 } },
  { kind: 'gather', stat: 'mined', label: 'Mine {n} resource nodes', base: [8, 18], reward: { gold: 50, rep: 2 } },
  { kind: 'gather', stat: 'chopped', label: 'Chop {n} trees & plants', base: [8, 18], reward: { gold: 50, rep: 2 } },
  { kind: 'gather', stat: 'fished', label: 'Catch {n} fish & spirits', base: [4, 10], reward: { gold: 65, rep: 2 } },
  { kind: 'gather', stat: 'chests', label: 'Open {n} treasure chests', base: [1, 3], reward: { gold: 90, rep: 3, gems: 1 } },
  { kind: 'gather', stat: 'crafted', label: 'Craft {n} items & gear', base: [3, 8], reward: { gold: 60, rep: 2 } },
  { kind: 'gather', stat: 'placed', label: 'Place {n} buildings & machines', base: [3, 7], reward: { gold: 75, rep: 3 } },
];

let bountyUid = 1;

export class BountyBoard {
  constructor() { this.active = []; this.offered = []; }
  rollOffers(rng, count = 3) {
    this.offered = [];
    const used = new Set();
    for (let i = 0; i < count; i++) {
      let t = null, guard = 0;
      while (guard++ < 20) { const c = TEMPLATES[Math.floor(rng() * TEMPLATES.length)]; if (!used.has(c.stat)) { t = c; used.add(c.stat); break; } }
      if (!t) break;
      const n = t.base[0] + Math.floor(rng() * (t.base[1] - t.base[0] + 1));
      this.offered.push({
        uid: bountyUid++, stat: t.stat, need: n,
        label: t.label.replace('{n}', n),
        reward: { gold: Math.round(t.reward.gold * (0.7 + n / t.base[1] * 0.7)), gems: t.reward.gems || 0, rep: t.reward.rep || 0 },
      });
    }
    return this.offered;
  }
  accept(uid, stats) {
    const idx = this.offered.findIndex((b) => b.uid === uid);
    if (idx < 0 || this.active.length >= 3) return null;
    const [b] = this.offered.splice(idx, 1);
    b.startAt = stats[b.stat] || 0;
    this.active.push(b);
    return b;
  }
  progress(b, stats) { return Math.min(b.need, (stats[b.stat] || 0) - b.startAt); }
  claim(uid, stats) {
    const idx = this.active.findIndex((b) => b.uid === uid);
    if (idx < 0) return null;
    const b = this.active[idx];
    if (this.progress(b, stats) < b.need) return null;
    this.active.splice(idx, 1);
    return b.reward;
  }
  serialize() { return { active: this.active, offered: this.offered, bountyUid }; }
  load(o) { if (o) { this.active = o.active || []; this.offered = o.offered || []; bountyUid = o.bountyUid || 1; } }
}
