// Currency comes only from a coin-marked line in the current frame. Never
// substitute the catalogue price for a sale, a surcharge or a partial recipe.
function marketNumber(lines){
  if(!lines||lines.length!==1)return;
  const raw=lines[0].normalize('NFKC').trim();
  if(!/^(?:0|[1-9]\d{0,5}|[1-9]\d{0,2}[,.，]\d{3})$/.test(raw))return;
  return Number(raw.replace(/[,.，]/g,''));
}

function marketTerm(m,row,lines){
  if(!lines?.length||row.tier<1||row.tier>5)return;
  const title=lines[0],body=lines.slice(1).join(' ');
  const name=Object.keys(m.H.skills).find(n=>title===n)||m.H.pool.find(id=>m.R[id].name===title);
  if(row.target&&name&&row.target!==name)return;
  const target=name||row.target;
  if(!target||(!Object.hasOwn(m.H.skills,target)&&!m.H.pool.includes(target)))return;
  if(!/[0-9]/.test(body))return;
  const term=readTerm(m,target,body,row.tier);
  if(term&&tierValid(m.A[term.id],row.tier))return term;
}

function marketSockets(m,rows,texts){
  const sockets=[],socketNotes=[];
  for(const [index,row] of rows.entries()){
    const lines=texts[index];
    const term=marketTerm(m,row,lines);
    if(term){sockets.push([term.id,term.tier]);continue}
    // Item-specific modifiers can be amplified. Record the displayed value
    // without adding it to the hero's skill statistics.
    const fields={'物品基础属性':'属性和被动加成','物品主动技能':'主动技能加成','物品额外充能':'额外充能次数','相邻增幅':'相邻强化威力','强化增幅':'强化威力'};
    const label=lines?.[0],field=fields[label];
    const amount=lines?.[1]?.match(/[：:]\+?(\d{1,4}(?:\.\d+)?%?)$/)?.[1];
    if(!Object.hasOwn(fields,label)||!lines[1]?.startsWith(field)||!amount||!tiers[row.tier-1])return;
    socketNotes.push(tiers[row.tier-1]+' · '+label+' +'+amount);
  }
  return {sockets,socketNotes};
}

async function parseMarket(hero,raw){
  const m={H:D.heroes[hero],A:D.aff,R:D.relics};
  const gearSlots=raw.slots;
  const result={shopOpen:raw.open,gearSlots,equipment:gearSlots.filter(Boolean)};
  const offers=raw.offers||[],rows=raw.rows||[];
  const reads=await readStrips([raw.gold,raw.life,...offers.map(o=>o.price),...offers.map(o=>o.addon?.text),...rows.map(o=>o.text),raw.hudGold]);
  const hudGold=reads.pop();
  const gold=marketNumber(reads[0])??marketNumber(hudGold);
  if(gold!==undefined)result.gold=gold;
  if(raw.open){
    result.items=[];
    if(raw.lives)result.lives=raw.lives;
    const life=marketNumber(reads[1]);
    if(!raw.small&&life>=50&&life<=9999)result.lifeCost=life;
    for(const [i,offer] of offers.entries()){
      const {id,kind,parent,curse,addon}=offer;
      const gear=MarketData.items[id];
      if(!gear)continue;
      const price=marketNumber(reads[2+i]);
      const item={id,name:gear.name,kind,parent,
        curse:!!curse||kind==='target'&&offers.some(o=>o.parent===id&&o.curse)};
      // Icon and price are independent evidence. Never price a sale from the catalogue.
      if(price>=20&&price<=20000&&(!raw.small||price===gear.cost)&&
        (kind!=='sale'||price<gear.cost&&price>=gear.cost*.3)&&
        (kind!=='part'||(offer.adjusted?price<=gear.cost*3&&price>=gear.cost*.3:price===gear.cost)))item.price=price;
      if(addon){
        const c=marketTerm(m,addon,reads[2+offers.length+i]);
        if(c){item.term=c.id;item.tier=c.tier}
      }
      result.items.push(item);
    }
  }else if(rows.length&&gearSlots[raw.hover]){
    const details=marketSockets(m,rows,reads.slice(2+offers.length*2));
    if(details)Object.assign(result,{socketSlot:raw.hover},details);
  }
  return result;
}

