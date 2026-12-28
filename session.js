const nativeVoice=isWin&&typeof window.mwSpeak==='function';
const reviewKey='midway-run-reviews-24';
let speaking=nativeVoice,voiceError='',reviews=[],reviewPage=0;
try{
  speaking=nativeVoice&&localStorage.getItem('midway-speech')!=='off';
  const savedReviews=JSON.parse(localStorage.getItem(reviewKey)||'[]');
  reviews=savedReviews.filter(r=>r&&own(D.heroes,r.hero)&&Array.isArray(r.events)&&Array.isArray(r.relics)&&Array.isArray(r.stones)&&Array.isArray(r.items));
}catch{notice='本机复盘记录读取失败'}
function say(text,preview=false){
  if(!nativeVoice||(!preview&&(!speaking||voiceError)))return;
  window.mwSpeak(text,preview).catch(error=>{
    voiceError=String(error.message||error).slice(0,125);
    if(!voiceError.includes('语音'))voiceError='系统播报不可用，请检查中文语音包';
    toast(voiceError);updateSpeechSettings();
  });
}
function speechDialog(){
  showModal('speech','中文语音播报',`<div class="flex"><b>局内自动播报</b><button role="switch" aria-label="语音播报" aria-checked="${speaking}" class="checkToggle" ${action('speechSwitch')} ${nativeVoice?'':'disabled'}><i></i></button></div>
  <p class="desc">三选一先说位置和代价。可加点或商店出现明确建议时也会提示。只使用 Windows 本机普通话语音。</p>
  ${voiceError?`<p class="warn">${esc(voiceError)}</p>`:''}
  ${nativeVoice?`<button class="wide" ${action('listen')}>${svg('audio')} 试听「选中间，基础攻击力减百分之六」</button>`:'<p class="hint">在 Windows 桌面版中开启。</p>'}`);
}
function updateSpeechSettings(){
  if(modal==='speech')speechDialog();
  else refreshSettings('general');
}
function toggleSpeech(){
  speaking=!speaking;voiceError='';
  try{localStorage.setItem('midway-speech',speaking?'on':'off')}catch{toast('语音偏好未保存')}
  say(speaking?'已开启中文播报':'',true);updateSpeechSettings();render();
}
function addEvent(kind,title,note=''){
  const time=Date.now();
  S.startedAt??=time;
  S.events??=[];
  S.events.push({time,round:S.round,kind,title,note});
  if(S.events.length>160)S.events.shift();
}
function summaryOfRun(){
  return {hero:S.hero,started:S.startedAt,ended:S.events?.at(-1)?.time||S.startedAt,
    result:S.result,round:S.round,difficulty:S.difficulty||S.diff,name:plan.name,
    relics:S.owned.map(id=>R[id].name),items:(S.items||[]).map(itemName),
    stones:S.sockets.map(([id,t])=>A[id].target+' · '+shortTerm(A[id])+' · '+tiers[t-1]),
    events:S.events||[]};
}
function archiveRun(){
  if(!S.startedAt||!S.result&&!S.picks.length&&!S.owned.length&&S.round===1&&!S.sockets.length)return;
  const row=summaryOfRun();
  reviews=[row,...reviews.filter(x=>x.started!==row.started||x.hero!==S.hero)].slice(0,24);
  try{localStorage.setItem(reviewKey,JSON.stringify(reviews))}
  catch{toast('复盘写入失败，请检查本机存储空间')}
}
function freshRun(){
  const fresh=emptyRun(S.hero,S.diff);
  if(S.difficulty)fresh.difficulty=S.difficulty;
  return fresh;
}
let sceneGeneration=0,sceneBusy=false,lastHUD={},lastMarket={},market={},shopReadout=null,sceneError='';
let spokenSkill='',spokenShop='',startSeen=false;
let lastSkills={},skillSlots={},shownSkill='';
function skillTip(line='',note=''){
  if(!window.mwSkillTip)return;
  const key=line?JSON.stringify([S.hero,line,note]):'';
  if(key===shownSkill)return;
  shownSkill=key;
  window.mwSkillTip(S.hero,line,note).then(ok=>{
    if(!ok&&shownSkill===key)shownSkill='';
  }).catch(()=>{shownSkill='';popupWarning=true});
}
function clearSkills(){
  skillTip();
  lastSkills={};skillSlots={};spokenSkill='';
  delete S.upgradeable;
  delete S.levelUp;
}
function resetScene(){
  sceneGeneration++;sceneBusy=false;
  lastShelf.clear();
  lastHUD={};lastMarket={};market={};shopReadout=null;sceneError='';
  clearSkills();spokenShop='';startSeen=false;
}
function beginRun(opening){
  if(opening&&S.openingPending&&!S.result&&S.round===1){
    S.openingPending=false;
    return;
  }
  archiveRun();
  const next=freshRun();
  if(opening&&!S.result&&S.round===1&&!S.picks.length&&!S.owned.length&&S.teammates)next.teammates=S.teammates;
  S=next;resetScene();
  if(opening){
    addEvent('开局',H.name+' · 新一局');
  }
}
function reviewDialog(index=0){
  const rows=S.startedAt?[summaryOfRun(),...reviews.filter(r=>r.started!==S.startedAt||r.hero!==S.hero)]:reviews;
  reviewPage=Math.min(index,Math.max(0,rows.length-1));
  const r=rows[reviewPage];
  const resultName=(r,i)=>r.result==='win'?'通关':r.result==='loss'?'未通关':S.startedAt&&i===0?'当前局':'未读到结算';
  const label=(r,i)=>localDate(r.started)+'　'+D.heroes[r.hero].name+' · N'+r.difficulty+' · '+resultName(r,i);
  const lines=(title,values)=>values.length?`<h3>${title}</h3><p>${values.map(esc).join('、')}</p>`:'';
  const completed=rows.filter(r=>r.result);
  showModal('review','对局复盘',!r?'<p class="desc">识别到本局英雄画面或选卡后开始记录。最近 24 局保存在这台电脑上。</p>':
  `<div class="review"><select id="reviewSelect" aria-label="查看对局">${rows.map((row,i)=>`<option value="${i}" ${reviewPage===i?'selected':''}>${esc(label(row,i))}</option>`).join('')}</select>
  <div class="reviewHero">${icon(D.heroes[r.hero].icon)}<div><b>${esc(r.name)} · 第 ${r.round} 关</b><p>${resultName(r,reviewPage)}　${localDate(r.started)}</p></div></div>
  ${lines('纪念品',r.relics)}${lines('已识别装备',r.items)}${lines('强化试算记录',r.stones)}
  <h3>选择和成长</h3>${r.events.map(e=>`<div class="moment"><time>${localTime(e.time)}<br>第 ${esc(e.round)} 关</time><div>${esc(e.kind)} · <b>${esc(e.title)}</b>${e.note?`<p>${esc(e.note)}</p>`:''}</div></div>`).join('')}
  <p class="hint">本机保留最近 24 局。已确认结算 ${completed.length} 局，通关 ${completed.filter(x=>x.result==='win').length} 局。缺少结算画面时保留未知结果。</p></div>`,true);
}
const itemName=id=>MarketData.items[id]?.name||StrategyData.gear[id]||id;
const sameValue=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
function trackedStones(){
  return Object.values(S.confirmed||{}).flatMap(slot=>slot.terms);
}
function reconcileSlots(next,hover){
  const prior=S.activeSlots||[];
  const proven=S.confirmed||{};
  const old=trackedStones();
  for(let i=0;i<6;i++){
    if(prior[i]===next[i])continue;
    delete proven[i];
    if(next[i])addEvent('装备',itemName(next[i]),'主格 '+(i+1));
  }
  S.activeSlots=next;
  S.items=next.filter(Boolean);
  if(hover){
    const i=hover.socketSlot,entry={item:next[i],terms:hover.sockets,notes:hover.socketNotes||[]};
    if(!sameValue(entry,proven[i])){
      proven[i]=entry;
      const names=entry.terms.map(([id,t])=>A[id].target+' '+shortTerm(A[id])+' · '+tiers[t-1]);
      addEvent('核对镶嵌',itemName(entry.item),[...names,...entry.notes].join('、')||'确认空槽');
    }
  }
  S.confirmed=proven;
  syncStones(old);
}
function syncStones(old){
  // A purchase, a simulated stone and a visible socket are different evidence.
  // Count each observed stone once, even when several slots have the same term.
  const now=trackedStones(),remaining=[...now];
  for(const term of old){
    const i=remaining.findIndex(t=>sameValue(t,term));
    if(i>=0)remaining.splice(i,1);
    else{
      const index=S.sockets.findIndex(t=>sameValue(t,term));
      if(index>=0)S.sockets.splice(index,1);
    }
  }
  const simulated=[...S.sockets],m=model(D,S);
  for(const [id,t] of now){
    const i=simulated.findIndex(([key,tier])=>id===key&&tier===t);
    if(i>=0)simulated.splice(i,1);
    else if(m.canAdd(id,t))S.sockets.push([id,t]);
  }
}
function applyEquipment(row){
  const slots=row.gearSlots;
  if(!Array.isArray(slots)||slots.length!==6)return;
  const next=Array.from({length:6},(_,i)=>{
    const id=slots[i];
    return typeof id==='string'&&(!id||own(MarketData.items,id))&&lastMarket.gearSlots?.[i]===id?id:S.activeSlots?.[i]??null;
  });
  const index=row.socketSlot;
  const confirmed=Number.isInteger(index)&&index>=0&&index<6&&next[index]&&slots[index]===next[index]&&
    Array.isArray(row.sockets)&&row.sockets.every(([id,t])=>own(A,id)&&Number.isInteger(t)&&t>0&&t<=5&&tierValid(A[id],t));
  if(next.includes('item_ultimate_scepter')&&!S.gear.includes('神杖'))S.gear.push('神杖');
  if(confirmed||!sameValue(S.activeSlots,next))reconcileSlots(next,confirmed?row:null);
}
function foldHUD(h){
  const steady=k=>h[k]!==undefined&&sameValue(h[k],lastHUD[k]);
  if(steady('difficulty')&&Number.isInteger(h.difficulty)&&h.difficulty>=1&&h.difficulty<=99&&S.difficulty!==h.difficulty){
    S.difficulty=h.difficulty;S.diff=Math.min(5,h.difficulty);order=0;
    addEvent('难度','N'+h.difficulty);
  }
  if(steady('round')&&Number.isInteger(h.round)&&h.round>S.round&&h.round<=16){
    S.round=h.round;addEvent('进度','第 '+S.round+' 关',h.stage||'');
  }
  if(steady('stage')&&h.stage&&(!h.round||h.round===S.round))S.stage=h.stage;
  if(steady('teammates')&&h.teammates.length&&h.teammates.every(id=>own(D.heroes,id)))S.teammates=h.teammates;
  if(steady('gear'))for(const id of h.gear){
    if(['神杖','魔晶'].includes(id)&&!S.gear.includes(id)){
      S.gear.push(id);addEvent('解锁',id);
    }
  }
}
// The bar is sampled independently of slow OCR and of card/shop decisions.
// A transient covered slot must not erase a level or create a second voice cue.
window.mwSkills=(hero,bar,blocked=false)=>{
  if(!auto||scanState!=='matched'||matched!==hero||S.hero!==hero||S.result)return;
  const slots={};
  const h=hudRanks(H.skills,bar||[],slots);
  const learned=[];
  let changed=false;
  for(const [name,n] of Object.entries(h.levels||{})){
    const cap=H.skills[name]?.levels;
    const extra=S.owned.some(r=>R[r].cap&&R[r].early===name)?1:0;
    if(!cap||!Number.isInteger(n)||n<0||n!==lastSkills.levels?.[name]||n>cap+extra||(S.levels[name]??-1)>=n)continue;
    if(n>0)learned.push(name+' '+n+' 级');
    S.levels[name]=n;
    changed=true;
  }
  if(learned.length)addEvent('技能',learned.join(' · '));
  const skills=h.levelUp&&sameValue(h.upgradeable,lastSkills.upgradeable)?h.upgradeable:[];
  const refresh=changed||!sameValue(skills,S.upgradeable||[])||!sameValue(slots,skillSlots);
  if(h.levelUp===false&&lastSkills.levelUp===false)spokenSkill='';
  lastSkills=h;skillSlots=slots;
  S.levelUp=skills.length>0;
  if(S.levelUp)S.upgradeable=skills;
  else delete S.upgradeable;
  if(refresh){
    sync();
    if(changed)save();
    if(tab==='run'&&!modal)render();else updateDock();
  }
  if(blocked||pending&&!pending.closed||!S.levelUp||!plan.skillReady||!plan.next){
    skillTip();return;
  }
  const next=plan.next;
  skillTip('现在学 · '+next,pointDetail());
  const cue=next+' '+S.levels[next];
  if(cue!==spokenSkill){
    spokenSkill=cue;
    say('下一点，'+next);
  }
};
function acceptScene(h,row,ending){
  const before=JSON.stringify(S),oldMarket=JSON.stringify(market);
  if(h.start&&lastHUD.start&&!startSeen){
    if(S.round>1||S.result){
      const confirmed=lastHUD;
      beginRun(true);lastHUD=confirmed;
      view=null;order=0;undo=[];compare=[];
    }
    if(!S.picks.length&&!S.owned.length)S.openingPending=true;
    startSeen=true;
  }
  if(h.round>1||h.result)startSeen=false;
  if(!S.result){
    if(!ending){
      if(!S.startedAt)addEvent('识别',H.name);
      foldHUD(h);
      if(row){
        applyEquipment(row);
        market=row;lastMarket=row;
      }
      if(S.round>1)delete S.openingPending;
      if(S.confirmed&&Object.keys(S.confirmed).length)syncStones(trackedStones());
    }
    if((h.result==='win'||h.result==='loss')&&h.result===lastHUD.result&&S.startedAt){
      S.result=h.result;
      clearSkills();
      addEvent('结算',S.result==='win'?'通关':'未通关');
      market={};
    }
  }
  lastHUD=h;
  const changed=before!==JSON.stringify(S);
  if(changed||oldMarket!==JSON.stringify(market)){
    sync();
    if(order>=orders.length)order=0;
    if(!H.skills[view]&&!S.owned.includes(view))view=firstSkill();
    if(changed){save();if(S.result)archiveRun()}
    if(tab==='run'&&!modal)render();else updateDock();
    if(pending?.shop&&!pending.closed&&market.shopOpen)shopTip(pending);
  }
  if(ending||pending&&!pending.shop||S.result)return;
  if(!market.shopOpen)spokenShop='';
  if(shopReadout){
    if(shopReadout.id&&shopReadout.id!==spokenShop){
      spokenShop=shopReadout.id;say(shopReadout.title);
    }
  }
}
window.mwScene=async(hero,hud,input,ending=false)=>{
  if(!auto||sceneBusy||!hero||matched!==hero||hero!==S.hero)return;
  const token=sceneGeneration;
  sceneBusy=true;
  try{
    const [h,row]=await Promise.all([hud?parseHUD(hero,hud):{},input&&!ending?parseMarket(hero,input):null]);
    if(token!==sceneGeneration||!auto||matched!==hero||S.hero!==hero)return;
    acceptScene(h||{},row,ending);
  }catch(e){
    if(token===sceneGeneration&&!sceneError){sceneError='局内识别异常 · '+String(e.message||e).slice(0,80);toast(sceneError)}
  }finally{if(token===sceneGeneration)sceneBusy=false}
};
