// Each source replaces only its own fields. The bundled snapshot supplies the
// ID and shape contract, so new data cannot introduce executable UI or actions.
const embedded={
  brain:{name:'DC Build Brain',purpose:'通关加点、奇遇选择、强化持有与卷轴购买',version:'0169546d7532413862759d5cc15bcc8f030f4898',published:'2026-12-26T17:47:11Z',count:D.samples[0]},
  book:{name:'迷乱宝典',purpose:'纪念品首拿通关率、后续购买和同持搭配',version:'e71a8975851fee919ca0d642ab39bf1d43e6681e',published:'2026-12-26T02:57:14Z',count:D.samples[1]},
  guide:{name:'迷乱奇境图鉴',purpose:'技能、纪念品与强化数值',version:D.revision,published:'2026-12-22T06:34:43Z',count:Object.keys(D.aff).length}
};
const sources=structuredClone(embedded);
const nativeSync=isWin&&typeof window.mwSync==='function';
const nativeDock=isWin&&typeof window.mwDock==='function';
const nativeUpdate=isWin&&typeof window.mwAppUpdate==='function';
const nativeShuffle=isWin&&typeof window.mwShuffle==='function';
let trackChests=nativeShuffle;
const cacheKey=key=>'midway-feed-2.1-'+key;
const own=(obj,k)=>Object.hasOwn(obj,k);
function ensure(ok){if(!ok)throw Error('数据不匹配，沿用原版本')}
const pos=n=>Number.isSafeInteger(n)&&n>0;
const ratioOK=(pair)=>Array.isArray(pair)&&pair.length===2&&pos(pair[1])&&Number.isInteger(pair[0])&&pair[0]>=0&&pair[0]<=pair[1];
function validateStats(id,h,row){
  const countMap=(o,defs,total)=>Object.entries(o).every(([k,n])=>own(defs,k)&&pos(n)&&n<=total);
  if(id==='brain'){
    ensure(pos(row.games)&&row.orders.length&&row.orders.length<=30&&Object.keys(row.common).length);
    ensure(row.orders.every(o=>pos(o.n)&&Array.isArray(o.seq)&&o.seq.length===10&&o.seq.every(s=>own(h.skills,s))));
    const early=h.pool.map(id=>D.relics[id].early).filter(Boolean);
    ensure(row.orders.some(o=>!o.seq.slice(0,5).some(skill=>early.includes(skill))));
    ensure(countMap(row.common,D.aff,row.games));
    ensure(Object.entries(row.scrolls).every(([key,s])=>own(D.aff,key)&&ratioOK(s)));
    for(const group of Object.values(row.dialogs))ensure(Object.values(group).every(ratioOK));
  }else{
    ensure(Object.keys(row.opening).length>0);
    for(const [key,o] of Object.entries(row.opening)){
      ensure(h.pool.includes(key)&&ratioOK(o.record));
      ensure(o.buys.every(([a,n])=>own(D.aff,a)&&pos(n)&&n<=o.record[1]));
    }
    for(const [key,p] of Object.entries(row.pairs)){
      ensure(h.pool.includes(key)&&pos(p.total)&&countMap(p.terms,D.aff,p.total)&&countMap(p.withs,D.relics,p.total));
    }
  }
}

