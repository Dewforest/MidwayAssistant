function tierOptions(){
  const current=S.difficulty||S.diff;
  const names=['小丑','王牌小丑','宫廷小丑','花衣小丑','木偶王'];
  const ids=new Set([1,2,3,4,5,current,...Object.keys(StrategyData.high[S.hero]).map(Number).filter(n=>exactStats(S.hero,n).games)]);
  return [...ids].sort((a,b)=>a-b).map(n=>`<option value="${n}" ${n===current?'selected':''}>难度 ${n}${names[n-1]?' · '+names[n-1]:''}</option>`).join('');
}
function shelfRows(rows){
  const groups=[];
  for(const row of rows){
    const head=groups.at(-1)?.[0];
    const sameSale=row.kind==='sale'&&head?.kind==='sale';
    const sameRecipe=row.kind==='part'&&head&&head.kind!=='sale'&&row.parent===(head.kind==='target'?head.id:head.parent);
    if(!sameSale&&!sameRecipe)groups.push([]);
    groups.at(-1).push(row);
  }
  return groups.map(group=>`<div class="shelfGroup">
    ${group[0].kind!=='target'?`<b>${group[0].kind==='sale'?'限时特惠':'配件'}</b>`:''}
    ${group.map(x=>`<div class="offer ${x.kind} ${x.curse?'risky':x===shopReadout.item?'wanted':''}" title="${x.term?esc(cardName(M,{id:x.term,tier:x.tier})):x.kind==='target'?'合成总价':'当前报价'}">
      <span>${esc(x.name)}${x.curse?'<em>有代价</em>':''}</span><strong>${Number.isInteger(x.price)?num(x.price):'—'}</strong></div>`).join('')}
  </div>`).join('');
}
function shopPanel(){
  if(!shopReadout)return '';
  const {title,benefit,why,item,price,after,shortfall,packed,alternatives}=shopReadout;
  const rows=market.items||[];
  const funds=Number.isInteger(market.gold)?num(market.gold):'未读清';
  const life=market.lives===1?'仅剩 1 条命'+(market.lifeCost?'，补命需 '+num(market.lifeCost)+' 金':''):'';
  const warnings=[packed?'主格已满':'',life,shortfall?'买后补命还差 '+num(shortfall)+' 金':''].filter(Boolean);
  return `<section class="shopping panel">
    <div class="purchase">
      <div class="recommend">
        <h2>${esc(title)}</h2><p>${item?.term?icon(termIcon(item.term)):''}${esc(benefit||why)}</p>
      </div>
      <div class="cost">
        <div><small>当前金币</small><b>${svg('coin',18)}${funds}</b></div>
        ${item?`<div><small>${item.kind==='target'?'合成总价':'售价'}</small><b>${price?num(price):'未读清'}</b></div>
        <div><small>${after<0?'还差':'买后余额'}</small><b class="${after<0?'deficit':after>=0?'good':''}">${after===undefined?'—':num(Math.abs(after))}</b></div>`:''}
      </div>
    </div>
    ${warnings.length?`<div class="lastLife">${svg('info',15)}${warnings.join(' · ')}</div>`:''}
    ${alternatives.length?`<div class="alsoBuy"><small>备选</small>${alternatives.map(({item,after})=>`<span>${esc(item.name)} <small>${item.price?num(item.price)+' 金':'价格未读清'}${after<0?'，差 '+num(-after)+' 金':''}</small></span>`).join('')}</div>`:''}
    ${rows.length?`<button class="shelfToggle" ${action('shelf')} aria-expanded="${document.body.classList.contains('showShelf')}" aria-controls="shelf">本轮货架 · ${rows.length} 件${svg('down',15)}</button><div class="shelf" id="shelf">${shelfRows(rows)}</div>`:''}
    </section>`;
}
function pointDetail(){
  if(picking)return '难度 '+M.statsDifficulty+' · 通关局首点参考';
  const slot=skillSlots[plan.next];
  return (slot?'技能栏第 '+slot+' 格 · ':'')+plan.skillNote;
}
function levelPanel(){
  const next=plan.next;
  const label=picking?'开局先学':plan.skillReady?(S.levelUp?'现在学':'下一点'):'加点参考';
  return `<section class="levelPlan panel">
    <button class="point ${picking||S.levelUp&&plan.skillReady?'learnNow':''}" ${next?action('skill',next):'disabled'}>
      ${next?icon(H.skills[next].icon):svg('skill',30)}
      <span><small>${label}</small><b>${esc(next||'等待技能栏')}</b><small>${esc(pointDetail())}</small></span>
    </button>
    ${orderPanel()}
    </section>`;
}
function coachPanel(){
  const early=S.owned.find(id=>R[id].early===plan.focus);
  const status=picking?'选人阶段':S.result?(S.result==='win'?'通关':'未通关'):S.stage?'第 '+S.round+' 关 · '+S.stage:'第 '+S.round+' 关';
  const held=Object.entries(S.confirmed||{});
  return `<section class="coach panel">
    <div class="coachTop">
      <h2>${svg('target',19)}${esc(plan.name)}</h2>
      <small>${esc(status)}</small>
    </div>
    <div class="insight">${esc(plan.reason).replaceAll(' 局','&nbsp;局')}${early?' · 大招可提前学习':''}</div>
    <div class="priority"><h3>${esc(plan.phase)}优先强化</h3>
      ${plan.terms.slice(0,2).map(id=>`<button ${action('term',id)}>${icon(termIcon(id))}<span>${esc(A[id].target)} <strong>${esc(shortTerm(A[id]))}</strong></span>${svg('right',14)}</button>`).join('')}</div>
    <div class="targets"><h3>装备目标 <small>常见轮次</small></h3>
      ${plan.gear.slice(0,3).map(g=>`<div>${esc(g.name)}<small>${g.round?'第 '+g.round+' 轮':''}</small></div>`).join('')||'目标装备已持有'}</div>
    ${S.items?.length?`<div class="kit">已识别　${S.items.map(id=>esc(itemName(id))).join('、')}</div>`:''}
    ${held.map(([slot,v])=>`<div class="kit">上次悬停核对 · 主格 ${+slot+1} · ${esc(itemName(v.item))}　${[...v.terms.map(([id,t])=>cardName(M,{id,tier:t})+(M.lock(id)?'（前置待确认）':'')),...v.notes].map(esc).join('；')||'未镶嵌'}</div>`).join('')}
    <div class="squad">${(S.teammates||[]).map(id=>icon(D.heroes[id].icon,D.heroes[id].name)).join('')}<span>${esc(plan.team)}</span></div>
    ${sceneError||readerError||voiceError?`<div class="warn">${esc(sceneError||readerError||voiceError)}</div>`:''}
    <div class="reviewTools">
      <small>${esc(plan.cohort)}</small>
      <button class="bare" ${action('review')}>${svg('replay',15)}复盘</button>
      ${isWin?`<button class="bare ${speaking&&!voiceError?'soundOn':''}" ${action('speech')} title="中文语音播报" aria-label="语音设置">${svg(speaking&&!voiceError?'audio':'silent',17)}语音</button>`:''}
    </div>
  </section>`;
}
