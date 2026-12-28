'use strict';

const tiers = ['普通', '罕见', '稀有', '传说', '远古'];
const gifts={
  spell_amp:['技能增强强化','技能增强 +8%','Zappy'],
  magic_resistance:['魔法抗性强化','魔法抗性 +15%','Zappy'],
  grow:['长大强化','最大生命值 +25% · 移速 −15','Tubby'],
  shrink:['缩小强化','移速 +65 · 最大生命值 −10%','Tubby'],
  cooldown_reduction:['冷却时间减少强化','冷却缩减 +9% · 范围 −30','Tonko'],
  aoe_bonus:['作用范围强化','范围 +65 · 冷却缩减 −8%','Tonko'],
  glass_cannon:['玻璃大炮强化','造成和承受伤害均 +10%','Bashy'],
  plunge:['深潜强化','一项属性 +30 · 另一项 −20','Splashy'],
  splash:['浅溅强化','一项属性 +10 · 另一项 −5','Splashy'],
  gold:['拿走金钱','获得金币'],
  pack3:['稀有纪念品强化','随机强化一件已持有的纪念品','SouvenirDealer'],
  pack4:['传奇纪念品强化','随机强化一件已持有的纪念品','SouvenirDealer']
};
const rounded = x => Math.round(x * 100) / 100;
const clean = label => label.replace('（%）', '');
const reduction = label => ['冷却缩减', '魔耗降低', '充能恢复缩减'].includes(clean(label));
const units = label => label.includes('（%）') ? '%' :
  /时间$|持续时长$|冷却$|间隔缩短$|持续时长加成$/.test(label) && !/攻击间隔|每秒/.test(label) ? '秒' : '';
const field = (n, label, plus=false) => (plus && n > 0 ? '+' : '') + rounded(n) + units(label);
const baseValue = (values, level) => values.length === 1 ? values[0] : values[level - 1];
const pct = (count, total) => (100 * count / total).toFixed(1) + '%';
const tierValue = ([key,a,b,c,d], tier) => {
  if (tier < 5) return [a,b,c,d][tier-1];
  if (reduction(key) && d > c && d < 100) return Math.min(99, Math.ceil(100 - (100-d)**2/(100-c) - 1e-8));
  return rounded(2*d-c);
};
const tierStart = a => [1,2,3,4].find(t => a.attrs.some(r => r[t] !== 0));
const tierValid = (a,t) => a.attrs.some(row => tierValue(row,t) !== 0);
const shortTerm = a => a.attrs.map(r => clean(r[0])).join(' / ');
// Only unconditional changes that can be paired with an exact skill field.
const directEffects = {
  '碎裂之矢':['神灭斩','伤害','额外伤害'],
  '微型冰屋':['冰封禁制','持续时间','额外持续时间'],
  '调谐核心':['风暴双雄','持续时间','额外持续时间'],
  '盖斯特的聚焦透镜':['灵动迅捷','持续时间','额外灵动迅捷持续时间'],
  '邪阳之镜':['阳炎冲击','范围','阳炎冲击额外范围'],
  '松鼠瞄准镜':['一箭穿心','魔耗降低','一箭穿心魔耗降低（%）']
};

function emptyRun(hero='lina',diff=5) {
  return {hero,diff,owned:[],gear:[],sockets:[],levels:{},round:1,picks:[]};
}

