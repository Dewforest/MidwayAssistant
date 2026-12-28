const assert=require('node:assert/strict');
const D=require('./data.json');
const {model,emptyRun,validRun,tierStart,tierValid,tierValue}=require('./engine');
let series=0,checks=0,terms=new Set(),pairs=0;
for(const [key,h] of Object.entries(D.heroes)){
  for(let i=1;i<=5;i++){
    const state=emptyRun(key,i);
    const m=model(D,state);
    assert(validRun(D,state));
    assert(m.availableOrders().length);
    for(const o of m.availableOrders()){
      assert.equal(o.seq.length,10);assert(o.seq.every(n=>h.skills[n]));
    }
    assert(m.recommendations().length);
    for(const r of m.recommendations()){
      assert.equal(m.lock(r.id),'');assert(r.n<=r.total);assert(r.n>0);
    }
    for(const [id,v] of Object.entries(m.stats.opening)){
      assert(h.pool.includes(id));assert(v.record[0]<=v.record[1]);
      for(const [k,c] of v.buys){assert(D.aff[k]);assert(c<=v.record[1])}
      pairs++;
    }
    series++;
  }
  const s=emptyRun(key,5);
  s.owned=h.pool;s.gear=['神杖','魔晶'];
  const m=model(D,s);
  for(const id of m.made){
    const a=D.aff[id];
    terms.add(id);
    for(const t of [1,2,3,4,5]){
      assert.equal(m.canAdd(id,t),!a.disabled&&tierValid(a,t));
      if(!m.canAdd(id,t))continue;
      for(const row of a.attrs){
        assert(Number.isFinite(tierValue(row,t)));
        for(const n of a.relic?[null]:a.target.split(' / ')){
          const p=m.preview(id,row,t,n);
          assert(!/NaN|Infinity|undefined/.test(p.before+p.after),id);
          s.sockets.push([id,t]);
          assert.equal(m.preview(id,row,t,n).before,p.after);
          s.sockets.pop();
          checks++;
        }
      }
    }
  }
  for(const r of h.pool){
    const run=emptyRun(key);
    run.owned.push(r);
    const dm=model(D,run);
    assert(dm.availableOrders().length);
    assert.equal(dm.made.size,dm.skillIDs.length+D.relics[r].terms.length);
    for(const id of D.relics[r].terms){
      assert(dm.canAdd(id,tierStart(D.aff[id])));
      run.sockets.push([id,tierStart(D.aff[id])]);
    }
    for(const t of dm.recommendations())assert.equal(dm.lock(t.id),'');
    assert(validRun(D,run));
    const total=dm.pool().rows.reduce((sum,r)=>sum+r.chance,0);
    assert(Math.abs(total-.9)<1e-6);
    const total2=dm.pool(true).rows.reduce((sum,r)=>sum+r.chance,0);
    assert(Math.abs(total2-1)<1e-6);
  }
}
assert.equal(terms.size,794);
const q=emptyRun('lina');
const d=model(D,q);
const start=d.pool().rows.find(r=>r.name==='龙破斩');
assert.equal(start.weight,1);
assert.equal(d.lock('sa-121'),'需持有纪念品');
assert.equal(d.lock('hs-178'),'需神杖');
assert.equal(d.preview('hs-163',D.aff['hs-163'].attrs[0],3,'龙破斩').after,'500');
q.sockets.push(['hs-163',3],['hs-163',4]);
assert.equal(d.pool().rows.find(r=>r.name==='龙破斩').weight,1);
q.round=4;
assert.equal(d.pool().rows.find(r=>r.name==='龙破斩').weight,1.25);
q.round=6;
assert.equal(d.pool().rows.find(r=>r.name==='龙破斩').weight,1.5);
q.owned=['se-76'];q.sockets.push(['sa-121',3]);
const d2=model(D,q);
assert.equal(d2.relicValue(D.relics['se-76'],'额外光束数量'),3);
assert.equal(d2.preview('hs-174',D.aff['hs-174'].attrs[0],3,'神灭斩').before,'950');
assert.equal(d2.preview('hs-174',D.aff['hs-174'].attrs[0],3,'神灭斩').after,'1250');
assert(!d2.canAdd('sa-121',2));
assert(validRun(D,q));
q.owned=[];
assert(!validRun(D,q));
console.log({heroes:Object.keys(D.heroes).length,series,terms:terms.size,checks,pairs});
