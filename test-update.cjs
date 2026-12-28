const {chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
(async()=>{
  const browser=await chromium.launch({channel:'chrome'});
  try{
    const page=await browser.newPage({viewport:{width:465,height:865},locale:'zh-CN'});
    page.setDefaultTimeout(5000);
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.on('request',r=>{if(!/^(?:file|blob|data):/.test(r.url()))errors.push(r.url())});
    await page.addInitScript(version=>{
      window.calls=[];
      window.mwVersion=version;
      window.mwWindow=async()=>({hotkey:true,pinned:false,compact:false});
      window.mwDock=async()=>{};
      window.mwSync=async()=>{};
      window.mwAppUpdate=async action=>{
        calls.push(action);
        if(action!=='restart')mwAppStatus(action==='check'?'checking':'idle','','');
      };
      const schedule=window.setInterval;
      window.setInterval=(fn,ms,...args)=>{
        if(ms===21600000)window.checkTimer=fn;
        return schedule(fn,ms,...args);
      };
    },fs.readFileSync('VERSION','utf8').trim());
    const button=name=>page.locator('[data-act="'+name+'"]:visible').first();
    const click=name=>button(name).click();
    const status=()=>page.locator('.appStatus p').textContent();
    await page.goto(pathToFileURL(path.resolve('index.html')).href);
    assert.deepEqual(await page.evaluate(()=>calls),['check']);
    await click('connect');
    assert.match(await status(),/GitHub/);
    await page.evaluate(()=>mwAppStatus('current','',''));
    assert.match(await status(),/最新/);
    await page.getByRole('tab',{name:'游戏资料'}).click();
    await click('online');
    await page.getByRole('tab',{name:'常规'}).click();
    assert.equal(await button('appAuto').getAttribute('aria-checked'),'true');
    await page.reload();
    assert.deepEqual(await page.evaluate(()=>[calls,online]),[['check'],false]);
    await click('connect');
    await page.evaluate(()=>mwAppStatus('current','',''));
    fs.mkdirSync('test-shots',{recursive:true});
    await page.screenshot({path:'test-shots/updates.png',animations:'disabled'});
    await click('appAuto');
    await page.reload();
    await page.evaluate(()=>checkTimer());
    assert.deepEqual(await page.evaluate(()=>calls),[]);
    await click('connect');
    assert.equal(await button('appAuto').getAttribute('aria-checked'),'false');
    await click('appCheck');
    assert.equal(await page.evaluate(()=>calls.at(-1)),'check');
    await page.evaluate(()=>mwAppStatus('error','','<b>校验失败</b>'));
    assert.equal(await status(),'<b>校验失败</b>');
    assert.equal(await page.locator('.appStatus b').count(),0);
    await click('appAuto');
    await page.evaluate(()=>mwAppStatus('downloading','3.0.0',''));
    assert.match(await status(),/下载/);
    await click('appCancel');
    assert.equal(await page.evaluate(()=>calls.at(-1)),'stop');
    await page.evaluate(()=>checkTimer());
    assert.equal(await page.evaluate(()=>calls.at(-1)),'check');
    await page.evaluate(()=>mwAppStatus('ready','3.0.0',''));
    assert.match(await status(),/退出时安装/);
    assert.match(await page.locator('.connection').textContent(),/新版就绪/);
    for(const width of [360,385,465,800]){
      await page.setViewportSize({width,height:740});
      assert(await page.evaluate(()=>['.dlgBody','#prefs'].every(s=>document.querySelector(s).scrollWidth<=document.querySelector(s).clientWidth+1)),'overflow '+width);
    }
    await click('appCancel');
    assert.equal(await button('appRestart').count(),0);
    await click('appCheck');
    await page.evaluate(()=>mwAppStatus('ready','3.0.0',''));
    await click('appRestart');
    assert.equal(await page.evaluate(()=>calls.at(-1)),'restart');
    await page.evaluate(()=>localStorage.removeItem('midway-app-auto'));
    await page.reload();
    assert.deepEqual(await page.evaluate(()=>[autoUpdate,calls]),[false,[]]);
    assert.deepEqual(errors,[]);
    console.log('PASS: client timer, upgrade states, cancel, restart, independent data sync and offline migration.');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
