let reader,readerError='',pending=null,lastDeal=0,popupWarning=false,waitingBag=null;
const places=['左边','中间','右边'];
let ocrRunning=null,ocrSeq=0;
const ocrQueue=[],deals=[];
function startReader(){
  if(reader||!isWin||!auto)return;
  const url=URL.createObjectURL(new Blob([$('#reader').textContent],{type:'text/javascript'}));
  reader=new Worker(url);
  URL.revokeObjectURL(url);
  const failed=reason=>{
    readerError='中文识别失败 · '+reason;
    toast(readerError);
    reader.terminate();reader=null;
    ocrRunning?.resolve([]);ocrRunning=null;
    for(const job of ocrQueue.splice(0))job.resolve([]);
  };
  reader.onerror=e=>failed(e.message);
  reader.onmessage=({data})=>{
    if(data.error){failed(data.error);return}
    if(!ocrRunning||ocrRunning.id!==data.id)return;
    ocrRunning.resolve(data.values);ocrRunning=null;
    runOCR();
  };
}
function runOCR(){
  if(ocrRunning||!ocrQueue.length)return;
  ocrRunning=ocrQueue.shift();
  const {id,strips}=ocrRunning;
  reader.postMessage({id,strips});
}
function readStrips(strips,urgent=false){
  if(readerError||!isWin||!auto||!strips.some(Boolean))return Promise.resolve(strips.map(()=>[]));
  startReader();
  return new Promise(resolve=>{
    const job={id:++ocrSeq,strips,resolve};
    // A card can disappear on the next click. Schedule it ahead of HUD work.
    if(urgent)ocrQueue.unshift(job);else ocrQueue.push(job);
    runOCR();
  });
}
const priceOf=c=>c?.cost?.label||(c?.unknownCost?'代价未读清':'');
function rewardPanel(){
  if(!pending?.cards||pending.closed)return '';
  const {cards,choice,context,state}=pending;
  if(pending.shop){
    if(!choice)return '';
    return `<section class="live scrollOffer panel">
      ${icon(termIcon(cards[0].id))}
      <div><div class="liveTitle"><b>强化卷轴 · ${esc(cardName(context,cards[0]))}</b><span>${esc(choice.why)}</span></div>
      <p>图鉴试算　${esc(pickImpact(context,state,cards[0]))}</p></div></section>`;
  }
  return `<section class="live panel">
    <div class="liveTitle"><b>${svg('target',19)}${choice?(choice.uncertain?'暂选':'选')+places[choice.i]+' · '+esc(cardName(context,cards[choice.i])):'正在核对三项奖励'}</b>
    <span>${choice?esc(choice.why):'信息不足或前置条件未确认'}</span></div>
    <div class="liveCards">${cards.map((c,i)=>{
      const key=c&&(R[c.id]?.icon||(A[c.id]&&termIcon(c.id)));
      return `<div class="liveCard ${choice?.i===i?'chosen':''}"><em>${places[i][0]}</em>${key?icon(key):svg(c?.id==='gold'?'bag':'diamond',26)}
        <div><b>${c?esc(cardName(context,c)):'未识别'}</b><small>${c?esc(pickImpact(context,state,c)):'不自动写入此项'}</small>${priceOf(c)?`<small class="debuff">${esc(priceOf(c))}</small>`:''}</div>${choice?.i===i?svg('check',19):''}</div>`
    }).join('')}</div></section>`;
}
function journal(){
  if(!S.picks.length)return '';
  return `<section class="panel pad journal">${head('check','自动记录',S.picks.length)}
    ${S.picks.slice().reverse().map(c=>`<div class="entry"><em>${c.shop?'购':c.slot?places[c.slot-1][0]:'栏'}</em><div><b>${esc(cardName(M,c))}</b>
      <small>${c.shop?'已购卷轴 · 镶嵌见装备栏':esc(cardDetail(M,c))}${c.id.startsWith('pack')?' · 随机词条待核对':''}</small>${priceOf(c)?`<small class="debuff">${esc(priceOf(c))}</small>`:''}</div></div>`).join('')}</section>`;
}
function trackBag(ids){
  const items=ids.filter(r=>H.pool.includes(r)&&!S.owned.includes(r));
  if(!items.length)return;
  mutate(()=>{
    for(const id of items){
      S.owned.push(id);S.picks.push({id});
      addEvent('纪念品栏',R[id].name);
    }
    view=items.at(-1);
  },'纪念品栏已同步 · '+items.map(r=>R[r].name).join('、'));
}
function recordDeal(deal){
  if(!deal.slot){
    if(deal.opening&&waitingBag?.length===1&&deal.cards.some(c=>c?.id===waitingBag[0])){
      beginRun(true);order=0;undo=[];compare=[];
    }
    render();return;
  }
  const c=deal.cards[deal.slot-1];
  if(!c){render();return}
  const {id}=c,label=cardName(M,c);
  const prior=S.picks.findLast(p=>p.id===id);
  if(R[id]&&!deal.opening&&S.owned.includes(id)){
    if(prior&&!prior.slot){
      Object.assign(prior,c,{slot:deal.slot});
      addEvent('选'+places[deal.slot-1],label,priceOf(c));save();
    }
    render();return
  }
  if(modal!=='connect')closeModal();
  tab='run';compare=[];order=0;
  mutate(()=>{
    if(deal.opening)beginRun(true);
    S.picks.push(deal.shop?{...c,shop:true}:{...c,slot:deal.slot});
    const note=[priceOf(c),!deal.shop&&deal.choice?'当时建议'+places[deal.choice.i]:''].filter(Boolean).join(' · ');
    addEvent(deal.shop?'购买卷轴':'选'+places[deal.slot-1],label,note);
    if(R[id]){
      S.owned.push(id);view=id;
    }else if(A[id]){
      const a=A[id];
      if(!a.relic||S.owned.includes(a.relic))view=a.relic||a.target.split(' / ')[0];
      if(M.canAdd(id,c.tier)){
        tier=c.tier;if(!deal.shop)S.sockets.push([id,tier]);
      }
    }
  },(deal.shop?'已购卷轴':'已记录'+places[deal.slot-1])+' · '+label);
  window.scrollTo(0,0);
}
function processCards(deal){
  deal.opening=!deal.shop&&deal.raw.every(r=>r.relic)&&(deal.rows[0]||[]).some(x=>/免费纪.*品|选择你的免费/.test(x));
  const state=deal.state=deal.opening?freshRun():S;
  const context=deal.context=model(D,state);
  const costs=deal.raw.some(c=>c.cost);
  deal.cards=deal.raw.map((raw,i)=>{
    const card=identify(context,raw,deal.rows[i+1]||[]);
    if(!card||!costs)return card;
    const cost=parseCost(deal.rows[i+1+deal.raw.length]||[]);
    return cost?{...card,cost}:{...card,unknownCost:true};
  });
  deal.raw=null;deal.rows=null;
  if(deal.shop){
    const c=deal.cards[0];
    if(c){
      const row=context.stats.scrolls[c.id];
      const why=context.lock(c.id)||(plan.terms.includes(c.id)?'本局优先强化':row?.[1]>=30?'同英雄卷轴购买率 '+pct(...row):'卷轴 · '+tiers[c.tier-1]);
      deal.choice={i:0,why};
    }
  }else deal.choice=decide(context,state,deal.cards,deal.opening?planBuild(context,state):plan);
  if(deal.closed||pending!==deal)return;
  if(deal.shop)shopTip(deal);
  else if(deal.choice){
    const choice=deal.choice,c=deal.cards[choice.i];
    const position=(choice.uncertain?'暂选':'选')+places[choice.i];
    const loss=priceOf(c),impact=pickImpact(context,state,c);
    const note=loss?[loss,impact].join('   ·   '):A[c.id]?impact:choice.why;
    showTip(deal,position+'   ·   '+cardName(context,c),note);
    say(position+'，'+(loss?loss.replace('−','减')+'，':'')+(A[c.id]?.target||cardName(context,c)));
  }
  render();
}
function showTip(deal,line,note){
  window.mwTip(deal.seq,line,note).then(ok=>{
    if(!ok&&pending===deal&&!deal.closed){popupWarning=true;toast('游戏提示条未显示，请检查窗口模式')}
  });
}
function shopTip(deal){
  const scroll=deal.choice?'强化卷轴   ·   '+cardName(deal.context,deal.cards[0]):'';
  if(shopReadout?.id){
    showTip(deal,shopReadout.title+'   ·   '+shopReadout.detail,scroll||shopReadout.why);
  }else if(scroll)showTip(deal,scroll,deal.choice.why);
}
// Resolve older receipts before scoring newer cards. The worker can finish
// after the player has already made another choice.
function drainDeals(){
  while(deals.length){
    const d=deals[0];
    if(d.cancelled){deals.shift();continue}
    if(!d.cards){
      if(!d.rows)return;
      processCards(d);
    }
    if(!d.closed)return;
    deals.shift();
    if(pending===d)pending=null;
    recordDeal(d);
  }
  if(waitingBag){
    const items=waitingBag;waitingBag=null;
    trackBag(items);
  }
}
function clearDeals(){
  deals.length=0;pending=null;waitingBag=null;
}
window.mwTable=ev=>{
  if(!auto||ev.hero!==matched||S.hero!==matched)return;
  if(ev.type==='bag'){
    // Two confirmed inventory frames can arrive before the closing receipt.
    if(deals.some(d=>!d.shop))waitingBag=ev.owned;
    else if(!S.result)trackBag(ev.owned);
    return;
  }
  if(ev.type==='cancel'||ev.type==='close'){
    if(!pending||pending.seq!==ev.seq||pending.closed)return;
    if(ev.type==='cancel'||(!ev.pick&&!waitingBag)){pending.cancelled=true;pending=null;render()}
    else{pending.closed=true;pending.slot=ev.pick}
    drainDeals();return;
  }
  const receipt=ev.type==='receipt'&&ev.pick>=1&&ev.pick<=3;
  if((ev.type!=='offer'&&!receipt)||ev.seq<=lastDeal||(!ev.scroll&&ev.cards?.length!==3))return;
  lastDeal=ev.seq;
  if(pending&&!pending.closed)pending.cancelled=true;
  const deal=pending={hero:ev.hero,seq:ev.seq,raw:ev.scroll?[ev.scroll]:ev.cards,shop:!!ev.scroll,closed:receipt,slot:ev.pick};
  deals.push(deal);
  const strips=[deal.raw.every(c=>c.relic)?ev.intro:null,
    ...deal.raw.map(c=>c.pack||(!deal.shop&&c.relic&&!S.owned.includes(c.relic))?null:c.text),
    ...deal.raw.map(c=>c.cost)];
  if(!readerError&&strips.some(Boolean)){
    readStrips(strips,true).then(rows=>{
      if(!deals.includes(deal))return;
      deal.rows=rows;drainDeals();
    });
  }else{deal.rows=[];drainDeals()}
};
