/** Active abilities and their upgrade constellations. */
export const ABILITY_DEFS = [
  { id:'whirlwind', name:'Whirlwind', icon:'🌪', key:'SPACE', skill:'combat', req:3, cd:8, color:'#ffd875', desc:'Spin your weapon: heavy damage and knockback to everything around you.' },
  { id:'meteor', name:'Meteor Call', icon:'☄', key:'R', skill:'smithing', req:5, cd:16, color:'#ff9d5c', desc:'Call a meteor down on your aim point after a short fuse.' },
  { id:'chainnova', name:'Chain Nova', icon:'⚡', key:'T', skill:'arcane', req:5, cd:14, color:'#4ef2ff', desc:'Lightning leaps between the nearest monsters.' },
  { id:'blessing', name:"Nature's Blessing", icon:'❀', key:'G', skill:'foraging', req:6, cd:22, color:'#7ee081', desc:'Restore HP and gain movement speed.' },
  { id:'seismic', name:'Seismic Slam', icon:'⛰', key:'H', skill:'mining', req:6, cd:12, color:'#ffc94d', desc:'Slam the earth and crack nearby resources.' },
];
export const ABILITY_BY_ID = Object.fromEntries(ABILITY_DEFS.map((d) => [d.id, d]));

// Four-node branch per ability: root -> two branches -> capstone.
export const ABILITY_NODES = {
  whirlwind:[
    {id:'wide_arc',name:'Wide Arc',desc:'+18% impact radius',cost:2,max:3,stat:'radius',value:.18},
    {id:'iron_spin',name:'Iron Spin',desc:'+12% damage',cost:2,max:3,stat:'damage',value:.12,requires:'wide_arc'},
    {id:'aftershock',name:'Aftershock',desc:'Creates a second shockwave',cost:4,max:1,stat:'aftershock',value:1,requires:'wide_arc'},
    {id:'cyclone_core',name:'Cyclone Core',desc:'-12% cooldown',cost:5,max:2,stat:'cooldown',value:.12,requires:'iron_spin'},
  ],
  meteor:[
    {id:'hot_core',name:'Hot Core',desc:'+16% meteor damage',cost:2,max:3,stat:'damage',value:.16},
    {id:'wide_crater',name:'Wide Crater',desc:'+20% blast radius',cost:2,max:3,stat:'radius',value:.20,requires:'hot_core'},
    {id:'emberfall',name:'Emberfall',desc:'Leaves a burning ground patch',cost:4,max:1,stat:'emberfall',value:1,requires:'hot_core'},
    {id:'swift_summon',name:'Swift Summon',desc:'-12% cooldown',cost:5,max:2,stat:'cooldown',value:.12,requires:'wide_crater'},
  ],
  chainnova:[
    {id:'charged_links',name:'Charged Links',desc:'+1 chain target',cost:2,max:3,stat:'chains',value:1},
    {id:'arc_power',name:'Arc Power',desc:'+14% lightning damage',cost:2,max:3,stat:'damage',value:.14,requires:'charged_links'},
    {id:'static_field',name:'Static Field',desc:'Empowers the final hit',cost:4,max:1,stat:'stun',value:1,requires:'charged_links'},
    {id:'overclock',name:'Overclock',desc:'-12% cooldown',cost:5,max:2,stat:'cooldown',value:.12,requires:'arc_power'},
  ],
  blessing:[
    {id:'deep_roots',name:'Deep Roots',desc:'+12% healing',cost:2,max:3,stat:'heal',value:.12},
    {id:'greenwind',name:'Greenwind',desc:'+8% movement speed',cost:2,max:3,stat:'speed',value:.08,requires:'deep_roots'},
    {id:'barkskin',name:'Barkskin',desc:'Brief damage reduction',cost:4,max:1,stat:'guard',value:1,requires:'deep_roots'},
    {id:'everbloom',name:'Everbloom',desc:'-12% cooldown',cost:5,max:2,stat:'cooldown',value:.12,requires:'greenwind'},
  ],
  seismic:[
    {id:'faultline',name:'Fault Line',desc:'+18% slam radius',cost:2,max:3,stat:'radius',value:.18},
    {id:'stoneheart',name:'Stoneheart',desc:'+14% slam damage',cost:2,max:3,stat:'damage',value:.14,requires:'faultline'},
    {id:'orebreaker',name:'Orebreaker',desc:'Breaks resources faster',cost:4,max:1,stat:'ore',value:1,requires:'faultline'},
    {id:'grounded',name:'Grounded',desc:'-12% cooldown',cost:5,max:2,stat:'cooldown',value:.12,requires:'stoneheart'},
  ],
};
export function abilityXpForLevel(level){ return 30 * level; }
export class Abilities {
  constructor(){ this.data={}; for(const d of ABILITY_DEFS)this.data[d.id]={xp:0,level:1,nodes:{}}; this.cds={}; this.onLevelUp=null; }
  level(id){ return this.data[id]?.level || 1; }
  progress(id){ const s=this.data[id]; return {xp:s.xp,need:abilityXpForLevel(s.level),level:s.level}; }
  nodeLevel(id,nodeId){ return this.data[id]?.nodes?.[nodeId] || 0; }
  nodeCost(id,nodeId){ const n=(ABILITY_NODES[id]||[]).find(x=>x.id===nodeId); return n ? n.cost*(this.nodeLevel(id,nodeId)+1) : 999; }
  canUpgrade(id,nodeId,dust){ const n=(ABILITY_NODES[id]||[]).find(x=>x.id===nodeId); if(!n)return false; if(this.nodeLevel(id,nodeId)>=n.max || dust<this.nodeCost(id,nodeId))return false; return !n.requires || this.nodeLevel(id,n.requires)>0; }
  upgrade(id,nodeId,player){ if(!this.canUpgrade(id,nodeId,player.dust))return false; player.dust-=this.nodeCost(id,nodeId); this.data[id].nodes[nodeId]=this.nodeLevel(id,nodeId)+1; return true; }
  modifier(id,stat){ return (ABILITY_NODES[id]||[]).reduce((sum,n)=>sum+(n.stat===stat?this.nodeLevel(id,n.id)*n.value:0),0); }
  powerMult(id){ return 1+.15*(this.level(id)-1)+this.modifier(id,'damage'); }
  cooldownFor(id){ return ABILITY_BY_ID[id].cd*Math.max(.45,1-.05*(this.level(id)-1)-this.modifier(id,'cooldown')); }
  cooldownLeft(id){ return Math.max(0,this.cds[id]||0); }
  cooldownFrac(id){ const total=this.cooldownFor(id); return total?this.cooldownLeft(id)/total:0; }
  unlocked(def,skills){ return skills.level(def.skill)>=def.req; }
  startCooldown(id){ this.cds[id]=this.cooldownFor(id); }
  gainXp(id,amount){ const s=this.data[id]; if(!s)return; s.xp+=amount; while(s.xp>=abilityXpForLevel(s.level)){s.xp-=abilityXpForLevel(s.level);s.level++;if(this.onLevelUp)this.onLevelUp(ABILITY_BY_ID[id],s.level);} }
  update(dt){ for(const id of Object.keys(this.cds))if(this.cds[id]>0)this.cds[id]=Math.max(0,this.cds[id]-dt); }
  serialize(){ return JSON.parse(JSON.stringify(this.data)); }
  load(obj){ if(obj)for(const d of ABILITY_DEFS)if(obj[d.id])this.data[d.id]={xp:obj[d.id].xp||0,level:obj[d.id].level||1,nodes:obj[d.id].nodes||{}}; }
}