function guideChanges(g){
  const changes=[];
  const numbers=(data,base)=>{
    ensure(Array.isArray(data)&&base.length===data.length);
    return data.map(s=>{
      ensure(typeof s==='string'&&s.trim()!==''&&Number.isFinite(+s)&&Math.abs(+s)<=1e8);
      return +s;
    });
  };
  function rows(data,base){
    const result=[];
    for(let [name,...values] of data){
      if(name.startsWith('充能恢复缩减'))name='充能恢复缩减（%）';
      if(result.some(r=>r[0]===name&&r.length===values.length+1&&values.every((x,i)=>+x===r[i+1])))continue;
      const old=base[result.length];
      ensure(old&&old[0]===name);
      result.push([name,...numbers(values,old.slice(1))]);
    }
    ensure(result.length===base.length);
    return result;
  }
  const desc=text=>{ensure(typeof text==='string'&&text.length<5000);return text.replaceAll('移动动','移动')};
  ensure(typeof g.Build==='string'&&/^\d{5,12}$/.test(g.Build));
  for(const [hero,h] of Object.entries(D.heroes)){
    for(const [name,b] of Object.entries(h.skills)){
      if(!b.levels)continue;
      const s=g.Heroes[hero][name];
      ensure(s.Name===name&&s.Levels===b.levels);
      const params=s.Params.filter(x=>x.Values?.length).map(p=>[p.Label+(p.Pct?'（%）':''),...p.Values]);
      ensure(params.length===b.params.length);
      const values=params.map(([label,...v],i)=>{
        ensure(label===b.params[i][0]);
        return [label,...numbers(v,b.params[i].slice(1))];
      });
      changes.push([b,{params:values,cd:numbers(s.CD,b.cd),mana:numbers(s.Mana,b.mana),desc:desc(s.Description)}]);
    }
  }
  for(const [id,r] of Object.entries(D.relics)){
    const item=g.Relics[id];
    ensure(item.Name===r.name&&item.IconKey===r.icon);
    changes.push([r,{attrs:rows(item.Attrs,r.attrs),desc:desc(item.Description)}]);
  }
  for(const [id,a] of Object.entries(D.aff)){
    const next=g.Affixes[id];
    ensure(next.Target===a.target);
    const attrs=rows(next.Attrs,a.attrs);
    for(let n=1;n<=5;n++)ensure(tierValid({attrs},n)===tierValid(a,n));
    changes.push([a,{attrs}]);
  }
  return changes;
}

