'use strict';
function cardName(m,c){
  const a=m.A[c.id];
  if(a)return a.target+' · '+shortTerm(a)+(c.tier?' · '+tiers[c.tier-1]:'');
  return m.R[c.id]?.name||gifts[c.id]?.[0]||'未识别';
}
function cardDetail(m,c){
  const a=m.A[c.id];
  if(a)return c.tier?a.attrs.map(r=>clean(r[0])+' '+field(tierValue(r,c.tier),r[0],true)).join(' · '):'品质未确认';
  const r=m.R[c.id];
  if(r)return (r.links.join('、')||'通用效果')+' · '+r.terms.length+' 条强化';
  return c.amount?'获得 '+c.amount+' 金币':gifts[c.id]?.[1]||'';
}

function readTerm(m,target,text,quality=0){
  const normalize=s=>s.replace(/（%）|[\s·：:%+]/g,'').replaceAll('冷却时间减少','冷却缩减').replaceAll('魔法消耗降低','魔耗降低')
    .replace(/C[O0]{1,2}L?D[O0]WN/gi,'冷却缩减').replace(/MANAC[O0][S5]T/gi,'魔耗降低').replace(/DAMAGE/gi,'伤害');
  const line=normalize(text);
  const numbers=[...text.matchAll(/\d+(?:\.\d+)?/g)].map(v=>+v[0]);
  const grade=quality||tiers.findIndex(t=>text.includes(t))+1||(/传奇/.test(text)?4:0);
  const ids=(m.H.skills[target]||m.R[target])?.terms||[];
  const options=[];
  for(const id of ids){
    const a=m.A[id];
    if(a.disabled)continue;
    const labels=a.attrs.map(row=>normalize(row[0]));
    const matched=labels.filter(s=>line.includes(s)||s.endsWith('伤害')&&line.includes('伤害')&&s.length<=4);
    const cooldown=labels.includes('冷却缩减')&&/冷却时间|魔法消耗/.test(line);
    if(!matched.length&&!cooldown)continue;
    const fits=[1,2,3,4,5].filter(t=>tierValid(a,t)&&a.attrs.some(row=>numbers.includes(Math.abs(tierValue(row,t)))));
    if(grade&&!tierValid(a,grade))continue;
    const t=grade||(fits.length===1?fits[0]:0);
    const score=matched.reduce((n,s)=>n+s.length,0)+(cooldown?2:0)+(fits.length?3:0);
    options.push({id,tier:t,score});
  }
  options.sort((a,b)=>b.score-a.score);
  const best=options[0];
  if(!best||best.score===options[1]?.score)return null;
  return {id:best.id,tier:best.tier};
}

function identify(m,raw,lines){
  const text=lines.join(' ').replace(/傳奇/g,'传奇').replaceAll('強化','强化');
  const title=lines[0]||'';
  if(raw.tier){
    let target=raw.skill||raw.relic||Object.keys(m.H.skills).find(s=>title.includes(s));
    // A shared upgrade prints the second stance beneath the two stats.
    // Require two distinct matching characters in each of its two names.
    if(!target&&lines.length===4){
      const matches=(name,line)=>new Set([...name].filter(c=>line.includes(c))).size>=2;
      const pairs=Object.keys(m.H.skills).filter(name=>matches(name,title)&&m.H.skills[name].terms.some(id=>{
        const [first,second]=m.A[id].target.split(' / ');
        return first===name&&second&&matches(second,lines[3]);
      }));
      if(pairs.length===1)target=pairs[0];
    }
    return target?readTerm(m,target,text,raw.tier):null;
  }
  if(raw.pack===3||raw.pack===4)return {id:'pack'+raw.pack};
  if(/(传奇|传说).*纪念品强化/.test(text))return {id:'pack4'};
  if(/稀有.*纪念品强化/.test(text))return {id:'pack3'};
  if(/拿走金钱|获得\d+[金全]钱/.test(text)||raw.gold&&/\d{3,4}[金全]/.test(text)){
    const amount=Number(text.match(/获得(\d+)[金全]钱/)?.[1]);
    return amount?{id:'gold',amount}:{id:'gold'};
  }
  for(const [id,[name]] of Object.entries(gifts))if(title.includes(name))return {id};
  if(/8%/.test(text)&&/技.*增强/.test(text))return {id:'spell_amp'};
  if(/15%/.test(text)&&/抗性/.test(text))return {id:'magic_resistance'};
  const relic=raw.relic||m.H.pool.find(r=>title.includes(m.R[r].name));
  if(relic&&m.H.pool.includes(relic)){
    if(m.made.has(m.R[relic].terms[0]) && /强化|[+＋]/.test(text))return readTerm(m,relic,text);
    return {id:relic};
  }
  const target=raw.skill||Object.keys(m.H.skills).sort((a,b)=>b.length-a.length).find(n=>text.includes(n));
  return target?readTerm(m,target,text):null;
}