function model(D,s) {
  const H=D.heroes[s.hero], A=D.aff, R=D.relics;
  const specific=s.difficulty>5?exactStats(s.hero,s.difficulty):{};
  const stats={...H.stats[s.diff],...specific};
  const statsDifficulty=specific.games?s.difficulty:s.diff;
  const skillIDs=[...new Set(Object.values(H.skills).flatMap(x=>x.terms))];
  const made=new Set([...skillIDs,...s.owned.flatMap(r=>R[r].terms)]);
  function lock(id) {
    const a=A[id];
    if (a.disabled) return '已停掉落';
    if (a.relic && !s.owned.includes(a.relic)) return '需持有纪念品';
    if (a.req && !s.gear.includes(a.req)) return '需'+a.req;
    return made.has(id) ? '' : '其他英雄';
  }
  function availableOrders() {
    const early=new Set(s.owned.map(r=>R[r].early));
    const limited=new Set(H.pool.map(r=>R[r].early).filter(Boolean));
    return stats.orders.filter(o=>!o.seq.slice(0,5).some(n=>limited.has(n) && !early.has(n)));
  }
  function canAdd(id,tier) {
    return Number.isInteger(tier) && tier>=1 && tier<=5 && !lock(id) && tierValid(A[id],tier);
  }
  function level(name) {
    const max=H.skills[name]?.levels||1;
    return Math.min(max,Math.max(1,s.levels[name]??max));
  }
  function relicValue(r,label) {
    const row=r.attrs.find(p=>p[0]===label);
    if(!row)return;
    const base=baseValue(row.slice(1),level(r.links[0]));
    if(base==null)return;
    let n=base;
    for(const t of r.terms){
      const part=A[t].attrs.find(f=>f[0]===label);
      if(part)n+=value(t,part);
    }
    return n;
  }
  function linkedBase(skill,name,base){
    if(base==null)return;
    for(const id of s.owned){
      const r=R[id], rule=directEffects[r.name];
      if(!rule || rule[0]!==skill || rule[1]!==name)continue;
      const n=relicValue(r,rule[2]);
      base=name==='魔耗降低'?base*(1-n/100):base+n;
    }
    return base;
  }
  function baseFor(id,label,skill) {
    const a=A[id], name=clean(label);
    if(a.relic) {
      const r=R[a.relic];
      const row=r.attrs.find(p=>p[0]===label);
      if(!row) return;
      return baseValue(row.slice(1),level(r.links[0]));
    }
    const b=H.skills[skill];
    if(!b?.levels || !a.target.split(' / ').includes(skill)) return;
    if(name==='额外等级') return level(skill);
    if(name==='冷却缩减') return baseValue(b.cd,level(skill));
    if(name==='魔耗降低') return linkedBase(skill,name,baseValue(b.mana,level(skill)));
    const param=b.params.find(p=>p[0]===label);
    if(!param || /间隔|反弹几率|几率上限|缩短|冷却时间减少/.test(name))return;
    return linkedBase(skill,name,baseValue(param.slice(1),level(skill)));
  }
  function value(id,row,extraTier=0) {
    const list=s.sockets.filter(x=>x[0]===id).map(x=>x[1]);
    if(extraTier)list.push(extraTier);
    const nums=list.map(t=>tierValue(row,t));
    if(reduction(row[0]))return 100*(1-nums.reduce((val,n)=>val*(1-n/100),1));
    return nums.reduce((sum,n)=>sum+n,0);
  }
  function preview(id,row,tier,skill) {
    const label=row[0], base=baseFor(id,label,skill);
    const old=value(id,row), next=value(id,row,tier);
    function format(v) {
      if(base==null)return field(v,label,true);
      if(reduction(label))return rounded(base*(1-v/100))+(clean(label)==='冷却缩减'?'秒':'');
      if(label==='额外等级')return 'Lv.'+rounded(base+v);
      return field(base+v,label);
    }
    return {before:format(old),after:format(next),base,delta:tierValue(row,tier)};
  }
  // Rank only observations from the matching cohort. Unobserved options stay unranked.
  function recommendations() {
    const first=s.owned[0], opening=stats.opening[first], entries=[];
    const seen=new Set();
    function offer(id,n,total,why) {
      if(!id || seen.has(id) || lock(id) || !n || !total) return;
      seen.add(id); entries.push({id,n,total,why});
    }
    if(first && opening && opening.record[1]>=30) {
      for(const [id,n] of opening.buys)offer(id,n,opening.record[1],'首拿'+R[first].name+'后购买');
    }
    // Additional relics may not have been present at the start.
    const linked=[];
    for(const r of s.owned) {
      const pair=stats.pairs[r];
      if(!pair || pair.total<30)continue;
      for(const [id,n] of Object.entries(pair.terms)) {
        if(!A[id].relic)linked.push([id,n,pair.total,R[r].name+'成型搭配']);
      }
    }
    for(const item of linked.sort((a,b)=>b[1]/b[2]-a[1]/a[2]))offer(...item);
    for(const [id,n] of Object.entries(stats.common).sort((a,b)=>b[1]-a[1]))offer(id,n,stats.games,'该英雄终局持有');
    return entries;
  }
  function openingCount(r){return stats.opening[r]?.record[1]||0;}
  function together(r){
    return s.owned.reduce((best,id)=>{
      const pair=stats.pairs[id], n=pair?.withs[r];
      if(n && (!best || best.n/best.total<n/pair.total))return {n,total:pair.total,id};
      return best;
    },null);
  }
  function sortedRelics() {
    return H.pool.filter(r=>!s.owned.includes(r)).sort((a,b)=>
      ((together(b)?.n||0)-(together(a)?.n||0)) || openingCount(b)-openingCount(a));
  }
  function compare(ids) {
    if(ids.length<2)return null;
    const scores=ids.map(id=>{
      if(s.owned.length){
        const pair=together(id);
        return pair && pair.total>=30 ? {id,score:pair.n/pair.total} : null;
      }
      const record=stats.opening[id]?.record;
      if(!record || record[1]<30)return null;
      const [win,n]=record, p=win/n, z=1.96;
      return {id,score:(p+z*z/(2*n)-z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n)))/(1+z*z/n)};
    }).filter(Boolean).sort((a,b)=>b.score-a.score);
    return scores.length>=2 && scores[0].score>scores[1].score ? scores[0].id : null;
  }
  function pool(component=false,bonus=false) {
    const groups=new Map();
    for(const id of made){
      if(lock(id))continue;
      const a=A[id], key=a.relic || a.target;
      if(!groups.has(key))groups.set(key,{key,name:a.target,ids:[],count:0});
      groups.get(key).ids.push(id);
    }
    const cap=[0,0,0,1,1,2,2,3,3,4,4,6,6,8][s.round-1]??null;
    let sum=0;
    for(const g of groups.values()){
      const first=A[g.ids[0]];
      const upgrade=!first.relic && g.ids.every(id=>A[id].req);
      const innate=!first.relic && first.target.split(' / ').every(n=>H.skills[n].role==='innate');
      g.count=s.sockets.filter(([id])=>g.ids.includes(id)).length;
      g.base=upgrade ? (bonus?1.85:1.25) : innate ? .5 : 1;
      g.weight=g.base+Math.min(cap,g.count)*.25;
      sum+=g.weight;
    }
    return {cap,rows:Array.from(groups.values(),g=>({...g,chance:g.weight/sum*(component?1:.9)}))};
  }
  return {H,A,R,stats,statsDifficulty,skillIDs,made,lock,level,availableOrders,canAdd,value,preview,relicValue,linkedBase,recommendations,sortedRelics,together,compare,pool};
}

