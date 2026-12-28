// Run the native download test with MIDWAY_EXPORT=1 first.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url'),{chromium}=require('playwright');
(async()=>{
 const data=Object.fromEntries(['guide','book','brain'].map(k=>[k,JSON.parse(fs.readFileSync('test-'+k+'.json'))]));
 const browser=await chromium.launch({channel:'chrome'});
 try{
  fs.mkdirSync('test-shots',{recursive:true});
  const page=await browser.newPage({viewport:{width:1240,height:900},locale:'zh-CN',timezoneId:'Asia/Shanghai'});
  const errors=[];
  page.on('pageerror',e=>{console.error(e);errors.push(e.message)});
  page.on('request',req=>{if(!/^(?:file|blob|data):/.test(req.url()))errors.push(req.url())});
  await page.addInitScript(()=>{
   window.dockCalls=[];window.syncCalls=[];
   window.mwWindow=async()=>({hotkey:true,pinned:false,compact:false});
   window.mwDock=async(...args)=>{dockCalls.push(args)};
   window.mwSync=async(...args)=>{syncCalls.push(args)};
   window.mwTip=async()=>true;
  });
  page.setDefaultTimeout(5000);
  const click=(act,id='')=>page.locator('[data-act="'+act+'"][data-id="'+id+'"]:visible').first().click();
  const feed=async(id,patch,error='',epoch=null)=>page.evaluate(({id,patch,error,generation})=>{
   mwFeed(generation??epoch,id,patch,error);
   return {error:sources[id].error,version:sources[id].version,checked:!!sources[id].checked};
  },{id,patch,error,generation:epoch});
  const shot=name=>page.screenshot({path:'test-shots/'+name+'.png',animations:'disabled'});
  await page.goto(pathToFileURL(path.resolve('index.html')).href);
  const init=await page.evaluate(()=>[dockCalls[0],syncCalls[0]]);
  assert.equal(init[0][0],'auto');
  assert.equal(init[1][0],1);
  assert.deepEqual(Object.keys(init[1][1]).sort(),['book','brain','guide']);
  for(const [id,patch] of Object.entries(data)){
    const ack=await feed(id,patch);
    assert(!ack.error,id+' '+ack.error);
    assert.equal(ack.version,patch.version);
  }
  assert.equal(await page.evaluate(()=>connectionLabel()),'已核对');
  await page.evaluate(()=>{
    mwDetected({hero:'void_spirit',status:'matched',spells:3});mwDocked('right');
    mwTable({hero:'void_spirit',type:'bag',owned:['se-4']});
    mwTable({hero:'void_spirit',type:'offer',seq:15,cards:[{relic:'se-101'},{relic:'se-6'},{pack:3}]});
  });
  assert.match(await page.evaluate(()=>dockCalls.at(-1)[2]),/选/);
  await page.locator('#toast.visible').waitFor({state:'hidden'});
  await shot('synced');
  await click('connect');await click('settingsTab','data');await shot('feeds');
  assert.equal(await page.locator('.feedRow .fresh').count(),3);
  await click('settingsTab','window');await click('dock','left');
  assert.equal(await page.evaluate(()=>dockCalls.at(-1)[0]),'left');
  await click('dock','auto');await click('settingsTab','data');
  await click('online');
  assert.equal(await page.evaluate(()=>syncCalls.at(-1)[0]),0);
  await page.keyboard.press('Escape');
  await page.evaluate(()=>mwTable({hero:'void_spirit',type:'close',seq:15,pick:2}));
  assert.deepEqual(await page.evaluate(()=>S.owned),['se-4','se-6']);
  for(const w of [360,380,400,440,465,520,600,720,810,860,920,970,1040,1125,1150,1240]){
    await page.setViewportSize({width:w,height:810});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1&&document.querySelector('.tools').getBoundingClientRect().right<=innerWidth+1),'overflow '+w);
  }
  await page.reload();
  assert(await page.evaluate(()=>!syncCalls.length&&!online&&Object.values(sources).every(s=>s.cached)));
  assert.deepEqual(await page.evaluate(()=>S.owned),['se-4','se-6']);
  await page.setViewportSize({width:445,height:820});
  await click('connect');await click('settingsTab','data');await click('online');
  for(const [id,patch] of Object.entries(data))await feed(id,{version:patch.version});
  await shot('dock-settings');
  await click('refresh');
  // Check failure isolation: a malformed book must not replace the valid catalog or cached choices.
  const bad=structuredClone(data.book);
  const hero=Object.keys(bad.data).at(-1);
  delete bad.data[hero]['5'];
  const failed=await feed('book',bad);
  assert(failed.error);
  const stale=structuredClone(data.guide);
  stale.published='2020-01-01T00:00:00Z';
  assert((await feed('guide',stale)).error);
  await feed('brain',{},'连接失败');
  assert(await page.evaluate(()=>Object.values(sources).every(s=>s.error)));
  assert.equal(await page.evaluate(()=>connectionLabel()),'离线');
  await click('refresh');
  const brain=structuredClone(data.brain);
  brain.data.void_spirit[5].orders[0].n=872;
  const guide=structuredClone(data.guide);
  guide.data.Affixes['hs-163'].Attrs[0][3]='256';
  assert(!(await feed('guide',guide)).error);
  assert(!(await feed('book',data.book)).error);
  assert(!(await feed('brain',brain)).error);
  assert(await page.evaluate(()=>D.aff['hs-163'].attrs[0][3]===256&&stats.orders[0].n===872&&S.owned.includes('se-6')));
  await page.reload();
  assert(await page.evaluate(()=>D.aff['hs-163'].attrs[0][3]===256&&stats.orders[0].n===872));
  assert.deepEqual(errors,[]);
  console.log('PASS: all three online patches, timer startup, reload with cache, offline preference, stale or invalid data, live changes, dock callback, narrow header and preserved choices.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