function installSource(id,patch){
  const src=sources[id];
  ensure(own(sources,id)&&pos(patch.count)&&typeof patch.version==='string'&&/^[0-9a-fTZ:-]{12,48}$/.test(patch.version));
  const time=Date.parse(patch.published);
  ensure(Number.isFinite(time)&&time>=Date.parse(src.published)&&time<=Date.now()+86400000);
  const changes=[];
  if(id==='guide'){
    changes.push(...guideChanges(patch.data),[D,{revision:patch.version,build:patch.data.Build}]);
  }else{
    if(id==='brain')changes.push([StrategyData,{high:validatedHigh(patch.data,D)}]);
    if(id==='book')changes.push([StrategyData,{builds:validatedBuilds(patch.data,D)}]);
    for(const [hero,h] of Object.entries(D.heroes)){
      for(const [diff,target] of Object.entries(h.stats)){
        const row=patch.data[hero][diff];
        validateStats(id,h,row);
        const {games,common,orders,dialogs,scrolls,opening,pairs}=row;
        changes.push([target,id==='brain'?{games,common,orders,dialogs,scrolls}:{opening,pairs}]);
      }
    }
  }
  for(const [obj,fields] of changes)Object.assign(obj,fields);
  src.version=patch.version;src.published=patch.published;src.count=patch.count;src.cached=true;
}
let online=nativeSync,dockMode=nativeDock?'auto':'off',dockLocation='',dockContent='',epoch=0;
let autoUpdate=nativeUpdate,updateState='idle',updateVersion='',updateMessage='';
if(isWin){
  try{
    if(nativeSync)online=localStorage.getItem('midway-online')!=='off';
    if(nativeUpdate){
      const saved=localStorage.getItem('midway-app-auto');
      autoUpdate=(saved??localStorage.getItem('midway-online'))!=='off';
      if(saved===null)localStorage.setItem('midway-app-auto',autoUpdate?'on':'off');
    }
    const mode=localStorage.getItem('midway-dock');
    if(nativeDock&&['auto','left','right','off'].includes(mode))dockMode=mode;
  }catch{notice='无法读取本机偏好，将使用默认设置'}
  for(const id of Object.keys(sources)){
    try{
      const raw=localStorage.getItem(cacheKey(id));
      if(raw)installSource(id,JSON.parse(raw));
    }catch{sources[id].error='缓存不兼容，已使用内置数据'}
  }
}
const localDate=t=>new Date(t).toLocaleString('zh-CN',{year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
const localTime=t=>new Date(t).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
const stampText=id=>localDate(sources[id].published);
function connectionLabel(){
  const all=Object.values(sources);
  if(all.some(s=>s.loading))return '检查中';
  if(!online||all.every(s=>s.error))return '离线';
  if(all.some(s=>s.error))return '部分离线';
  if(all.every(s=>s.checked))return '已核对';
  return '数据源';
}
const dockLabels={'':'等待游戏',left:'游戏左侧',right:'游戏右侧','other-left':'左侧副屏','other-right':'右侧副屏',strip:'游戏侧边条'};
function connectionButton(){
  return `<button class="connection" ${action('connect')} aria-haspopup="dialog" aria-label="设置" aria-keyshortcuts="Control+," title="设置 (Ctrl+,)">${svg('settings',18)}设置<span class="readyMark" ${updateState==='ready'?'':'hidden'}>新版就绪</span></button>`;
}
window.mwAppStatus=(state,version,message)=>{
  const notify=state==='ready'&&updateState!=='ready';
  updateState=state;updateVersion=version;updateMessage=message;
  updateConnection();
  if(notify)toast(`v${version} 已就绪，退出助手时自动安装`);
};
async function appUpdate(action){
  try{await window.mwAppUpdate(action)}
  catch{window.mwAppStatus('error','','操作失败，请重新打开助手后再试')}
}
function toggleAppUpdate(){
  autoUpdate=!autoUpdate;
  try{localStorage.setItem('midway-app-auto',autoUpdate?'on':'off')}catch{toast('未保存客户端更新偏好')}
  updateConnection();
  appUpdate(autoUpdate?'check':'stop');
}
function settingToggle(act,title,detail,checked){
  return `<button class="settingRow" ${action(act)} role="switch" aria-label="${title}" aria-describedby="hint-${act}" aria-checked="${checked}">
    <span><b>${title}</b><small id="hint-${act}">${detail}</small></span><i></i></button>`;
}
async function setChestTracking(on){
  try{
    await window.mwShuffle(on);
  }catch{
    toast('宝箱追踪设置失败，请重新打开助手');
    return;
  }
  trackChests=on;
  try{localStorage.setItem('midway-shuffle',on?'on':'off')}catch{toast('未能保存宝箱追踪偏好')}
  refreshSettings('general');
}
function programPanel(){
  if(!nativeUpdate)return '';
  const busy=['checking','downloading'].includes(updateState),ready=updateState==='ready';
  const policy=!autoUpdate?'手动检查会下载可用的新版，验签后在退出助手时安装。':
    ready?'关闭会取消这次更新。保留开启，正常退出助手即可自动安装。':
    '启动时和每 6 小时检查 GitHub。新版下载并验签后，退出助手时安装。';
  const status={
    idle:autoUpdate?'等待检查':'已关闭自动更新',checking:'正在连接 GitHub',
    downloading:`正在下载 v${updateVersion}`,current:'已是最新版本',
    ready:`v${updateVersion} 已验签，退出时安装`,error:updateMessage
  }[updateState];
  return `<div class="appStatus">
    <div><h3>迷乱奇境助手 <strong>v${esc(window.mwVersion)}</strong></h3>
    <p role="status" class="${updateState==='error'?'warn':ready||updateState==='current'?'fresh':''}">${esc(status)}</p></div>
    <div class="updateActions">${busy||ready?`<button class="bare" ${action('appCancel')}>取消本次</button>`:''}
    ${busy?'':`<button class="primary" ${action(ready?'appRestart':'appCheck')}>${svg(ready?'replay':'reset',16)}${ready?'更新并重启':'检查更新'}</button>`}</div></div>
    ${settingToggle('appAuto','自动更新客户端',policy,autoUpdate)}`;
}
function generalSettings(){
  return `${programPanel()}
    <h3>局内辅助</h3>
    ${settingToggle('watch','自动识别','仅识别前台 Dota 2 画面。使用本机百度飞桨 PaddleOCR，截图不上传。',auto)}
    ${readerError?`<p class="warn">${esc(readerError)}</p>`:''}
    ${nativeShuffle?settingToggle('shuffle','神秘洗牌 · 宝箱标记',auto?'亮牌时保持镜头不动。洗完标出 500 金、150 金、属性书和红心，问号表示未确认。':'自动识别已暂停。恢复后可跟踪宝箱。',trackChests):''}
    ${nativeVoice?`${settingToggle('speechSwitch','中文语音播报','播报选卡位置、加点和购物建议。',speaking)}
    <button class="textbtn listen" ${action('listen')}>${svg('audio')}试听语音</button>
    ${voiceError?`<p class="warn">${esc(voiceError)}</p>`:''}`:''}`;
}
function windowSettings(){
  return `${nativeDock?`<div class="flex"><h3>窗口吸附</h3><small class="dockLocation">${dockMode==='off'?'自由窗口':dockLabels[dockLocation]}</small></div>
    <div class="dockModes">${[['auto','自动'],['right','靠右'],['left','靠左'],['off','关闭']].map(([k,n])=>`<button ${action('dock',k)} aria-pressed="${k===dockMode}">${n}</button>`).join('')}</div>
    <p>跟随游戏窗口移动，优先使用同屏空位或相邻屏幕。单屏全屏时显示可穿透的提示条。</p>`:''}
    ${isWin?settingToggle('pin','窗口置顶','让助手显示在其他窗口上方。',pinned):''}
    ${settingToggle('compact',isWin?'小窗模式':'紧凑布局','单列展示，优先显示当前建议。',compact)}
    ${isWin?`<p class="keyHint">${hotkey?'Ctrl + Alt + M 唤回或最小化助手。':'使用 Alt + Tab 切回助手。'}在主窗口按 Ctrl + , 打开设置。</p>`:'<p>浏览器仅支持手动查阅。请运行 Windows 桌面版使用自动识别、窗口吸附和客户端更新。</p>'}`;
}
function dataSettings(){
  const checking=Object.values(sources).some(s=>s.loading);
  return `${nativeSync?settingToggle('online','自动更新游戏资料',online?'启动时和每 15 分钟检查一次。':'已暂停，继续使用上次可用的数据。',online):''}
    <div class="flex"><h3>数据来源</h3>${nativeSync?`<small>${connectionLabel()}</small>`:''}</div>
    <div class="feedList">${Object.entries(sources).map(([id,s])=>{
      const tag=s.loading?'检查中':s.error?'保留原数据':s.checked&&online?'已核对':s.cached?'本机缓存':'内置';
      return `<div class="feedRow"><div class="flex"><b>${s.name}</b><em class="${s.error?'error':tag==='已核对'?'fresh':''}">${tag}</em></div>
      <p>${s.purpose}</p>
      <small>${stampText(id)}　·　${id==='guide'?'Build '+D.build:num(s.count)+' 场'}</small>
      ${s.error?`<p class="warn">${esc(s.error)}</p>`:''}</div>`;
    }).join('')}</div>
    ${nativeSync?`<div class="flex"><p>${lastCheck()||'仅下载公开资料'}</p>
    <button ${action('refresh')} class="primary" ${checking?'disabled':''}>${svg('reset',15)}${checking?'正在检查':'立即检查'}</button></div>`:''}`;
}
const settingsPages=[
  ...(isWin?[['general','常规','settings',generalSettings]]:[]),
  ['window','窗口显示','small',windowSettings],['data','游戏资料','book',dataSettings]
];
function connectDialog(){
  const first=settingsPages[0][0];
  showModal('connect','设置',`<div class="settingsTabs" role="tablist" aria-label="设置分类">
    ${settingsPages.map(([id,label,g])=>`<button role="tab" ${action('settingsTab',id)} id="tab-${id}" aria-controls="prefs" aria-selected="${id===first}" tabindex="${id===first?0:-1}">${svg(g,16)}${label}</button>`).join('')}
    </div><div class="connectPanel" id="prefs" role="tabpanel" aria-labelledby="tab-${first}">${settingsPages[0][3]()}</div>`);
  dlg.classList.add('settings');
  $('.settingsTabs [aria-selected=true]').focus({preventScroll:true});
}
function settingsTab(id){
  for(const button of dlg.querySelectorAll('[role=tab]')){
    const selected=button.dataset.id===id;
    button.setAttribute('aria-selected',selected);
    button.tabIndex=selected?0:-1;
    if(selected)button.focus({preventScroll:true});
  }
  $('#prefs').setAttribute('aria-labelledby','tab-'+id);
  refreshSettings(id);
  $('#prefs').scrollTop=0;
}
function refreshSettings(id){
  if(modal!=='connect'||$('#prefs').getAttribute('aria-labelledby')!=='tab-'+id)return;
  const content=$('#prefs'),top=content.scrollTop;
  const active=content.contains(document.activeElement)?document.activeElement.dataset:null;
  content.innerHTML=settingsPages.find(([key])=>key===id)[3]();
  if(active){
    const same=[...content.querySelectorAll('button:enabled')].find(b=>b.dataset.act===active.act&&b.dataset.id===active.id);
    const target=same||content.querySelector('.updateActions button')||$('#tab-'+id);
    target.focus({preventScroll:true});
  }
  content.scrollTop=top;
}
function lastCheck(){
  const checked=Math.max(...Object.values(sources).map(s=>s.checked||0));
  return checked?'最近检查 '+localTime(checked):'';
}
function updateConnection(){
  const badge=$('.readyMark');
  if(badge)badge.hidden=updateState!=='ready';
  refreshSettings('general');
}
function updateDock(){
  if(!nativeDock)return;
  const isHero=auto&&matched===S.hero;
  let line=isHero?H.name+' · N'+(S.difficulty||S.diff)+' · '+S.round+' 关':'迷乱奇境';
  const best=plan.terms[0];
  let sub=auto?'等待英雄识别':'自动识别已暂停';
  if(isHero)sub=best?'优先 '+A[best].target+' · '+clean(A[best].attrs[0][0]):'难度 '+S.diff;
  if(auto&&picking){
    line=H.name+' · 选人阶段';
    sub='开局先学 '+plan.next;
  }
  if(isHero&&S.result)sub=S.result==='win'?'通关 · 已记录':'未通关 · 已记录';
  else if(isHero&&plan.next){
    if(S.levelUp&&plan.skillReady){
      line='现在学 · '+plan.next;
      sub=pointDetail();
    }else sub=(plan.skillReady?'下一点 ':'开局参考 ')+plan.next;
  }
  if(isHero&&shopReadout){
    line=shopReadout.title;
    sub=shopReadout.detail;
  }
  if(isHero&&pending?.choice&&!pending.closed&&(!pending.shop||!shopReadout)){
    const i=pending.choice.i;
    sub=(pending.shop?'卷轴 ':pending.choice.uncertain?'暂选'+places[i]+' ':'选'+places[i]+' ')+cardName(M,pending.cards[i]);
  }
  const next=JSON.stringify([dockMode,line,sub]);
  if(next===dockContent)return;
  dockContent=next;
  window.mwDock(dockMode,line,sub).catch(()=>{dockContent='';toast('窗口吸附设置失败')});
}
window.mwDocked=label=>{
  dockLocation=label;
  const status=$('.dockLocation');
  if(status&&dockMode!=='off')status.textContent=dockLabels[label];
};
function checkData(){
  if(!nativeSync)return;
  if(Object.values(sources).some(s=>s.loading)){
    refreshSettings('data');return;
  }
  const generation=++epoch;
  for(const s of Object.values(sources))s.loading=true;
  refreshSettings('data');
  const known=Object.fromEntries(Object.entries(sources).map(([k,s])=>[k,s.version]));
  window.mwSync(generation,known).catch(()=>{
    for(const id of Object.keys(sources))window.mwFeed(generation,id,{},'无法启动更新');
  });
}
window.mwFeed=(generation,id,patch,error)=>{
  if(epoch!==generation||!own(sources,id)||!sources[id].loading)return;
  const s=sources[id];
  s.checked=Date.now();s.loading=false;
  s.error=error;
  if(!error&&patch.data){
    try{
      installSource(id,patch);
      try{localStorage.setItem(cacheKey(id),JSON.stringify(patch))}
      catch{s.error='本机缓存写入失败，本次更新仅在当前窗口生效'}
      order=0;sync();render();
    }catch{s.error='新版数据不兼容，继续使用上次可用版本'}
  }else if(!error&&patch.version!==s.version)s.error='版本核对失败，已保留原数据';
  refreshSettings('data');
};
function setDockMode(key){
  dockMode=key;dockLocation='';
  try{localStorage.setItem('midway-dock',key)}catch{toast('未保存吸附偏好')}
  updateDock();refreshSettings('window');
}
function toggleOnline(){
  online=!online;
  try{localStorage.setItem('midway-online',online?'on':'off')}catch{toast('未保存联网偏好')}
  if(online){checkData();return}
  epoch++;
  for(const s of Object.values(sources))s.loading=false;
  window.mwSync(0,{});
  refreshSettings('data');
}
