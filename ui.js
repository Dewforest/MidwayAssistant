const D=JSON.parse(document.getElementById('dataset').textContent);
const $=sel=>document.querySelector(sel);
const app=$('#app'), dlg=$('#dialog');
const storageKey='midway-skill-run-v1';
const glyphs={
  audio:'M3 9h4l5-4v14l-5-4H3z M16 8a6 6 0 0 1 0 8 M19 5a10 10 0 0 1 0 14',
  silent:'M3 9h4l5-4v14l-5-4H3z M16 9l6 6m0-6-6 6',
  replay:'M4 5v5h5m-5 0a8.5 8.5 0 1 1 .7 6M12 7v5l3 2',
  settings:'M9.5 2.5h5l.6 2.3 2.1 1.3 2.3-.6 2.4 4.1-1.8 1.8v2.1l1.6 1.7-2.4 4.1-2.4-.6-2 1.1-.6 2H9.7l-.6-2-2-1.1-2.4.6-2.4-4.1 1.6-1.7v-2.2L2.2 9.6l2.4-4.1 2.3.6L9 4.8z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  coin:'M21 8c0 2.3-4 4-9 4s-9-1.7-9-4 4-4 9-4 9 1.7 9 4Zm0 0v8c0 2-4 4-9 4s-9-2-9-4V8m0 4c0 2 4 4 9 4s9-2 9-4',
  board:'M3 4h8v7H3z M15 4h6v16h-6z M3 15h8v5H3z',
  book:'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5q-5-2-10 1v14',
  pin:'M9 3h6m-5 0L9 10 6 13v2h12v-2l-3-3-1-7m-2 12v7',
  small:'M4 4h16a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V5q0-1 1-1 M11 11h7v6h-7z',
  compare:'M3 5h7v14H3z M14 5h7v14h-7z M6 9h1m10 0h1',
  arrow:'M5 12h14m-6-6 6 6-6 6', right:'m9 5 7 7-7 7', down:'m5 9 7 7 7-7',
  reset:'M3 11a9 9 0 1 1 2 7 M3 5v6h6',
  undo:'M4 10h11a6 6 0 0 1 0 12h-3 M10 4l-6 6 6 6',
  edit:'M3 17 17 3l4 4L7 21H3zM14 6l4 4',
  swap:'M4 7h16l-4-4m4 14H4l4 4',
  add:'M5 12h14M12 5v14',minus:'M5 12h14',close:'M5 5l14 14M5 19 19 5',
  diamond:'m12 2 9 10-9 10-9-10z M12 7l4 5-4 5-4-5z',
  bag:'M3 9h18v12H3z M2 5h20v4H2z M9 5V3h6v2 M10 9v4h4V9',
  help:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 2.85q-1 .4-1 1.9M12 17h.01',
  star:'m12 2 2.8 7.2 7.2 2.8-7.2 2.8L12 22l-2.8-7.2L2 12l7.2-2.8Z',
  layers:'M2 7l10-5 10 5-10 5z M2 12l10 5 10-5 M2 17l10 5 10-5',
  skill:'M4 20 20 4m-8 2 8-2-2 8M4 14l6 6m-6-2 2 2 M4 4l4 4m7 7 5 5m-6 0 6-6',
  check:'M4 12l5 5L20 6',
  bars:'M3 21h18M5 17v-5h2v5zm6 0V4h2v13zm6 0V8h2v9z',
  lock:'M5 10h14v11H5zM8 10V7a4 4 0 0 1 8 0v3 M12 14v3',
  search:'M18 10a8 8 0 1 1-16 0 8 8 0 0 1 16 0M16 16l6 6',
  target:'M20 12a8 8 0 1 1-8-8m4 8a4 4 0 1 1-4-4m0 4 8-8m-3 3V3l3-2v3h3l-2 3z',
  info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M12 11v6M12 7h.01',
  bolt:'M14 2 4 14h7l-1 8 10-12h-7z',
  clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0 M12 7v5l4 2',
  drop:'M12 2C10 6 5 11 5 15a7 7 0 0 0 14 0c0-4-5-9-7-13Z',
  crown:'m3 5 5 5 4-7 4 7 5-5-2 12H5zM6 21h12'
};
const svg=(name,n=17)=>`<svg aria-hidden="true" width="${n}" height="${n}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${glyphs[name]}"/></svg>`;
const esc=t=>String(t).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const num=n=>n.toLocaleString('en-US');
const icon=(k,label='',cls='')=>`<img class="${cls}" alt="${esc(label)}" draggable="false" src="data:image/webp;base64,${D.images[k]}">`;
const src=k=>'data:image/webp;base64,'+D.images[k];
const pretty=t=>esc(t).replace(/([+−-]?\d+\.?\d*%?)/g,'<b>$1</b>');
const action=(act,id='')=>`data-act="${act}" data-id="${esc(id)}"`;
const icoBtn=(act,id,g,title,cls='')=>`<button ${action(act,id)} class="iBtn ${cls}" title="${esc(title)}" aria-label="${esc(title)}">${svg(g)}</button>`;
const head=(glyph,label,small='')=>`<h2>${svg(glyph,19)}${label}${small?`<small>${small}</small>`:''}</h2>`;
const role={basic:'基础技能',innate:'先天技能',ultimate:'终极技能',extra:'额外技能'};
const isWin=typeof window.mwWindow==='function';
let auto=isWin, matched='', scanState='waiting', matchSpells=0, picking=null;
let S=emptyRun(), saved=true, notice='';
@@FEEDS@@
try{
  if(isWin)auto=localStorage.getItem('midway-auto')!=='off';
  if(nativeShuffle)trackChests=localStorage.getItem('midway-shuffle')!=='off';
  const loaded=localStorage.getItem(storageKey);
  if(loaded){
    const parsed=JSON.parse(loaded);
    if(validRun(D,parsed))S=parsed;
    else notice='旧存档与本版资料不符，已开启新局';
  }
}catch{saved=false;notice='无法读取本机存档，本局仅在窗口内保留';}
delete S.levelUp;
delete S.upgradeable;
let M,H,A,R,stats,rec,orders,plan;
@@SESSION@@
@@COACH@@
function sync(){
  S.picks??=[];
  M=model(D,S);
  ({H,A,R,stats}=M);
  rec=M.recommendations();
  orders=M.availableOrders();
  plan=planBuild(M,S);
  shopReadout=market.shopOpen?shopAdvice(M,S,plan,market):null;
}
sync();
let tab='run',view=orders[0].seq[0],order=0,tier=3,compare=[],query='',filter='全部',bookFilter='全部';
let compact=false,pinned=false,hotkey=false,poolSource=false,poolBonus=false;
let undo=[],modal='',timer,confirmAction;
@@LIVE@@
function toast(text){
  const t=$('#toast');
  t.textContent=text;t.classList.add('visible');clearTimeout(timer);
  timer=setTimeout(()=>t.classList.remove('visible'),2700);
}
function save(){
  if(picking)return;
  try{
    const {levelUp,upgradeable,...run}=S;
    const value=JSON.stringify(run);
    localStorage.setItem(storageKey,value);
    localStorage.setItem(storageKey+'-'+S.hero,value);
    saved=true;
  }
  catch{saved=false;toast('没有写入权限，本局仅在窗口内保留')}
}
const firstSkill=()=>orders[0].seq[0];
function mutate(change,msg){
  undo.push([JSON.stringify(S),view,order]); if(undo.length>80)undo.shift();
  change();sync();save();
  if(!H.skills[view] && !S.owned.includes(view))view=firstSkill();
  if(order>=orders.length)order=0;
  compare=compare.filter(r=>H.pool.includes(r)&&!S.owned.includes(r));
  render();if(msg)toast(msg);
}
function jump(dest){
  tab=dest;query='';filter=bookFilter='全部';
  if(modal!=='connect')closeModal();
  render();
  window.scrollTo(0,0);
}
function openTerm(id){
  const a=A[id];view=a.relic || a.target.split(' / ')[0];
  if(a.relic && !S.owned.includes(view)){openRelic(view);return}
  if(!tierValid(a,tier))tier=tierStart(a);
  jump('run');
  const row=$('#term-'+id);
  if(row){row.scrollIntoView({block:'nearest'});row.classList.add('locate')}
}
function resetRun(hero){
  compare=[];order=0;tier=3;tab='run';query='';filter=bookFilter='全部';
  clearDeals();
  mutate(()=>{beginRun(false);view=null});
  window.scrollTo(0,0);
}
function switchToHero(hero,preview=false){
  if(!picking){archiveRun();save()}
  clearDeals();resetScene();
  let state=emptyRun(hero,S.diff);
  if(!preview)try{
    const prior=JSON.parse(localStorage.getItem(storageKey+'-'+hero));
    if(validRun(D,prior)&&prior.hero===hero)state=prior;
  }catch{saved=false}
  delete state.levelUp;
  delete state.upgradeable;
  // Keep the previous hero until the gameplay HUD confirms the new run.
  picking=preview?(picking||{prior:S.hero}):null;
  S=state;sync();save();
  view=firstSkill();order=0;undo=[];compare=[];tier=3;
  jump('run');
  if(preview){
    toast(H.name+' · 开局先学 '+plan.next);
    skillTip(H.name+' · 开局先学 '+plan.next,'进图后按实际技能等级调整');
    say(H.name+'，开局先学，'+plan.next);
  }else toast((matched===hero&&auto?'已识别 ':'已切换至 ')+H.name+(S.owned.length||S.sockets.length?' · 已恢复上次记录':''));
}
function scanLabel(){
  if(!isWin||!auto)return svg('swap',14)+' 切换英雄';
  if(scanState==='unavailable')return '无法读取画面';
  if(picking)return svg('check',14)+' 选人已识别';
  if(scanState==='selecting')return '等待确定英雄';
  if(scanState==='scanning')return '等待清晰头像';
  if(matched===S.hero)return svg('check',14)+' 已识别本人';
  return '预览 · 等待游戏';
}
function updateScanLabel(){
  const label=$('.identity .switch');
  if(label){
    label.innerHTML=scanLabel();
    label.classList.toggle('detected',auto&&matched===S.hero);
  }
}
let detectionSeq=0;
window.mwDetected=async reading=>{
  if(!auto)return;
  const seq=++detectionSeq;
  scanState=reading.status;
  if(picking&&(scanState==='selecting'||scanState==='scanning'))switchToHero(picking.prior);
  if(scanState==='selecting'||scanState==='waiting'||scanState==='unavailable'){
    if(scanState==='selecting')matched='';
    resetScene();sync();
    if(speaking)say('',true);
    render();return;
  }
  if(scanState==='picked'&&own(D.heroes,reading.hero)){
    matched='';matchSpells=0;
    if(reading.names){
      const generation=sceneGeneration;
      const [a,b]=await readStrips(reading.names,true);
      if(!auto||seq!==detectionSeq||generation!==sceneGeneration)return;
      if(a?.length===1&&b?.length===1&&a[0]===b[0]&&a[0]!==D.heroes[reading.hero].name&&Object.values(D.heroes).some(h=>h.name===a[0])){
        scanState='scanning';
        if(picking)switchToHero(picking.prior);
        updateScanLabel();
        toast('英雄名和图标不一致，进图后再核对');
        return;
      }
    }
    switchToHero(reading.hero,true);
    return;
  }
  if(scanState==='matched' && Object.hasOwn(D.heroes,reading.hero)){
    const hero=reading.hero;
    matched=hero;
    matchSpells=reading.spells;
    if(S.hero!==hero)switchToHero(hero);
    else if(picking){
      picking=null;
      clearSkills();
      S.openingPending=true;
      addEvent('开局',H.name+' · 已核对本人');
      sync();save();render();
    }
  }else if(scanState==='scanning'){
    clearSkills();sync();render();
  }
  updateScanLabel();
  updateDock();
};
function scanDialog(){
  const status=!auto?'已暂停':picking?'已选 '+H.name+' · 等待进图核对':scanState==='selecting'?'等待确定英雄':scanState==='unavailable'?'取图失败':scanState==='scanning'?'等待清晰的游戏画面':matched===S.hero?'已识别 · '+H.name:'等待 Dota 2 前台画面';
  showModal('scan','自动识别与三选一',`<h3>${status}</h3>
    <p class="desc">选人时，助手根据左侧技能和上方头像识别候选英雄。点击底部确定按钮后，立即显示开局加点。仅悬停不会切换。进图后连续两帧核对本人，再写入本局。</p>
    <p class="desc">${matched===S.hero&&auto?'已匹配本人的大头像'+(matchSpells?'和 '+matchSpells+' 个技能图标':'与队伍栏布局')+'。':''}技能栏出现可升级的加号时，提示条会显示建议学的技能、所在格和已读出的等级变化。实际加点后自动调整。</p>
    <p class="desc">三张卡识别后，游戏上方提示选左、中或右。照常点击游戏内的卡片。卡片收起后按实际位置记录，右下角纪念品栏会自动补齐。</p>
    <p class="desc">商店右上角的卷轴会单独提示。点击后卷轴消失且商店仍打开时记为已购，保留在自动记录里。试算按本地图鉴，实际数值以画面为准。</p>
    <p class="hint">只在 dota2.exe 位于前台时截取选人、队伍、技能、商店、金币、装备、三选一和结算等局部画面。选人确认、三选一和卷轴出现时核对鼠标主键位置。画面在本机内存处理。</p>
    ${readerError?'<p class="warn">'+esc(readerError)+'</p>':''}
    ${popupWarning?'<p class="warn">上次游戏提示条未能显示，请检查无边框窗口模式。</p>':''}
    <p class="hint">画面全黑或未识别时，使用无边框窗口，移开遮挡头像栏的窗口。录像里只有等宽队友头像时不会猜测本人。</p>
    <div class="confirm"><button class="wide" ${action('watch')}>${auto?'暂停识别':'开启识别'}</button><button class="primary" ${action('dismiss')}>关闭</button></div>`);
}
const termIcon=id=>A[id].relic?R[A[id].relic].icon:H.skills[A[id].target.split(' / ')[0]].icon;
function termsForView(){
  return (R[view]||H.skills[view]).terms;
}
function titleBar(){
  return `<header><div class="frame top">
    <div class="brand">@@MARK@@<strong>迷乱奇境</strong><span>技能助手</span></div>
    <nav>${[['run','board','本局搭配'],['compare','compare','纪念品对比'],['book','book','强化图鉴']].map(([key,g,name])=>
      `<button ${action('tab',key)} class="${tab===key?'active':''}" aria-pressed="${tab===key}">${svg(g,16)}${name}</button>`).join('')}</nav>
    <div class="tools">${!saved?'<span class="warn">未保存</span>':''}
    ${isWin?`<button class="bare watch ${auto?'on':''}" ${action('scan')} title="自动识别设置"><i></i>${auto?'自动识别':'已暂停'}</button><button class="bare ${pinned?'on':''}" aria-pressed="${pinned}" ${action('pin')} aria-label="切换窗口置顶" title="切换窗口置顶">${svg('pin')}<span>${pinned?'已置顶':'置顶'}</span></button>`:''}
    <button class="bare" ${action('compact')} aria-label="${compact?'展开':isWin?'小窗':'紧凑'}" title="${isWin?'切换紧凑窗口':'切换紧凑布局'}">${svg('small')}<span>${compact?'展开':isWin?'小窗':'紧凑'}</span></button>
    ${icoBtn('help','','help','用法和数据来源')}${connectionButton()}</div></div></header>`;
}
function heroBanner(){
  return `<section class="hero panel">
    <button class="heroPick" ${action('hero')} title="切换英雄（H）">
      <span class="portrait" style="background-image:url('${src(H.icon)}')"></span>
      <span class="identity"><span class="hname">${H.name} ${svg('down',15)}</span>
      <span class="attribute"><i class="attr attr-${H.attr}"></i>${H.attr}<em>·</em>${H.mode}</span>
      <span class="switch ${auto&&matched===S.hero?'detected':''}">${scanLabel()}</span></span>
    </button>
    <div class="runTools"><label class="diff">${svg('crown',16)}<select aria-label="选择难度" id="diff">${tierOptions()}</select>${svg('down',14)}</label>
      <div class="runActions"><button ${action('undo')} class="bare" ${undo.length?'':'disabled'} title="撤销上次操作 Ctrl+Z">${svg('undo',15)} 撤销</button><button class="bare" ${action('reset')}>${svg('reset',15)} 新一局</button></div>
    </div>
  </section>`;
}
function orderPanel(){
  const o=orders[order];
  return `<div class="order">
    <div class="flex"><h3>通关加点 <small>前 10 点</small></h3>
      <button class="route" ${action('orders')} title="切换实录加点方案">N${M.statsDifficulty} · ${num(o.n)} 人次 ${svg('down',13)}</button>
    </div>
    <div class="seq">${o.seq.map((n,i)=>`<button ${action('skill',n)} aria-label="第 ${i+1} 点 ${n}" title="第 ${i+1} 点 · ${n}">${icon(H.skills[n].icon)}<span>${i+1}</span></button>`).join('')}</div>
    </div>`;
}
function slots(){
  const count=id=>S.sockets.filter(x=>x[0]===id).length;
  const list=[...Object.keys(H.skills),...S.owned];
  return `<div class="slots ${list.length>7?'many':''}">${list.map(n=>{
    const s=H.skills[n]||R[n],locked=s.role==='extra'&&s.terms.every(t=>M.lock(t));
    const hits=s.terms.reduce((sum,id)=>sum+count(id),0);
    const name=s.name||n;
    return `<button class="slot ${locked?'locked':''} ${n===view?'active':''}" ${action('skill',n)} aria-pressed="${n===view}" title="${name} · ${locked?M.lock(s.terms[0]):role[s.role]||'已持有纪念品'}">
      <span>${icon(s.icon)}${locked?`<b class="badge lock">${svg('lock',11)}</b>`:hits?`<b class="badge">${hits}</b>`:''}</span>
      <label>${name}</label></button>`;
  }).join('')}</div>`;
}
function grade(){
  return `<div class="grades" aria-label="强化品级">${tiers.map((name,i)=>`<button class="t${i+1} ${tier===i+1?'active':''}" ${action('tier',i+1)} aria-pressed="${tier===i+1}" title="${i===4?'远古为社区推算值':name}">${name}${i===4?'*':''}</button>`).join('')}</div>`;
}
function equipment(){
  const buttons=['神杖','魔晶'].filter(g=>M.skillIDs.some(id=>A[id].req===g));
  if(!buttons.length)return '';
  return `<div class="gear">${buttons.map(g=>`<button ${action('gear',g)} class="toggle ${S.gear.includes(g)?'on':''}" role="switch" aria-checked="${S.gear.includes(g)}" title="${g}相关强化 ${M.skillIDs.filter(id=>A[id].req===g).length} 条"><i></i>${g}</button>`).join('')}</div>`;
}
function effectStrip(id){
  const relic=R[id];
  const effects=relic.attrs.map(([key,...values])=>{
    const base=baseValue(values,M.level(relic.links[0]));
    const current=M.relicValue(relic,key);
    if(current==null)return '';
    return `<span>${clean(key)} <b>${field(base,key)}${base!==current?' → '+field(current,key):''}</b></span>`;
  }).join('');
  return `<button class="impact" ${action('show',id)}>${svg('diamond',14)}<strong>${relic.name}</strong> ${effects||'查看联动机制'} ${svg('right',13)}</button>`;
}
function summary(){
  const b=H.skills[view],r=R[view],s=b||r,lv=b?M.level(view):0;
  const attached=S.owned.filter(id=>R[id].links.includes(view));
  const first=attached.find(id=>R[id].early===view);
  let info=b?.kind||role[b?.role]||(r?'已持有':'');
  return `<div class="detail">
    <div class="flex titleline"><h3>${b?view:r.name} <small>${info}</small></h3>
      ${b?.levels>1?`<div class="lv"><label>${S.levels[view]>b.levels?'实测 '+S.levels[view]+' 级 · 试算':S.levels[view]===0?'未学 · 试算':'技能等级'}</label>${Array.from({length:b.levels},(_,i)=>`<button ${action('lv',i+1)} aria-pressed="${lv===i+1}" class="${lv===i+1?'active':''}">${i+1}</button>`).join('')}</div>`:''}</div>
    ${s.desc?`<p class="desc">${pretty(s.desc)}</p>`:''}
    ${first?`<div class="unlocked">${svg('bolt',15)}${R[first].name} · 1 级可学${R[first].cap?'，等级上限 +1':''}</div>`:''}
    ${b?.levels?`<div class="params">${[...(b.cd.length?[['冷却',b.cd,'clock']]:[]),...(b.mana.length?[['魔耗',b.mana,'drop']]:[]),...b.params.map(([key,...v])=>[key,v,null])].map(([key,vals,g])=>{
      const n=baseValue(vals,lv);
      const current=M.linkedBase(view,g==='drop'?'魔耗降低':clean(key),n);
      return n==null?'':`<span>${g?svg(g,13):''}${clean(key)} <b>${field(n,key)}${current!==n?' → '+field(current,key):''}</b></span>`;
    }).join('')}</div>`:''}
    ${attached.map(effectStrip).join('')}
    ${r?.attrs.length?effectStrip(view):''}
    ${r?relatedSkills(r):''}
  </div>`;
}
function relatedSkills(r){
  return r.links.length?`<div class="links">关联技能 ${r.links.map(n=>`<button ${action('skill',n)}>${icon(H.skills[n].icon)} ${n}</button>`).join('')}</div>`:'';
}
function termRow(id){
  const a=A[id],lock=M.lock(id),start=tierStart(a),zero=!tierValid(a,tier);
  const unitsUsed=S.sockets.filter(x=>x[0]===id).length;
  const legal=M.canAdd(id,tier);
  return `<div class="term ${!legal?'dormant':''}" id="term-${id}">
    <div class="termlines">${a.attrs.map(row=>{
      const pr=M.preview(id,row,tier,view);
      const hint=pr.base==null?'仅统计此词条的加成':reduction(row[0])?'按剩余比例叠乘估算':'按对应基础值试算';
      return `<div class="line">
      <span class="termName">${clean(row[0])}${a.req?`<em>${a.req}</em>`:''}</span>
      <strong class="gain t${tier}">${pr.delta?field(pr.delta,row[0],true):'—'}</strong>
      <span class="change" title="${hint}">${pr.delta?`${pr.base==null?'<small>加成</small>':''}${pr.before} ${svg('arrow',14)} <b>${pr.after}</b>`:`<small>${tiers[start-1]}起生效</small>`}</span></div>`;
    }).join('')}</div>
    <div class="apply">${lock?`<span class="locktxt">${svg('lock',13)}${lock}</span>`:
      zero&&!unitsUsed?`<button class="textbtn" ${action('tier',start)}>看${tiers[start-1]}</button>`:
      `${unitsUsed?`${icoBtn('less',id,'minus','移除最近一条'+shortTerm(a))}<b>${unitsUsed}</b>`:''}
      <button ${action('add',id)} ${!legal?'disabled':''} class="add" title="镶嵌 ${tiers[tier-1]} · ${shortTerm(a)}" aria-label="镶嵌${shortTerm(a)}">${svg('add',17)}</button>`}</div>
  </div>`;
}
function board(){
  const ids=termsForView();
  const gate=H.skills[view]?.role==='extra'&&ids.every(t=>M.lock(t))?A[ids[0]].req:'';
  const multi=ids.find(t=>A[t].target.includes(' / '));
  const bonus=ids.some(id=>A[id].attrs.some(r=>r[0]==='额外等级' && M.value(id,r)>0));
  return `<section class="panel skillPanel"><div class="flex pad">${head('skill','技能强化')}${equipment()}</div>
    ${slots()}${summary()}
    <div class="gradeRow"><span>强化品质</span>${grade()}</div>
    ${gate?`<button class="unlock" ${action('gear',gate)}>${svg('lock',15)} 拥有${gate}后可选 · 点击解锁</button>`:''}
    ${multi?`<p class="hint inset">共用词条同步计入${A[multi].target}。</p>`:''}
    ${tier===5?'<p class="hint inset">* 远古按稀有与传说两档推算。</p>':''}
    ${ids.length?`<div class="terms"><div class="thead"><div class="line"><span>强化词条</span><span>本次增量</span><span>当前 → 再镶一条</span></div><span>镶嵌</span></div>${ids.map(termRow).join('')}</div>`:'<p class="hint empty">该技能没有独立强化词条。</p>'}
    ${bonus?'<p class="hint inset">额外等级单独记录，面板按所选基础等级试算。</p>':''}
    ${!gate?`<div class="footNote">${svg('info',13)} ${R[view]?'按纪念品基础值试算':S.levels[view]===0?'未学习，按 1 级试算':S.levels[view]===undefined?'未读取等级，按常规满级试算':'按当前技能等级试算'}，仅计入已标出的直接联动与同词条加成。</div>`:''}
  </section>`;
}

