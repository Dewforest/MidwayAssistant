'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs'),vm=require('node:vm');
const D=require('./data.json');
global.StrategyData=require('./strategy.json');
const {planBuild,exactStats,lineupRoles}=require('./strategy');
global.exactStats=exactStats;
const {model,emptyRun}=require('./engine');
const decide=s=>planBuild(model(D,s),s);
assert.deepEqual(Object.keys(lineupRoles).sort(),Object.keys(D.heroes).sort());
for(const tags of Object.values(lineupRoles))assert(tags.length&&tags.every(role=>['front','sustain','control','carry'].includes(role)));
const coverage={tiers:0,high:0,fallbacks:0,stages:0,picks:0,changes:0,paths:0,teams:0};
for(const [hero,h] of Object.entries(D.heroes)){
  const exact=StrategyData.high[hero];
  assert.equal(StrategyData.names[hero],h.name);
  for(const ally of Object.keys(lineupRoles)){
    const s=emptyRun(hero);
    s.teammates=[ally];
    assert(decide(s).team.includes(D.heroes[ally].name));
    coverage.teams++;
  }
  for(let difficulty=6;difficulty<=99;difficulty++){
    if(exactStats(hero,difficulty).games)continue;
    const s=emptyRun(hero);
    s.difficulty=difficulty;
    const m=model(D,s);
    assert.equal(m.statsDifficulty,5);
    assert.equal(m.stats.orders,h.stats[5].orders);
    assert(m.availableOrders().length&&planBuild(m,s).cohort.includes('参考'));
    coverage.fallbacks++;
  }
  for(const key of Object.keys(exact)){
    const difficulty=Number(key);
    const s=emptyRun(hero,Math.min(5,difficulty));
    s.difficulty=difficulty;
    const m=model(D,s);
    assert(m.availableOrders().length,hero+' '+key);
    assert.equal(m.stats.opening,h.stats[s.diff].opening);
    assert.equal(m.stats.pairs,h.stats[s.diff].pairs);
    if(difficulty>5){
      if(exactStats(hero,difficulty).games){
        coverage.high++;
        assert(m.stats.games>=30);
        assert.equal(m.statsDifficulty,difficulty);
        assert.equal(m.stats.games,exact[key].games);
      }else{
        assert.equal(m.statsDifficulty,5);
        assert(decide(s).cohort.includes('参考'));
      }
    }else{
      coverage.tiers++;
      for(const [id,stage] of Object.entries(StrategyData.builds[hero][key].stages)){
        assert(h.pool.includes(id));
        assert(stage.length===3&&stage.some(x=>x?.length));
        coverage.stages++;
      }
    }
    const result=decide(s);
    assert.equal(result.skillReady,false);
    assert(h.skills[result.next],hero+' has no starting point');
    assert(result.terms.length&&result.gear.length,hero+' has no build');
    assert(result.gear.every(x=>x.name===StrategyData.gear[x.id]&&(!x.round||x.round>=1&&x.round<=16)));
    for(const id of (difficulty>5?[]:h.pool)){
      s.owned=[id];
      const plans=[1,6,11].map(round=>{
        s.round=round;
        const before=JSON.stringify(s);
        const run=model(D,s);
        const plan=planBuild(run,s);
        assert.equal(JSON.stringify(s),before);
        assert(h.skills[plan.focus]&&plan.reason);
        assert(plan.terms.length&&plan.terms.every(k=>!run.lock(k)));
        assert.equal(new Set(plan.terms).size,plan.terms.length);
        assert(plan.gear.length>0);
        coverage.picks++;
        return plan;
      });
      assert.deepEqual(plans.map(p=>p.phase),['前期','中期','后期']);
      if(D.relics[id].early)assert.equal(plans[0].next,D.relics[id].early);
      if(new Set(plans.map(p=>p.terms.join(','))).size>1)coverage.changes++;
    }
  }
  const training=emptyRun(hero);
  for(const [name,def] of Object.entries(h.skills)){
    if(def.levels&&def.role!=='innate')training.levels[name]=0;
  }
  const all=model(D,training).availableOrders()[0].seq;
  for(const actual of all){
    const hint=decide(training);
    assert(hint.skillReady&&h.skills[hint.next],hero+' '+JSON.stringify(training.levels));
    assert(training.levels[hint.next]<h.skills[hint.next].levels);
    training.levels[actual]++;
    coverage.paths++;
  }
}
assert.equal(coverage.tiers,155);
assert(coverage.high>=31);
assert(coverage.changes>100);
assert.deepEqual(exactStats('lina',5),{});
assert.deepEqual(exactStats('lina',99),{});
assert.equal(coverage.fallbacks+coverage.high,31*94);
const mage=emptyRun('invoker');
mage.levels={'冰':8,'雷':9,'火':9};
assert.equal(decide(mage).next,'冰');
mage.levels.冰=9;
assert.equal(decide(mage).next,'');
const form=emptyRun('kez');
form.owned=['se-81'];
form.levels={'天隼冲击':1,'利爪飞掷':1,'翔影之钗':3,'渡鸦之纱':0};
assert.equal(decide(form).next,'渡鸦之纱');
const s=emptyRun('lina');
s.difficulty=6;
s.owned=['se-76'];
s.levels={'龙破斩':0,'光击阵':0,'炽魂':0,'神灭斩':0};
const start=decide(s);
assert.equal(start.focus,'神灭斩');
assert(start.skillReady&&start.next==='神灭斩');
assert(start.terms.includes('sa-121')&&start.terms.includes('hs-174'));
assert(start.gear.some(x=>x.id==='item_octarine_core'));
assert(start.gear.some(x=>x.id==='item_ultimate_scepter'));
assert(!start.terms.includes('hs-178'));
s.items=['item_octarine_core'];s.gear=['神杖'];
assert(!decide(s).gear.some(g=>s.items.includes(g.id)||g.id==='item_ultimate_scepter'));
s.owned=[];s.gear=[];s.items=[];
assert.equal(decide(s).next,'龙破斩');
s.levels.龙破斩=1;
assert.notEqual(decide(s).next,'龙破斩');
s.levels={'龙破斩':3,'光击阵':2,'炽魂':0,'神灭斩':0};
assert.equal(decide(s).next,'神灭斩');
s.levelUp=true;s.upgradeable=['炽魂'];
assert.equal(decide(s).next,'炽魂');
s.levels={'炽魂':4};s.upgradeable=[];
assert.equal(decide(s).next,'');
s.levels={};s.levelUp=false;
s.sockets=[['hs-163',3],['hs-164',3]];
assert.equal(decide(s).focus,'龙破斩');
s.teammates=['axe','largo','oracle'];
const team=decide(s).team;
assert(team.includes('斧王')&&team.includes('输出'));
s.teammates=['sniper','ursa','muerta'];
assert(decide(s).team.includes('前排'));
assert.notEqual(decide(s).team,team);

