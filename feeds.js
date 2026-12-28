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
  const status=updateState==='ready'?'新版就绪':connectionLabel();
  return `<button class="bare connection ${status==='已核对'||status==='新版就绪'?'on':status==='部分离线'?'warn':''}" ${action('connect')} title="窗口吸附与更新 · ${status}" aria-label="窗口吸附与更新">${svg('signal',17)}<span>${dockMode==='off'?'自由窗口':'自动贴边'} · ${status}</span></button>`;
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
function programPanel(){
  if(!nativeUpdate)return '';
  const busy=['checking','downloading'].includes(updateState),ready=updateState==='ready';
  const status={
    idle:autoUpdate?'等待检查':'自动检查已关闭',checking:'正在连接 GitHub',
    downloading:`正在下载 v${updateVersion}`,current:'已是最新版本',
    ready:`v${updateVersion} 已验签，退出时安装`,error:updateMessage
  }[updateState];
  return `<div class="flex sourceHead"><h3>${svg('replay',18)}自动更新客户端 <small>v${esc(window.mwVersion)}</small></h3>
    <button class="checkToggle" role="switch" aria-label="自动更新客户端" aria-checked="${autoUpdate}" ${action('appAuto')}><i></i></button></div>
    <p>${autoUpdate?'启动时和每 6 小时从 GitHub 检查并下载新版。':'手动检查也会下载可用的新版。'}验签通过后，正常退出助手时安装，保留上一版。</p>
    <div class="flex appStatus"><p role="status" class="${updateState==='error'?'warn':ready?'fresh':''}">${esc(status)}</p>
    ${busy?'':`<button class="primary" ${action(ready?'appRestart':'appCheck')}>${ready?'更新并重启':'检查新版'}</button>`}
    ${busy||ready?`<button class="bare" ${action('appCancel')}>取消本次</button>`:''}</div>`;
}
function connectDialog(){
  const scroll=$('.dlgBody')?.scrollTop||0;
  const checking=Object.values(sources).some(s=>s.loading);
  showModal('connect','窗口吸附与更新',`<div class="connectPanel">
    <div class="flex"><h3>${svg('small',17)}窗口吸附</h3><span class="muted">${dockMode==='off'?'自由窗口':dockLabels[dockLocation]}</span></div>
    <div class="dockModes">${[['auto','自动'],['right','靠右'],['left','靠左'],['off','关闭']].map(([k,n])=>`<button ${action('dock',k)} aria-pressed="${k===dockMode}">${n}</button>`).join('')}</div>
    <p>有空间时跟随游戏窗口移动，也可以贴到相邻屏幕。单屏全屏时显示鼠标可穿透的侧边条。</p>
    ${programPanel()}
    <div class="flex sourceHead"><h3>${svg('signal',18)}自动更新游戏资料</h3><button class="checkToggle" role="switch" aria-label="自动更新游戏资料" aria-checked="${online}" ${action('online')}><i></i></button></div>
    <p>${online?'启动时和每 15 分钟检查一次。来源分批发布，时间为本地时区。':'已暂停资料更新，继续使用上次可用的数据。'}</p>
    <div class="feedList">${Object.entries(sources).map(([id,s])=>{
      const tag=s.loading?'检查中':s.error?'保留原数据':s.checked&&online?'已核对':s.cached?'本机缓存':'内置';
      return `<div class="feedRow"><div class="flex"><b>${s.name}</b><em class="${s.error?'error':tag==='已核对'?'fresh':''}">${tag}</em></div>
      <p>${s.purpose}</p>
      <small>${stampText(id)}　·　${id==='guide'?'Build '+D.build:num(s.count)+' 场'}</small>
      ${s.error?`<p class="warn">${esc(s.error)}</p>`:''}</div>`;
    }).join('')}</div>
    <div class="flex"><p>${lastCheck()||'读取公开数据，不上传截图和本局选择'}</p>
    <button ${action('refresh')} class="primary" ${checking?'disabled':''}>${svg('reset',15)}${checking?'正在检查':'立即检查'}</button></div>
    </div>`);
  $('.dlgBody').scrollTop=scroll;
}
function lastCheck(){
  const checked=Math.max(...Object.values(sources).map(s=>s.checked||0));
  return checked?'最近检查 '+localTime(checked):'';
}
function updateConnection(){
  const button=$('.connection');
  if(button)button.outerHTML=connectionButton();
  if(modal==='connect')connectDialog();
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
window.mwDocked=label=>{dockLocation=label;if(modal==='connect')connectDialog()};
function checkData(){
  if(!nativeSync||Object.values(sources).some(s=>s.loading))return;
  const generation=++epoch;
  for(const s of Object.values(sources))s.loading=true;
  updateConnection();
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
  updateConnection();
};
function setDockMode(key){
  dockMode=key;dockLocation='';
  try{localStorage.setItem('midway-dock',key)}catch{toast('未保存吸附偏好')}
  updateDock();updateConnection();
}
function toggleOnline(){
  online=!online;
  try{localStorage.setItem('midway-online',online?'on':'off')}catch{toast('未保存联网偏好')}
  if(online){checkData();return}
  epoch++;
  for(const s of Object.values(sources))s.loading=false;
  window.mwSync(0,{});
  updateConnection();
}