function linksPanel(){
  if(!H.skills[view])return '';
  const links=H.pool.filter(r=>R[r].links.includes(view));
  if(!links.length)return '';
  return `<section class="panel linksPanel pad">${head('diamond','联动纪念品',links.length)}
    ${links.map(id=>{
      const r=R[id],own=S.owned.includes(id);
      return `<div class="synergy"><button class="pic" ${action('show',id)} title="查看${r.name}">${icon(r.icon,r.name)}</button>
        <div><div class="flex"><button class="linkTitle" ${action('show',id)}>${r.name} ${svg('right',14)}</button>
        <button class="textbtn ${own?'good':''}" ${action(own?'skill':'take',id)}>${own?svg('check',16)+' 查看强化':svg('add',16)+' 记入本局'}</button></div>
        <p class="desc">${pretty(r.desc)}</p>
        <div class="termsHint">${r.terms.map(t=>`<span>${tiers[tierStart(A[t])-1]}起 · ${shortTerm(A[t])}</span>`).join('')}</div>
        </div></div>`;
    }).join('')}</section>`;
}
function openingSummary(id){
  const together=M.together(id);
  if(together) return `与${R[together.id].name}同持 ${num(together.n)} 人次`;
  const data=stats.opening[id]?.record;
  if(!data)return '暂无首拿样本';
  return `首拿 ${num(data[1])} 局 · ${data[1]<30?'样本少':('通关 '+pct(...data))}`;
}
function ownedPanel(){
  const options=M.sortedRelics();
  return `<section class="panel pad owned">
    <div class="flex">${head('bag','本局纪念品',S.owned.length||'')}
      <button class="textbtn" ${action('tab','compare')}>三选一对比 ${svg('right',14)}</button></div>
      ${S.owned.length?`<div class="ownedList">${S.owned.map((id,i)=>`<div class="ownedItem ${id===view?'selected':''}">
       <button ${action('skill',id)}>${icon(R[id].icon)}<span><strong>${R[id].name}</strong>
       <small>${i===0?'首件':'第 '+(i+1)+' 件'} · ${R[id].links.join('、')||'通用效果'} · ${R[id].terms.length} 条强化</small></span></button>
        ${icoBtn('remove',id,'close','移除'+R[id].name)}</div>`).join('')}</div>`:
       `<div class="muted subcap">常见首选 <span>按首拿局数排序</span></div>
        <div class="choices">${options.slice(0,3).map(id=>`<div class="choice">
        <button class="preview" ${action('show',id)}>${icon(R[id].icon)}<span><strong>${R[id].name}</strong>
        <small>${openingSummary(id)}</small></span></button>
        ${icoBtn('take',id,'add','记入本局 · '+R[id].name,'pick')}</div>`).join('')}</div>`}
      ${options.length?`<button class="wide" ${action('pick')}>${svg('search',16)} ${S.owned.length?'添加纪念品':'搜索全部纪念品'}<span>${options.length}</span></button>`:''}
    </section>`;
}
function advice(){
  const opening=stats.opening[S.owned[0]],hasFirst=opening?.record[1]>=30;
  const rows=rec.slice(0,3);
  const first=S.owned[0];
  return `<section class="panel pad advice">
    <div class="flex">${head('target','优先强化')}${icoBtn('details','','info','推荐依据与更多词条')}</div>
    <p class="muted">${hasFirst?`首拿「${R[first].name}」后的常购词条`:first?'首拿样本较少，参考成型搭配及英雄记录':'按当前难度的终局持有次数排序'}</p>
    <div class="ranks">${rows.map(({id,n,total,why},i)=>`<button class="rank" ${action('term',id)} title="${why} · ${num(n)} / ${num(total)}">
      <em>0${i+1}</em>${icon(termIcon(id))}
      <span><strong>${A[id].target}</strong><small>${shortTerm(A[id])}</small></span>
      <b>${pct(n,total)}</b>${svg('right',13)}</button>`).join('')}</div>
    ${!rows.length?'<p class="hint">这组样本尚无可用词条。</p>':''}
    <button class="statsBtn" ${action('pool')}>${svg('bars',16)} 查看刷新概率估算 ${svg('right',13)}</button>
  </section>`;
}
function ledger(){
  const counts=new Map();
  S.sockets.forEach(([id,t])=>{
    if(!counts.has(id))counts.set(id,[]);
    counts.get(id).push(t);
  });
  return `<section class="panel pad ledger"><div class="flex">${head('layers','强化试算',S.sockets.length)}
    ${S.sockets.length?`<button ${action('clear')} class="textbtn dim">清空强化</button>`:''}</div>
    ${S.sockets.length?`<div class="history">${Array.from(counts,([id,list])=>`<div class="receipt">
      <button ${action('term',id)}>${icon(termIcon(id))}<span><strong>${A[id].target} <em>× ${list.length}</em></strong><small>
      ${A[id].attrs.map(row=>clean(row[0])+' '+field(M.value(id,row),row[0],true)).join(' · ')}</small></span></button>
      <div class="stones">${list.map(t=>`<button class="t${t}" ${action('drop',id+':'+t)} title="移除一条${tiers[t-1]} · ${shortTerm(A[id])}">${tiers[t-1]} ×</button>`).join('')}</div>
      </div>`).join('')}</div>`:'<p class="muted">三选一里确认词条和品质后自动试算。也可点 ＋ 对比额外镶嵌的收益。</p>'}
    </section>`;
}
function workspace(){
  const run=tab==='run';
  return `<div class="columns">
    <aside>${heroBanner()}${coachPanel()}
      ${run?ownedPanel()+journal()+advice():''}</aside>
    <div class="mainCol">
      ${run?shopPanel():''}${rewardPanel()}
      ${run?`${levelPanel()}
        <div class="quick"><button ${action('pick')}>${svg('bag',15)} 纪念品 · ${S.owned.length} ${svg('add',15)}</button><button ${action('details')}>${svg('target',15)} 优先强化</button><button ${action('pool')}>${svg('bars',15)} 刷新概率</button></div>
        ${board()}${ledger()}${linksPanel()}`:tab==='compare'?comparePage():bookPage()}
    </div>
  </div>`;
}
function searchBox(id,value,placeholder){
  return `<label class="search">${svg('search',17)}<input id="${id}" value="${esc(value)}" aria-label="${placeholder}" autocomplete="off" placeholder="${placeholder}" type="search"></label>`;
}
function switches(values,chosen,act){
  return `<div class="filters">${values.map(t=>`<button aria-pressed="${t===chosen}" class="${t===chosen?'active':''}" ${action(act,t)}>${t}</button>`).join('')}</div>`;
}
const wordsMatch=(str,search)=>search.toLowerCase().trim().split(/\s+/).every(q=>str.toLowerCase().includes(q));
const origin=id=>R[id].hero?'专属':H.main.includes(id)?'常规':'灵活';
function relicGrid(pick=false){
  const items=M.sortedRelics().filter(id=>(filter==='全部'||origin(id)===filter)&&wordsMatch(R[id].q+' '+R[id].links.join(' ')+' '+R[id].terms.map(t=>shortTerm(A[t])).join(' '),query));
  return `<div class="relicGrid">${items.map(id=>`<button class="relicBtn ${!pick&&compare.includes(id)?'active':''}" ${action(pick?'show':'candidate',id)} title="${esc(R[id].desc)}">
    ${icon(R[id].icon)}<span><strong>${R[id].name}</strong><small>${origin(id)} · ${R[id].links[0]||R[id].attrs[0]?.[0]||'通用'}</small></span>
    ${!pick&&compare.includes(id)?svg('check',16):''}</button>`).join('')}</div>
    ${!items.length?'<p class="empty muted">当前英雄可选池里没有匹配的纪念品。</p>':''}`;
}
function relicPicker(pick){
  return `<div class="picker"><div class="flex pickHead">${searchBox('rq',query,'搜名称、拼音、技能或效果')}${switches(['全部','专属','常规','灵活'],filter,'rfilter')}</div>
  <div id="relicGrid">${relicGrid(pick)}</div></div>`;
}
function gemInfo(id,full=false){
  const a=A[id];
  return `<div class="gemInfo">${a.attrs.map(row=>`<div><b>${clean(row[0])}</b>
      <span>${tiers.slice(0,full?5:4).map((name,i)=>tierValue(row,i+1)?`<span class="t${i+1}">${name} ${field(tierValue(row,i+1),row[0],true)}</span>`:'').join('')}</span></div>`).join('')}</div>`;
}
function compareCard(id,top){
  const r=R[id];
  return `<article class="compareCard ${top?'best':''}">
    <div class="flex"><button class="compareName" ${action('show',id)}>${icon(r.icon)}<strong>${r.name}</strong></button>
    ${icoBtn('candidate',id,'close','移出对比 · '+r.name)}</div>
    <div class="statsline">${top?`<b>${svg('star',13)} 优先考虑</b>`:''}${openingSummary(id)}</div>
    <p class="desc">${pretty(r.desc)}</p>
    ${relatedSkills(r)}
    ${r.terms.map(t=>gemInfo(t)).join('')}
    <button class="${top?'primary':'wide'}" ${action('take',id)}>选这件，记入本局 ${svg('arrow',15)}</button></article>`;
}
function comparePage(){
  const best=M.compare(compare);
  return `<section class="panel pad compare"><div class="flex">${head('compare','纪念品对比',compare.length+' / 3')}
    ${compare.length?`<button class="textbtn" ${action('clearCompare')}>清空候选</button>`:''}</div>
    <p class="muted">${compare.length<2?'从下方选择本轮出现的 2–3 件纪念品。':
    (best?`${S.owned.length?'按已知同持比例比较，缺少记录的候选不参与排名。':'按首拿通关率的 95% 威尔逊下界排序，少于 30 局不参与排名。'}`:'可比较的样本不足或结果持平，建议按联动技能选。')}</p>
    <div class="cards">${compare.map(id=>compareCard(id,id===best)).join('')}${Array.from({length:3-compare.length},(_,i)=>`<button class="emptyBox" ${action('focusSearch')}>${svg('add',21)} 候选 ${compare.length+i+1}</button>`).join('')}</div>
    ${relicPicker(false)}
  </section>`;
}
function bookRows(){
  const ids=[...M.skillIDs,...H.pool.flatMap(r=>R[r].terms)].filter(id=>{
    const a=A[id];
    return (bookFilter==='全部'||(bookFilter==='本局可选'&&!M.lock(id))||(bookFilter==='技能'&&!a.relic)||(bookFilter==='纪念品'&&a.relic)||(bookFilter==='神杖 / 魔晶'&&a.req))
      && wordsMatch([a.target,a.q,a.req,a.relic?R[a.relic].q:'',shortTerm(a)].join(' '),query);
  });
  return `<div class="bookHeader bookLine"><span>强化对象 / ${ids.length} 条</span><span>属性</span>${tiers.map((n,i)=>`<b class="t${i+1}">${n}${i===4?'*':''}</b>`).join('')}<span></span></div>
    ${ids.map(id=>{
      const a=A[id], lock=M.lock(id);
      return `<button class="bookEntry" ${action('term',id)}><span class="bookLabel">${icon(termIcon(id))}<span>${a.target}<small>${lock||[a.req,a.relic?'纪念品':'技能','可选'].filter(Boolean).join(' · ')}</small></span></span>
      <span class="bookProps">${a.attrs.map(row=>`<span class="bookLine"><span>${clean(row[0])}</span>${tiers.map((t,i)=>`<b class="t${i+1}">${tierValue(row,i+1)?field(tierValue(row,i+1),row[0],true):'—'}</b>`).join('')}</span>`).join('')}</span>${svg('right',15)}</button>`;
    }).join('')}${!ids.length?'<p class="empty muted">没有匹配的强化，试试技能名或属性名。</p>':''}`;
}
function bookPage(){
  return `<section class="panel pad book"><div class="flex">${head('book',H.name+' · 强化图鉴')}${equipment()}</div>
    <div class="flex pickHead">${searchBox('bq',query,'搜技能、纪念品、强化词条')}${switches(['全部','本局可选','技能','纪念品','神杖 / 魔晶'],bookFilter,'bfilter')}</div>
    <p class="hint">点任意一行查看联动或试算。* 远古为推算值。— 表示该档没有数值加成。</p>
    <div class="bookScroll"><div id="bookRows">${bookRows()}</div></div></section>`;
}
function render(){
  updateDock();
  const focused=document.activeElement;
  const old=focused?.dataset.act?[focused.dataset.act,focused.dataset.id]:null;
  const x=$('.slots')?.scrollLeft||0;
  document.body.classList.toggle('compact',compact);
  app.innerHTML=titleBar()+`<main class="frame">${workspace()}
    <footer><span>迷乱奇境 · 非官方玩家工具</span><button ${action('help')}>资料版本与说明 ${svg('right',12)}</button></footer></main>`;
  if(old){
    const node=[...app.querySelectorAll('[data-act="'+old[0]+'"]')].find(el=>el.dataset.id===old[1]);
    node?.focus({preventScroll:true});
  }
  if($('.slots')){
    $('.slots').scrollLeft=x;
    const slot=$('.slot.active'),box=$('.slots');
    if(slot && (slot.offsetLeft<x||slot.offsetLeft+slot.offsetWidth>x+box.clientWidth))box.scrollLeft=slot.offsetLeft-20;
  }
}


