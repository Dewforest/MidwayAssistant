'use strict';

// High tiers replace only the DC Build Brain fields. The guide's opening and
// companion samples intentionally stay in the source's 5+ bracket.
function standardRoute(hero,orders) {
  const gated=StrategyData.early[hero]||[];
  return orders.some(o=>!o.seq.slice(0,5).some(n=>gated.includes(n)));
}
function exactStats(hero,difficulty) {
  if(!Number.isInteger(difficulty)||difficulty<=5)return {};
  const row=StrategyData.high[hero]?.[difficulty];
  if(!row||row.games<30||!standardRoute(hero,row.orders))return {};
  const {games,orders,common,scrolls,dialogs}=row;
  return {games,orders,common,scrolls,dialogs};
}

function validatedHigh(data,d) {
  if(Object.values(data).every(h=>h[5]?.timing===undefined))return StrategyData.high; // Pre-2.4 cache
  const result={};
  for(const [hero,h] of Object.entries(d.heroes)){
    const tiers=result[hero]={};
    for(const [key,r] of Object.entries(data[hero])){
      ensure(/^[1-9]\d?$/.test(key));
      const timing=r.timing,follow=r.follow||[];
      ensure(Object.values(timing).every(x=>Number.isFinite(x)&&x>=1&&x<=16));
      ensure(Array.isArray(follow)&&follow.length<=20&&follow.every(x=>x===''||own(h.skills,x)));
      if(+key<=5){
        tiers[key]={timing,follow};
        continue;
      }
      if(!standardRoute(hero,r.orders))continue;
      validateStats('brain',h,r);
      const {games,orders,common,scrolls,dialogs}=r;
      tiers[key]={timing,follow,games,orders,common,scrolls,dialogs};
    }
  }
  return result;
}
function validatedBuilds(data,d) {
  if(Object.values(data).every(h=>h[5]?.builds===undefined))return StrategyData.builds;
  const result={};
  const gear=items=>Array.isArray(items)&&items.every(id=>own(StrategyData.gear,id));
  const terms=ids=>Array.isArray(ids)&&ids.every(id=>own(d.aff,id));
  for(const [hero,h] of Object.entries(d.heroes)){
    result[hero]={};
    for(const tier of Object.keys(h.stats)){
      const row=data[hero][tier].builds;
      ensure(row.routes.length>0&&row.routes.every(r=>pos(r.n)&&terms(r.terms)&&gear(r.gear)));
      for(const [id,core] of Object.entries(row.core))ensure(h.pool.includes(id)&&gear(core));
      for(const [id,p] of Object.entries(row.stages))ensure(h.pool.includes(id)&&p.length===3&&p.every(list=>list===null||terms(list)));
      result[hero][tier]=row;
    }
  }
  return result;
}

// Based on the event's skill descriptions, including allied heals on Battle
// Hunger, Snakebite and Flux. A role describes potential, not a confirmed build.
const lineupRoles={
  arc_warden:['carry','sustain'], axe:['front','control','sustain'], bex:['control'],
  crystal_maiden:['control'], dark_seer:['control'], dawnbreaker:['front','control','sustain'],
  dazzle:['sustain'], gyrocopter:['carry','control'], hoodwink:['control'],
  invoker:['control'], keeper_of_the_light:['sustain'], kez:['carry','control'],
  kunkka:['control'], largo:['control','sustain'], legion_commander:['front','sustain'],
  lina:['carry','control'], marci:['carry','control','sustain'], mars:['front','control','sustain'],
  mirana:['control'], muerta:['carry','control'], oracle:['sustain','control'],
  shredder:['front'], snapfire:['control'], sniper:['carry'], spirit_breaker:['front','control'],
  techies:['control'], troll_warlord:['carry'], ursa:['carry'], venomancer:['sustain'],
  void_spirit:['control'], windrunner:['carry','control']
};
function lineupAdvice(s) {
  const allies=(s.teammates||[]).filter(id=>Object.hasOwn(lineupRoles,id)).slice(0,3);
  if(!allies.length)return {text:'等待队伍栏，识别后分析阵容',need:''};
  const has=role=>allies.some(k=>lineupRoles[k].includes(role));
  const self=role=>lineupRoles[s.hero].includes(role);
  const label=allies.map(id=>StrategyData.names[id]).join('、');
  const answer=(text,need='')=>({text:label+' · '+text,need});
  if(allies.length<3)return answer(has('sustain')?'已有续航，可补输出':'仅识别部分队友，注意留保命技能');
  if(!has('front'))return self('front')?answer('你来顶前排，优先减伤和续航','defense'):answer('缺少常规前排，保留位移与护盾','defense');
  if(!has('control'))return self('control')?answer('你来补控制，留技能限制精英怪','control'):answer('稳定控制有限，优先减速和范围伤害','control');
  if(!has('carry')&&self('carry'))return answer('前排和控制已有人负责，补持续输出','damage');
  if(!has('sustain'))return self('sustain')?answer('队伍依赖你的续航，保留治疗技能','sustain'):answer('续航偏少，预留保命装备','defense');
  return answer('前排与续航齐备，集中强化主力技能','damage');
}

