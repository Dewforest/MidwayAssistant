function tierOptions(){
  const current=S.difficulty||S.diff;
  const names=['小丑','王牌小丑','宫廷小丑','花衣小丑','木偶王'];
  const ids=new Set([1,2,3,4,5,current,...Object.keys(StrategyData.high[S.hero]).map(Number).filter(n=>exactStats(S.hero,n).games)]);
  return [...ids].sort((a,b)=>a-b).map(n=>`<option value="${n}" ${n===current?'selected':''}>难度 ${n}${names[n-1]?' · '+names[n-1]:''}</option>`).join('');
}
function shopPanel(){
  if(!shopReadout)return '';
  const rows=market.items||[];
  const balance=Number.isInteger(market.gold)?num(market.gold)+' 金':'余额未读清';
  const alternatives=shopReadout.alternatives.map(({item,after})=>{
    const price=item.price?num(item.price)+' 金':'价格未知';
    const note=after<0?'，差 '+num(-after)+' 金':'';
    return `<span>${esc(item.name)} <small>${price}${note}</small></span>`;
  });
  return `<section class="shopping panel">
    <div class="flex"><b>${svg('bag',19)}${esc(shopReadout.title)}</b><span>${balance}</span></div>
    <p>${esc(shopReadout.why)}</p>
    ${alternatives.length?`<div class="alsoBuy"><small>备选</small>${alternatives.join('')}</div>`:''}
    <div class="shelf">${rows.map(x=>`<span class="${x.curse?'risky':x===shopReadout.item?'wanted':''}" title="${x.term?esc(cardName(M,{id:x.term,tier:x.tier})):x.kind==='target'?'合成总价':'当前报价'}">${esc(x.name)} <strong>${Number.isInteger(x.price)?num(x.price):'—'}</strong>${x.curse?' · 有代价':''}</span>`).join('')}</div>
    ${market.lives===1?`<small class="lastLife">仅剩 1 条命${market.lifeCost?' · 补命 '+num(market.lifeCost)+' 金':''}</small>`:''}
    </section>`;
}
function pointDetail(){
  if(picking)return '难度 '+M.statsDifficulty+' · 通关局首点参考';
  const slot=skillSlots[plan.next];
  return (slot?'技能栏第 '+slot+' 格 · ':'')+plan.skillNote;
}
function coachPanel(){
  const next=plan.next;
  const label=picking?'开局先学':plan.skillReady?(S.levelUp?'现在学':'下一点'):'加点参考';
  const difficulty=plan.cohort;
  const early=S.owned.find(id=>R[id].early===plan.focus);
  const status=picking?'选人阶段':S.result?(S.result==='win'?'通关':'未通关'):S.stage?'第 '+S.round+' 关 · '+S.stage:'第 '+S.round+' 关';
  const held=Object.entries(S.confirmed||{});
  return `<section class="coach panel">
    <div class="coachTop">
      <div class="routeName">${svg('target',18)}<b>${esc(plan.name)}</b><small>${esc(status)}</small></div>
      <div class="reviewTools">
        <button class="bare" ${action('review')}>${svg('replay',15)}复盘</button>
        ${isWin?`<button class="bare ${speaking&&!voiceError?'soundOn':''}" ${action('speech')} title="中文语音播报" aria-label="语音设置">${svg(speaking&&!voiceError?'audio':'silent',17)}语音</button>`:''}
      </div>
    </div>
    <div class="suggestions">
      <button class="point ${picking||S.levelUp&&plan.skillReady?'learnNow':''}" ${next?action('skill',next):'disabled'}>
        ${next?icon(H.skills[next].icon):svg('skill',24)}
        <span><b>${label} · ${esc(next||'等待技能栏')}</b><small>${esc(pointDetail())}</small></span>
      </button>
      <div class="priority"><small>${esc(plan.phase)}优先强化</small>
      ${plan.terms.slice(0,2).map(id=>`<button ${action('term',id)} title="${esc(A[id].target+' · '+shortTerm(A[id]))}">${icon(termIcon(id))}<span>${esc(A[id].target+' · '+shortTerm(A[id]))}</span></button>`).join('')}</div>
      <div class="targets"><small>装备目标 · 常见轮次</small><div>${plan.gear.slice(0,3).map(g=>`<span>${esc(g.name)}${g.round?` <em>第 ${g.round} 轮</em>`:''}</span>`).join('')||'目标装备已持有'}</div></div>
    </div>
    <div class="insight"><span>${esc(plan.reason)}${early?' · 大招可提前学习':''}</span><small>${esc(difficulty)}</small></div>
    <div class="squad">${(S.teammates||[]).map(id=>icon(D.heroes[id].icon,D.heroes[id].name)).join('')}<span>${esc(plan.team)}</span></div>
    ${S.items?.length?`<div class="kit">已识别　${S.items.map(id=>esc(itemName(id))).join('、')}</div>`:''}
    ${held.map(([slot,v])=>`<div class="kit">上次悬停核对 · 主格 ${+slot+1} · ${esc(itemName(v.item))}　${[...v.terms.map(([id,t])=>cardName(M,{id,tier:t})+(M.lock(id)?'（前置待确认）':'')),...v.notes].map(esc).join('；')||'未镶嵌'}</div>`).join('')}
    ${sceneError||readerError||voiceError?`<div class="warn">${esc(sceneError||readerError||voiceError)}</div>`:''}
    </section>`;
}