function closeModal(){
  const prefs=modal==='connect';
  if(dlg.open)dlg.close();
  modal='';confirmAction=null;
  if(prefs){
    render();
    $('.connection').focus({preventScroll:true});
  }
}
function showModal(kind,title,body,wide=false){
  modal=kind;dlg.className=wide?'wideModal':'';
  dlg.innerHTML=`<div class="dlgBar"><h2 id="dlgTitle">${title}</h2>${icoBtn('dismiss','','close','关闭')}</div>
    <div class="dlgBody">${body}</div>`;
  if(!dlg.open)dlg.showModal();
  $('.dlgBody').scrollTop=0;
}
function ask(title,desc,doIt){
  confirmAction=doIt;
  showModal('ask',title,`<p class="desc">${desc}</p><div class="confirm"><button class="wide" ${action('dismiss')}>取消</button>
    <button class="primary" ${action('confirm')}>确认</button></div>`);
}
function heroGrid(q=''){
  const heroes=Object.entries(D.heroes).filter(([key,h])=>wordsMatch([key,h.en,h.q,h.name].join(' '),q));
  return heroes.length?heroes.map(([key,h])=>`<button class="heroTile ${key===S.hero?'chosen':''}" ${action('change',key)} title="${h.name} · ${h.en}">
    ${icon(h.icon)}<span>${h.name}</span></button>`).join(''):'<p class="muted">没有匹配的英雄</p>';
}
function openHeroes(){
  showModal('hero','切换英雄',`${searchBox('hq','','输入英雄名、别名、拼音或英文')}<div class="heroes" id="heroes">${heroGrid()}</div>`,true);
  $('#hq').focus();
}
function openRelic(id){
  const r=R[id],own=S.owned.includes(id),paired=stats.pairs[id];
  showModal('show',r.name,`<div class="relicTitle">${icon(r.icon)}<div>${origin(id)}纪念品 <small>${own?'已持有':openingSummary(id)}</small></div></div>
    <p class="desc">${pretty(r.desc)}</p>${relatedSkills(r)}
    ${r.attrs.length?`<div class="params">${r.attrs.map(([label,...vs])=>`<span>${clean(label)} <b>${vs.map(n=>field(n,label)).join(' / ')}</b></span>`).join('')}</div>`:''}
    <h3>${own?'专属强化':'持有后解锁'} <small>${r.terms.length} 条</small></h3>
    ${r.terms.map(t=>gemInfo(t)).join('')}
    ${paired&&paired.total>=30&&paired.withs && Object.keys(paired.withs).length?`<p class="hint">在 ${num(paired.total)} 人次成型记录中，常见同持纪念品有${Object.entries(paired.withs).map(([k,n])=>R[k].name+'（'+num(n)+' 人次）').join('、')}。</p>`:''}
    <div class="confirm">${own?'':`<button class="wide" ${action('toCompare',id)}>${compare.includes(id)?'查看对比':'加入对比'}</button>`}
    <button class="primary" ${action(own?'skill':'take',id)}>${own?'查看强化':'记入本局'} ${svg('arrow',16)}</button></div>`);
}
function showOrders(){
  showModal('orders','通关局常见加点',`<p class="muted">${H.name} · 难度 ${M.statsDifficulty} · 按通关玩家前 10 点的完整顺序计数。点选可切换参考方案。</p>
    ${orders.map((o,i)=>`<button class="orderCard ${i===order?'active':''}" ${action('route',i)}>
    <span class="flex"><strong>方案 ${i+1}</strong><small>${num(o.n)} 人次</small></span>
    <span class="orderIcons">${o.seq.map(n=>`<span title="${n}">${icon(H.skills[n].icon,n)}</span>`).join('')}</span>
    <small>${o.seq.join(' → ')}</small></button>`).join('')}
    <p class="hint">记录来自 DC Build Brain。若所选纪念品支持提前学习大招，会保留相应的实录方案。加点顺序与技能面板的试算等级独立。</p>`);
}
function details(){
  showModal('rec','强化建议依据',`<p class="desc">${S.owned.length?'优先参考同英雄、同难度组、相同首件的卷轴购买记录。首拿样本不足 30 局或可用词条较少时，再看同持搭配与英雄终局记录。':'按同英雄、同难度组的终局持有频率排序。记入首件后，会优先参考同一首件下的卷轴选择。'}</p>
    <p class="hint">比例反映玩家如何选择，不代表提升幅度。未解锁或停掉落的词条已排除。点词条可试算。</p>
    ${rec.slice(0,12).map(({id,n,total,why})=>`<button class="rank full" ${action('term',id)}>${icon(termIcon(id))}<span><strong>${A[id].target} · ${shortTerm(A[id])}</strong>
    <small>${why} · ${num(n)} / ${num(total)}</small></span><b>${pct(n,total)}</b>${svg('right',13)}</button>`).join('')}`);
}
function poolModal(){
  const p=M.pool(poolSource,poolBonus);
  showModal('pool','刷新概率估算',`<div class="flex poolControls"><label>第 <select id="round" aria-label="关卡">${Array.from({length:16},(_,i)=>`<option ${i+1===S.round?'selected':''}>${i+1}</option>`).join('')}</select> 关</label>
    ${switches(['独立卷轴','配件自带'],poolSource?'配件自带':'独立卷轴','source')}</div>
    <p class="desc">${p.cap===null?'安可和隐藏关的刷新权重未知。':p.cap?'每镶嵌一条同目标强化，权重增加 0.25。本关最多计入 '+p.cap+' 条。':'前 3 关镶嵌不增加刷新权重。'}${poolSource?'':' 独立卷轴预留 10% 给物品通用强化。'}</p>
    ${p.rows.some(g=>g.base===1.25||g.base===1.85)?`<button ${action('bonus')} aria-checked="${poolBonus}" role="switch" class="toggle ${poolBonus?'on':''}"><i></i>模拟神杖 / 魔晶新增技能首次刷新 +0.6</button>`:''}
    ${p.cap===null?'':`<div class="weights"><div class="weight"><span>目标</span><span>已镶</span><span>权重</span><span>单次占比</span></div>
    ${p.rows.sort((a,b)=>b.chance-a.chance).map(g=>`<div class="weight"><span>${g.name}</span><span>${g.count}</span><span>${g.weight.toFixed(2)}</span><b>${pct(g.chance,1)}</b></div>`).join('')}</div>`}
    <p class="hint">这是一次抽到对应技能或纪念品的估算，未细分具体词条和品质。依据 MidwayOverlay 社区模型，常规技能和纪念品基础权重 1，先天 0.5，装备新增技能 1.25。联合目标单独分组，派生技能与联合目标存在不确定性。</p>`);
}
function help(){
  showModal('help','使用与数据说明',`<div class="help">
    <h3>局内怎么用</h3>
    <p>${isWin?'让 Dota 2 保持前台，露出队伍栏，助手会自动识别本人的英雄。顶栏「自动识别」可查看状态或暂停。':''}点头像或按 H 可浏览其他英雄。难度、关卡、队友和技能等级会自动核对。未读到等级时按常规满级试算。点语音图标可试听和关闭播报，复盘保存在本机。</p>
    <p>在三选一画面等上方出现选左、选中间或选右边的建议。只需在游戏内正常点击。助手用卡片位置和面板关闭确认实际选择，并用纪念品栏补录。未确认时跳过。随机强化只登记奖励品质。商店先推荐与路线匹配的装备和合成件。余额或价格未读清时只提示优先级。补命提示仅在剩一条命时显示，不扣除预算。悬停已装备物品时核对可见镶嵌栏，未显示的内容保持未知。</p>
    <p>奇遇按同英雄同难度的选取比例建议。随机强化参考同英雄的随机强化选取比例与已有联动。具名强化综合卷轴购买比例、品质和本局联动。三选一获得的具名强化按已生效试算，已核对的主格装备会单列展示。自动记录保留选择时的结果。</p>
    <p>选品质，点 ＋ 记一条镶嵌。强化试算区可按品质删除。Ctrl+Z 撤销，数字键 1–5 切换品质。${isWin&&hotkey?'Ctrl+Alt+M 最小化或唤回。':''}本局自动保存在本机。</p>
    <h3>数值与推荐口径</h3>
    <p>试算使用面板基础值和同一词条的增量。冷却与魔耗按剩余比例叠乘估算。无可核对基础值时显示该词条的累计加成。碎裂之矢、微型冰屋、调谐核心、盖斯特的聚焦透镜、邪阳之镜、松鼠瞄准镜有可对应的直接改值，已在基础栏标出。其他联动单列，未推算额外等级成长、装备被动和永久升级。远古按社区公式外推。</p>
    <p>首拿对比按通关率的 95% 威尔逊下界排序，至少 30 局，后续仅比较有记录的同持比例。统计受流派、玩家水平和通关进度影响。高难度加点优先采用对应难度数据，样本不足时标出难度 5 参考。首拿和成型搭配合并难度 5 及以上。小样本建议结合技能联动判断。</p>
    <h3>当前资料 · ${connectionLabel()}</h3>
    <p>强化图鉴 TanssiTx / MidwayOverlay，客户端 Build ${D.build}，修订 ${D.revision}。31 名英雄，184 件在池纪念品，556 条技能强化和 238 条纪念品强化。凯的回音重斩攻击次数按停掉落展示。</p>
    <p>通关加点与终局持有来自 DC Build Brain，数据时间 ${stampText('brain')}。首件、购买与搭配来自迷乱宝典，数据时间 ${stampText('book')}。来源之间可能有重复对局，分别计算。</p>
    <p>主窗口右上角的「设置」可调整识别、语音、窗口吸附以及客户端和游戏资料更新。客户端从 GitHub 下载新版并验签，正常退出助手时安装。仅截取前台 Dota 2 的局部画面，选卡和购买卷轴期间核对鼠标主键位置。截图仅在本机内存中处理。Dota 2 及游戏图文归 Valve 所有。</p>
    <details><summary>来源网址与第三方许可</summary><pre>${esc(thirdParty)}</pre></details></div>`);
}
function take(id){
  if(!H.pool.includes(id)||S.owned.includes(id))return;
  closeModal();
  tab='run';filter=bookFilter='全部';query='';compare=[];order=0;
  view=id;
  tier=Math.max(tier,Math.min(...R[id].terms.map(x=>tierStart(A[x]))));
  mutate(()=>S.owned.push(id),'已选 '+R[id].name+' · 解锁 '+R[id].terms.length+' 条强化');
  window.scrollTo(0,0);
}
function detach(which,label,ids){
  const dropCount=S.sockets.filter(([id])=>ids.includes(id)).length;
  const run=()=>mutate(()=>{
    S[which]=S[which].filter(v=>v!==label);
    S.sockets=S.sockets.filter(([id])=>!ids.includes(id));
    order=0;
  },'已移除'+(which==='owned'?R[label].name:label));
  if(dropCount)ask('同步移除强化？',`该选择关联了 ${dropCount} 条已镶嵌强化，确认后会一起移除。`,run);
  else run();
}
function candidate(id){
  if(compare.includes(id))compare=compare.filter(v=>v!==id);
  else if(compare.length<3)compare.push(id);
  else {toast('已选 3 件，先移除一件再替换');return}
  render();
}
async function winAction(cmd){
  try{
    const result=await window.mwWindow(cmd);
    compact=result.compact;pinned=result.pinned;hotkey=result.hotkey;
    if(cmd==='compact'||cmd==='pin')dockLocation='';
    if(cmd==='scan'||cmd==='pause'){
      auto=cmd==='scan';scanState='waiting';matched='';
      if(picking)switchToHero(picking.prior);
      clearDeals();resetScene();sync();
      if(!auto)say('',true);
      if(auto)startReader();
      try{localStorage.setItem('midway-auto',auto?'on':'off')}catch{saved=false}
    }
    render();
    refreshSettings(cmd==='compact'||cmd==='pin'?'window':'general');
  }catch{toast('窗口操作失败，请重新打开桌面助手')}
}
document.addEventListener('click',e=>{
  const button=e.target.closest('button[data-act]');
  if(!button || button.disabled)return;
  const {act,id}=button.dataset;
  switch(act){
  case 'shelf':{
    const open=button.getAttribute('aria-expanded')==='false';
    button.setAttribute('aria-expanded',open);
    document.body.classList.toggle('showShelf',open);break;
  }
  case 'review':reviewDialog();break;
  case 'speech':speechDialog();break;
  case 'speechSwitch':toggleSpeech();break;
  case 'listen':voiceError='';say('选中间，基础攻击力减百分之六',true);updateSpeechSettings();break;
  case 'tab':jump(id);break;
  case 'dismiss':closeModal();break;
  case 'confirm':{const cb=confirmAction;closeModal();cb();break}
  case 'hero':openHeroes();break;
  case 'scan':scanDialog();break;
  case 'connect':connectDialog();break;
  case 'settingsTab':settingsTab(id);break;
  case 'dock':setDockMode(id);break;
  case 'online':toggleOnline();break;
  case 'appAuto':toggleAppUpdate();break;
  case 'appCheck':appUpdate('check');break;
  case 'appRestart':appUpdate('restart');break;
  case 'appCancel':appUpdate('stop');break;
  case 'refresh':checkData();break;
  case 'watch':if(modal==='scan')closeModal();winAction(auto?'pause':'scan');break;
  case 'shuffle':setChestTracking(!trackChests);break;
  case 'change':
    closeModal();
    if(S.hero!==id)switchToHero(id);
    break;
  case 'reset':
    if(S.picks.length||S.owned.length||S.gear.length||S.sockets.length||Object.keys(S.levels).length||S.round!==1)
      ask('开启新一局？','保留英雄和难度，清空纪念品、装备开关、等级与强化记录。',()=>resetRun(S.hero));
    else {resetRun(S.hero);toast('本局已重置')}
    break;
  case 'undo':
    if(undo.length){
      const [s,v,i]=undo.pop();S=JSON.parse(s);sync();order=Math.min(i,orders.length-1);
      view=H.skills[v]||S.owned.includes(v)?v:firstSkill();compare=[];save();jump('run');toast('已撤销');
    }
    break;
  case 'tier':tier=+id;render();break;
  case 'skill':{
    closeModal();
    const same=tab==='run';
    view=id;
    if(same)render();else jump('run');
    if(innerWidth<=850 || $('.skillPanel').getBoundingClientRect().top<0 || $('.detail').getBoundingClientRect().bottom>innerHeight)$('.skillPanel').scrollIntoView({block:'start'});
    break;
  }
  case 'lv':mutate(()=>{S.levels[view]=+id});break;
  case 'orders':showOrders();break;
  case 'route':order=+id;view=orders[order].seq[0];jump('run');break;
  case 'gear':
    if(S.gear.includes(id))detach('gear',id,M.skillIDs.filter(t=>A[t].req===id));
    else mutate(()=>S.gear.push(id),'已解锁 '+M.skillIDs.filter(t=>A[t].req===id).length+' 条'+id+'强化');
    break;
  case 'details':details();break;
  case 'term':openTerm(id);break;
  case 'add':
    if(M.canAdd(id,tier))mutate(()=>S.sockets.push([id,tier]),'已镶嵌 · '+A[id].target+' '+shortTerm(A[id]));
    break;
  case 'drop':case 'less':{
    const [key,t]=id.split(':');
    const i=S.sockets.findLastIndex(([v,n])=>key===v&&(!t||+t===n));
    if(i!==-1)mutate(()=>S.sockets.splice(i,1),'已移除一条强化');
    break;
  }
  case 'clear':ask('清空强化试算？','保留技能等级、纪念品和装备解锁状态。',()=>mutate(()=>S.sockets=[]));break;
  case 'pick':
    query='';filter='全部';
    showModal('pick','添加纪念品',relicPicker(true),true);$('#rq').focus();break;
  case 'show':openRelic(id);break;
  case 'take':take(id);break;
  case 'remove':detach('owned',id,R[id].terms);break;
  case 'bfilter':bookFilter=id;render();break;
  case 'rfilter':
    filter=id;
    if(modal==='pick'){$('.picker').outerHTML=relicPicker(true)}else render();break;
  case 'focusSearch':$('#rq').focus();break;
  case 'candidate':candidate(id);break;
  case 'toCompare':
    closeModal();
    if(!compare.includes(id)){
      if(compare.length===3){toast('先在对比中移除一件');jump('compare');break}
      compare.push(id);
    }
    jump('compare');break;
  case 'clearCompare':compare=[];render();break;
  case 'pool':poolModal();break;
  case 'source':poolSource=id==='配件自带';poolModal();break;
  case 'bonus':poolBonus=!poolBonus;poolModal();break;
  case 'help':help();break;
  case 'compact':
    if(isWin)winAction('compact');else {compact=!compact;render();refreshSettings('window')}
    break;
  case 'pin':winAction('pin');break;
  }
});
document.addEventListener('input',e=>{
  const t=e.target;
  if(t.id==='hq')$('#heroes').innerHTML=heroGrid(t.value);
  if(t.id==='rq'){query=t.value;$('#relicGrid').innerHTML=relicGrid(modal==='pick')}
  if(t.id==='bq'){query=t.value;$('#bookRows').innerHTML=bookRows()}
});
document.addEventListener('change',e=>{
  if(e.target.id==='reviewSelect')reviewDialog(+e.target.value);
  if(e.target.id==='diff'){
    order=0;
    mutate(()=>{S.difficulty=Number(e.target.value);S.diff=Math.min(S.difficulty,5)});
  }
  if(e.target.id==='round'){mutate(()=>{S.round=Number(e.target.value);delete S.stage});poolModal()}
});
dlg.addEventListener('cancel',e=>{e.preventDefault();closeModal()});
dlg.addEventListener('click',e=>{
  if(e.target!==dlg)return;
  const r=dlg.getBoundingClientRect();
  if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeModal();
});
document.addEventListener('keydown',e=>{
  if(e.isComposing || e.repeat)return;
  if(!dlg.open&&!e.altKey&&(e.ctrlKey||e.metaKey)&&e.key===','){
    e.preventDefault();connectDialog();return;
  }
  if(e.target.tagName==='INPUT'){
    if(e.key==='Enter')$(e.target.id==='hq'?'#heroes button':e.target.id==='rq'?'#relicGrid button':'#bookRows button')?.click();
    return;
  }
  if(modal==='connect'&&e.target.matches('[role=tab]')&&['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){
    e.preventDefault();
    const i=settingsPages.findIndex(([id])=>id===e.target.dataset.id),n=settingsPages.length;
    const next=e.key==='Home'?0:e.key==='End'?n-1:(i+(e.key==='ArrowLeft'?-1:1)+n)%n;
    settingsTab(settingsPages[next][0]);return;
  }
  if(dlg.open||e.target.tagName==='SELECT')return;
  if(e.altKey)return;
  if(e.ctrlKey||e.metaKey){
    if(e.key.toLowerCase()==='z'){e.preventDefault();$('[data-act="undo"]')?.click()}
    return;
  }
  if(e.key.toLowerCase()==='h')openHeroes();
  if(tab==='run'&&/^[1-5]$/.test(e.key)){tier=+e.key;render()}
});
render();
if(nativeShuffle)window.mwShuffle(trackChests).catch(()=>toast('宝箱追踪初始化失败，请重新打开助手'));
if(isWin)winAction(auto?'scan':'pause');
if(nativeUpdate){
  if(autoUpdate)appUpdate('check');
  setInterval(()=>{if(autoUpdate&&updateState!=='ready')appUpdate('check')},6*60*60*1000);
}
if(nativeSync){
  if(online)checkData();
  setInterval(()=>{if(online)checkData()},15*60*1000);
}
if(notice)toast(notice);