// Only level directly trainable skills. Forms with shared levels use one slot.
function nextPoint(m,s,focus,follow) {
  const {H,R}=m;
  const alias={
    kez:{天隼冲击:'回音重斩',利爪飞掷:'制敌爪钩',翔影之钗:'影武长刀',渡鸦之纱:'猛禽之舞'},
    troll_warlord:{'旋风飞斧（近战）':'旋风飞斧（远程）'},
    bex:{鲸吞:'神嚎之沌'},
    largo:{巨腹闪电战:'两栖狂想曲',疾步生风:'两栖狂想曲',大屿灵药:'两栖狂想曲'}
  }[s.hero]||{};
  const slot=n=>alias[n]||n;
  const names=s.hero==='invoker'?['冰','雷','火']:Object.keys(H.skills).filter(n=>{
    const a=H.skills[n];
    return slot(n)===n&&((a.role==='basic'&&a.levels===4)||a.role==='ultimate');
  });
  const levels={},visible={};
  for(const [name,n] of Object.entries(s.levels)){
    const key=slot(name);
    if(names.includes(key)){
      levels[key]=Math.max(levels[key]||0,n);
      if(H.skills[name].role===H.skills[key].role)visible[key]=name;
    }
  }
  const explicit=(s.levelUp?s.upgradeable||[]:[]).filter(n=>names.includes(slot(n)));
  const ready=names.every(n=>Object.hasOwn(levels,n)),spent=Object.values(levels).reduce((a,b)=>a+b,0);
  const result=(next,skillNote,skillReady=false)=>({next,skillNote,skillReady});
  if(!explicit.length&&!ready&&Object.keys(levels).length)return result('','技能等级未读齐，等待完整技能栏');
  const early=s.owned.map(id=>R[id]).filter(r=>r.early);
  const canLearn=name=>{
    const current=levels[name]||0,skill=H.skills[name];
    const unlock=early.filter(r=>slot(r.early)===name);
    const extra=Number(unlock.some(r=>r.cap));
    if(current>=skill.levels+extra)return false;
    if(explicit.length)return explicit.some(n=>slot(n)===name);
    if(skill.role==='ultimate')return current===0&&unlock.length||spent+1>=6*Math.max(1,current+1-extra);
    return s.hero==='invoker'||spent>=current*2;
  };
  const trainable=names.filter(canLearn);
  if(!trainable.length)return result('','暂时没有可确认的技能点');
  const orders=m.availableOrders();
  // Match the observed ranks, even if the player did not follow our earlier picks.
  function distance(seq){
    const counts={};
    for(const point of seq.slice(0,spent)){
      const key=slot(point);
      counts[key]=(counts[key]||0)+1;
    }
    return names.reduce((sum,k)=>sum+Math.abs((counts[k]||0)-(levels[k]||0)),0);
  }
  const preferred=orders.slice().sort((a,b)=>distance(a.seq)-distance(b.seq)||b.n-a.n)[0];
  const order=preferred.seq.concat(follow).map(slot);
  const priorities=[...early.map(r=>slot(r.early)).filter(n=>!levels[n])];
  const unlocked=priorities.length;
  if(spent>=5)priorities.push(...trainable.filter(n=>H.skills[n].role==='ultimate'));
  const counts={};
  for(const name of order){
    counts[name]=(counts[name]||0)+1;
    if(counts[name]>(levels[name]||0))priorities.push(name);
  }
  const best=[...priorities,slot(focus),...trainable].find(n=>trainable.includes(n));
  const shown=explicit.find(n=>slot(n)===best)||visible[best]||early.find(r=>slot(r.early)===best)?.early||best;
  if(!ready&&!explicit.length)return result(shown,'开局参考 · 等待技能等级');
  const earlyPoint=unlocked&&priorities.slice(0,unlocked).includes(best);
  const note=earlyPoint?'纪念品可提前解锁':explicit.length&&trainable.length===1?'当前仅此技能可学':
    H.skills[best].role==='ultimate'?'优先升级大招':spent<10?'按通关加点和已学等级':'按后续加点分布与可学等级';
  const rank=levels[best];
  return result(shown,(rank==null?'可加点':rank+' → '+(rank+1)+' 级')+' · '+note,true);
}