// The online validators share the same schema and must neither expose new IDs
// to the UI nor allow a locked-only level order to replace a usable one.
const read=f=>fs.readFileSync(f,'utf8');
const context={D,StrategyData,isWin:false,structuredClone};
const src=read('./strategy.js')+'\n'+read('./feeds.js').split('const localDate=')[0];
vm.runInNewContext(src,context);
const brain=structuredClone(StrategyData.high);
const book=Object.fromEntries(Object.entries(StrategyData.builds).map(([k,h])=>[k,Object.fromEntries(Object.entries(h).map(([d,builds])=>[d,{builds}]))]));
const valid=context.validatedHigh(brain,D);
assert.equal(valid.lina[6].games,brain.lina[6].games);
assert.equal(context.validatedBuilds(book,D).lina[5].routes.length,3);
for(const row of brain.lina[6].orders)row.seq[0]='神灭斩';
assert(!context.validatedHigh(brain,D).lina[6]);
brain.lina[6].orders[0].seq[0]='未知技能';
assert.throws(()=>context.validatedHigh(brain,D));
const malformed=structuredClone(book);
malformed.lina[5].builds.routes[0].gear[0]='<not-an-item>';
assert.throws(()=>context.validatedBuilds(malformed,D));
console.log('PASS: builds, confirmed ranks, locked upgrades, team roles, simulated gear, isolation of source data',coverage);