function validRun(d,s){
  if(!s || !Object.hasOwn(d.heroes,s.hero) || !Number.isInteger(s.diff) || s.diff<1 || s.diff>5 ||
    !Number.isInteger(s.round) || s.round<1 || s.round>16 || !Array.isArray(s.owned) ||
    (s.difficulty!==undefined&&(!Number.isInteger(s.difficulty)||s.difficulty<1||s.difficulty>99||Math.min(5,s.difficulty)!==s.diff)) ||
    !Array.isArray(s.gear) || !Array.isArray(s.sockets) || !s.levels || typeof s.levels!=='object')return false;
  const h=d.heroes[s.hero];
  if(new Set(s.owned).size!==s.owned.length || !s.owned.every(r=>h.pool.includes(r)) ||
    !s.gear.every(g=>['神杖','魔晶'].includes(g)) ||
    !Object.entries(s.levels).every(([name,n])=>Number.isInteger(n) && n>=0 && n<=h.skills[name]?.levels+Number(h.pool.some(id=>d.relics[id].cap&&d.relics[id].early===name))))return false;
  if(s.teammates!==undefined&&(!Array.isArray(s.teammates)||!s.teammates.every(id=>Object.hasOwn(d.heroes,id))))return false;
  if(s.items!==undefined&&(!Array.isArray(s.items)||!s.items.every(id=>typeof id==='string')))return false;
  const m=model(d,s);
  if(s.picks!==undefined && (!Array.isArray(s.picks)||!s.picks.every(p=>p&&typeof p.id==='string'&&
    (h.pool.includes(p.id)||Object.hasOwn(d.aff,p.id)||Object.hasOwn(gifts,p.id))&&
    (!p.tier||Number.isInteger(p.tier)&&p.tier>=1&&p.tier<=5)&&
    (!p.slot||Number.isInteger(p.slot)&&p.slot>=1&&p.slot<=3)&&
    (!p.amount||Number.isInteger(p.amount)&&p.amount>0))))return false;
  return s.sockets.every(x=>Array.isArray(x) && m.made.has(x[0]) && m.canAdd(x[0],x[1]));
}
if(typeof module!=='undefined')module.exports={model,emptyRun,validRun,tierValue,tierStart,tierValid};