function planBuild(m,s) {
  const {A,R,H,stats,statsDifficulty}=m;
  const tier=StrategyData.high[s.hero][statsDifficulty];
  const hints=StrategyData.builds[s.hero][s.diff];
  const team=lineupAdvice(s);
  const windowIndex=s.round<=5?0:s.round<=10?1:2;
  const phase=['前期','中期','后期'][windowIndex];
  const trait={control:/眩晕|减速|减缓|缠绕|束缚|嘲讽|击退|禁锢/,defense:/护甲|护盾|生命|抗性|闪避|减伤/,damage:/伤害|攻击速度|攻击力/,sustain:/治疗|回复|恢复生命|生命偷取/}[team.need];
  const fitsTeam=id=>trait&&A[id].attrs.some(row=>trait.test(row[0]));
  const allowed=id=>m.made.has(id)&&!m.lock(id);
  const stages=(hints.stages[s.owned[0]]?.[windowIndex]||[]).filter(allowed);
  const routes=hints.routes.filter(row=>row.terms.some(allowed));
  const held=new Set((s.items||[]).map(id=>StrategyData.aliases[id]||id));
  if(s.gear.includes('神杖'))held.add('item_ultimate_scepter');
  if(s.gear.includes('魔晶'))held.add('item_aghanims_shard');
  const routeItems=row=>row.gear.slice(0,2).filter(id=>held.has(id));
  const routeScore=row=>Math.log2(1+row.n)+4*routeItems(row).length;
  routes.sort((a,b)=>routeScore(b)-routeScore(a));
  // The guide groups routes by skill and two core items. Count each independent
  // piece of evidence once, even when several routes share a skill.
  const skills=Object.entries(H.skills).flatMap(([name,skill])=>{
    const pool=skill.terms.filter(allowed);
    if(!pool.length)return [];
    const linked=s.owned.filter(r=>R[r].links.includes(name));
    const route=routes.find(x=>x.terms.some(id=>pool.includes(id)));
    const sockets=s.sockets.filter(([id])=>pool.includes(id)||linked.includes(A[id].relic));
    const score=(route?routeScore(route):0)+
      linked.reduce((n,id)=>n+(R[id].links[0]===name?15:9),0)+
      sockets.reduce((n,[,t])=>n+5+t,0)+Math.min(s.levels[name]||0,4)+
      (pool.some(fitsTeam)?2:0)+(pool.some(id=>stages.includes(id))?2:0);
    return [{name,pool,linked,route,sockets,score}];
  }).sort((a,b)=>b.score-a.score);
  const {name:focus,pool,linked,route,sockets}=skills[0];
  const first=linked[0];
  const reference=s.diff===5?'难度 5+':'难度 '+s.diff;
  let reason=first?R[first].name+'联动'+focus:
    sockets.length?focus+'已投入 '+sockets.length+' 条强化':
    route&&routeItems(route).length?'已持有'+StrategyData.gear[routeItems(route)[0]]+'，沿用匹配路线':
    route?reference+' · 该搭配成型 '+route.n.toLocaleString('zh-CN')+' 局'+(route.n<30?'，样本少':''):
    '根据当前等级与队伍需要推荐';
  if(first&&sockets.length)reason+=' · 已投入 '+sockets.length+' 条相关强化';
  if(stages.length)reason+=' · 参考首件后的'+phase+'购买';

  // Favor the current build, then use stage-specific purchase frequencies to
  // choose between its terms. All suggestions must be usable with the run's gear.
  const score=new Map();
  const bonus=(id,n)=>{if(allowed(id))score.set(id,(score.get(id)||0)+n)};
  m.recommendations().forEach(({id},i)=>bonus(id,5/(1+i)));
  for(const id of pool)bonus(id,5);
  for(const r of linked)for(const id of R[r].terms)bonus(id,6);
  for(const r of s.owned){
    const pair=stats.pairs[r];
    if(pair?.total>=30){
      for(const [id,n] of Object.entries(pair.terms))bonus(id,5*n/pair.total);
    }
  }
  route?.terms.forEach((id,i)=>bonus(id,4-i));
  stages.forEach((id,i)=>bonus(id,8-2*i));
  for(const id of score.keys()){
    if(fitsTeam(id))bonus(id,2);
    if(A[id].attrs.some(x=>/缩减/.test(x[0]))){
      const copies=s.sockets.filter(([key])=>key===id).length;
      if(copies)bonus(id,-Math.min(5,2*copies));
    }
  }
  const terms=[...score.keys()].sort((a,b)=>score.get(b)-score.get(a)).slice(0,5);

  const timing=new Map(Object.entries(tier.timing).map(([id,x])=>[StrategyData.aliases[id]||id,x]));
  const core=hints.core[first]||hints.core[s.owned[0]]||[];
  const items=new Set([...core,...(route?.gear||[]),...timing.keys()]);
  const gear=[...items].filter(id=>!held.has(id)&&Object.hasOwn(StrategyData.gear,id))
    .slice(0,5).map(id=>({id,name:StrategyData.gear[id],round:timing.get(id)??null}));
  const fallback=s.difficulty>5&&statsDifficulty!==s.difficulty;
  const cohort='难度 '+statsDifficulty+(fallback?' 参考':'')+' · '+stats.games.toLocaleString('zh-CN')+' 局';
  return {name:focus+'流',focus,reason,phase,terms,gear,team:team.text,cohort,
    ...nextPoint(m,s,focus,tier.follow||[])};
}
if(typeof module!=='undefined')module.exports={planBuild,exactStats,lineupRoles};