function shopAdvice(m,s,plan,market){
  if(!market?.shopOpen)return null;
  const {gold,items=[]}=market;
  const canonical=id=>MarketData.aliases[id]||id;
  const owned=new Set([...(s.items||[]),...(market.equipment||[])].map(canonical));
  if(s.gear.includes('魔晶'))owned.add('item_aghanims_shard');
  if(s.gear.includes('神杖'))owned.add('item_ultimate_scepter');
  const goals=plan.gear.filter(g=>!owned.has(canonical(g.id)));
  // Traverse recipes from the desired items, stopping at parts already equipped.
  // A glove still builds into Mjollnir when the Maelstrom header is obscured.
  const paths=new Map();
  for(const [i,g] of goals.entries())paths.set(canonical(g.id),{goal:g,depth:0,rank:i});
  for(const [id,path] of paths){
    for(const part of MarketData.items[id]?.parts||[]){
      if(owned.has(part)||paths.has(part))continue;
      paths.set(part,{...path,depth:path.depth+1});
    }
  }
  const candidates=[];
  for(const item of items){
    const {price,parent,term}=item,id=canonical(item.id);
    if(owned.has(id)||item.curse)continue;
    const path=paths.get(id),parentPath=paths.get(canonical(parent));
    const rank=term&&!m.lock(term)?plan.terms.indexOf(term):-1;
    if(!path&&!parentPath&&rank<0)continue;
    const direct=path?.depth===0;
    const goal=path?.goal||parentPath?.goal;
    const score=(direct?100-path.rank*5:goal?60-(path||parentPath).rank*3:0)+
      (parentPath?10:0)+(rank>=0?65-rank*3:0);
    const why=rank>=0?'附带 '+m.A[term].target+' · '+shortTerm(m.A[term]):
      direct?'当前路线核心装备':'用于合成'+goal.name;
    const after=Number.isInteger(gold)&&Number.isInteger(price)?gold-price:undefined;
    candidates.push({item,score,why,after});
  }
  if(!candidates.length){
    const target=goals.find(g=>!items.some(x=>x.curse&&canonical(x.id)===canonical(g.id)));
    const title=target?'路线目标 · '+target.name:'本轮跳过';
    const why=items.length?'当前货架未见合适的装备':'货架未读清，仅展示路线目标';
    return {title,why,detail:why,alternatives:[]};
  }
  // Show affordable options first. Unknown costs still allow a ranking, never a spending claim.
  const budget=c=>c.after===undefined?1:c.after<0?2:0;
  candidates.sort((a,b)=>budget(a)-budget(b)||b.score-a.score||(a.item.price??Infinity)-(b.item.price??Infinity));
  const [best,...rest]=candidates;
  const {item,after}=best,{id,name,price,kind}=item;
  const total=kind==='target';
  const action=after===undefined?'优先看':after<0?(total?'攒钱合成':'攒钱买'):total?'优先合成':'建议买';
  const amount=price?(total?'合成 ':'')+price+' 金':'价格未读清';
  const balance=after===undefined?'':after<0?' · 差 '+(-after)+' 金':' · 剩 '+after+' 金';
  const detail=amount+balance;
  const full=market.gearSlots?.every(Boolean);
  const why=best.why+' · '+detail+(full&&!total?' · 主格已满':'');
  const alternatives=rest.filter((c,i)=>c.item.id!==id&&rest.findIndex(v=>v.item.id===c.item.id)===i).slice(0,2);
  return {title:action+name,why,detail:price?detail:best.why,id,item,price,after,alternatives};
}