function rankCards(m,s,cards,plan){
  if(cards.length!==3||cards.some(c=>!c))return null;
  const {R,A,stats,H}=m;
  const ids=cards.map(c=>c.id);
  const relics=ids.filter(id=>R[id]&&!s.owned.includes(id));
  const event=ids.map(id=>gifts[id]?.[2]).find(Boolean);
  const option=ids.find(id=>id==='pack3'||id==='pack4');
  const evidence=(row,source)=>source+'选取率 '+pct(...row)+' · '+row[1].toLocaleString('en-US')+' 次出现';
  if(event&&event!=='SouvenirDealer'){
    const samples=stats.dialogs[event]||{};
    const byPick=ids.map((id,i)=>{
      let row=samples[id];
      if(id==='plunge'||id==='splash'){
        const group=Object.entries(samples).filter(([k])=>k.startsWith(id+'_')).map(([,r])=>r);
        row=group.reduce(([a,b],[p,t])=>[a+p,b+t],[0,0]);
      }
      return {i,row};
    }).filter(x=>x.row?.[1]>=30);
    if(byPick.length===3){
      byPick.sort((a,b)=>b.row[0]/b.row[1]-a.row[0]/a.row[1]);
      const {i,row}=byPick[0];
      return {i,why:evidence(row,H.name+'同难度')};
    }
    const prefer=H.attr==='智力'?['spell_amp','cooldown_reduction','gold']:['magic_resistance','gold'];
    const i=prefer.map(id=>ids.indexOf(id)).find(i=>i>=0);
    return i===undefined?null:{i,why:'同难度样本有限 · 按主属性和奖励类型建议'};
  }
  if(relics.length){
    const id=m.compare(relics);
    const pack=stats.dialogs.SouvenirDealer?.souvenir_augment;
    const focus=s.owned.some(r=>R[r].links.length);
    if(option&&s.owned.length&&((pack?.[1]>=30&&pack[0]/pack[1]>=.5)||(option==='pack4'&&focus))){
      return {i:ids.indexOf(option),why:pack?.[1]>=30&&pack[0]/pack[1]>=.5?evidence(pack,'同英雄随机强化'):'已有技能联动纪念品 · 优先传奇强化'};
    }
    if(id){
      const pair=m.together(id),r=stats.opening[id]?.record;
      return {i:ids.indexOf(id),why:s.owned.length?'与'+R[pair.id].name+'同持 '+pct(pair.n,pair.total):'首拿通关 '+pct(...r)+' · '+r[1].toLocaleString('en-US')+' 局'};
    }
    const priority=r=>R[r].links.length*2+Number(!!R[r].early)+Number(H.main.includes(r));
    const best=[...relics].sort((a,b)=>priority(b)-priority(a)||(stats.opening[b]?.record[1]||0)-(stats.opening[a]?.record[1]||0))[0];
    return {i:ids.indexOf(best),why:'搭配样本有限 · 参考技能联动和首拿频次'};
  }
  if(!cards.every(c=>A[c.id]))return null;
  const rec=m.recommendations();
  const list=cards.map(({id,tier},i)=>{
    if(m.lock(id)||!tier||!m.canAdd(id,tier))return null;
    const a=A[id],buy=stats.scrolls[id],rank=rec.findIndex(r=>r.id===id);
    const linked=a.relic?s.owned.includes(a.relic):s.owned.some(r=>R[r].links.includes(a.target));
    const frequency=buy?.[1]>=30?buy[0]/buy[1]:0;
    const route=plan?.terms?.indexOf(id)??-1;
    const score=frequency+(linked?.2:0)+(rank>=0?.25/(rank+1):0)+.07*tier+(route>=0?.18/(route+1):0);
    const why=route>=0?'适合'+plan.name:linked?'联动本局纪念品':buy?.[1]>=30?'同英雄卷轴购买率 '+pct(...buy):'参考强化品质和常用词条';
    return {i,score,why};
  }).filter(Boolean);
  return list.sort((a,b)=>b.score-a.score)[0]||null;
}

function parseCost(lines){
  const line=lines.join('').replace(/[\s，。；,.：:！]/g,'').replaceAll('－','-').replaceAll('％','%');
  const m=/^(?:失去|减少|降低|-)(\d{1,2})(%|点)?(全属性|力量|智力|敏捷|最大生命值|最大魔法值|基础攻击力|攻击速度|移动速度|护甲|魔法抗性|技能增强|冷却缩减)$/.exec(line);
  const tail=/^(全属性|力量|智力|敏捷|最大生命值|最大魔法值|基础攻击力|攻击速度|移动速度|护甲|魔法抗性|技能增强|冷却缩减)-(\d{1,2})(%|点)?$/.exec(line);
  if(!m&&!tail)return null;
  const name=m?m[3]:tail[1],n=Number(m?m[1]:tail[2]),percent=(m?m[2]:tail[3])==='%';
  if(n<1||n>50||(['基础攻击力','最大生命值','最大魔法值','魔法抗性','技能增强'].includes(name)&&!percent))return null;
  return {name,n,percent,label:name+' −'+n+(percent?'%':'')};
}
function decide(m,s,cards,plan){
  const top=rankCards(m,s,cards,plan);
  if(!top)return null;
  const redact=cards.some(c=>c.unknownCost);
  const selected=cards[top.i],cost=selected.cost;
  // Only compare losses on the same scale. Never assign an invented exchange
  // rate to health, attributes and damage, or treat unreadable print as zero.
  if(!redact&&cost){
    const other=cards.map((c,i)=>({c,i})).filter(({c})=>c.cost&&c.cost.name===cost.name&&c.cost.percent===cost.percent&&c.cost.n<cost.n);
    for(const {c,i} of other.sort((a,b)=>a.c.cost.n-b.c.cost.n)){
      if(!m.R[c.id]||!m.R[selected.id]||s.owned.includes(c.id))continue;
      const observed=[selected.id,c.id].map(id=>{
        if(!s.owned.length)return m.stats.opening[id]?.record;
        const p=m.together(id);
        return p&&[p.n,p.total];
      });
      if(observed.every(p=>p?.[1]>=30)&&Math.abs(observed[0][0]/observed[0][1]-observed[1][0]/observed[1][1])<=.02){
        return {i,why:'统计相差不超过 2 个百分点，少损失 '+(cost.n-c.cost.n)+(cost.percent?'%':' 点')+cost.name};
      }
    }
  }
  if(redact)top.uncertain=true;
  if(m.A[selected.id]&&cards.some(c=>m.lock(c.id)))top.why+=' · 跳过未确认前置';
  return top;
}
function pickImpact(m,s,c){
  if(!c)return '未读清';
  const a=m.A[c.id],r=m.R[c.id];
  if(a){
    if(m.lock(c.id))return m.lock(c.id)+' · 未计入';
    if(!c.tier)return '品质未确认';
    const target=a.target.split(' / ')[0];
    const level=!a.relic&&m.H.skills[target]?.levels&&!s.levels[target]?(s.levels[target]===0?'按 1 级':'按常规满级')+'估算 · ':'';
    return level+a.attrs.map(row=>{
      const p=m.preview(c.id,row,c.tier,target);
      return clean(row[0])+' '+p.before+' → '+p.after;
    }).join(' · ');
  }
  if(r)return (r.early?r.early+'可提前学'+(r.cap?'，上限 +1':''):r.links.join('、')||'通用效果')+' · 解锁 '+r.terms.length+' 条强化';
  if(c.id.startsWith('pack')&&s.owned.length===1)return '强化'+m.R[s.owned[0]].name+' · 词条随机';
  return cardDetail(m,c);
}
