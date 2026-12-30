const {chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const path=require('node:path'),fs=require('node:fs'),assert=require('node:assert/strict');
const url=pathToFileURL(path.resolve('index.html')).href;
const version=fs.readFileSync('VERSION','utf8').trim();
(async()=>{
  const browser=await chromium.launch({channel:'chrome'});
  try{
    const p=await browser.newPage({locale:'zh-CN',reducedMotion:'reduce'});
    const errors=[];
    p.on('pageerror',e=>errors.push(e.message));
    p.on('request',r=>{if(!/^(file|blob|data):/.test(r.url()))errors.push(r.url())});
    p.setDefaultTimeout(5000);
    await p.addInitScript(version=>{
      window.mwVersion=version;
      window.spoken=[];window.modes=[];
      let compact=false,pinned=false;
      window.mwWindow=async cmd=>{
        if(cmd==='compact')compact=!compact;
        if(cmd==='pin')pinned=!pinned;
        return {compact,pinned,hotkey:true};
      };
      window.mwSpeak=async text=>spoken.push(text);
      window.chestFlags=[];
      window.mwShuffle=async on=>chestFlags.push(on);
      window.mwDock=async mode=>modes.push(mode);
      window.mwSync=async()=>{};
      window.mwAppUpdate=async()=>mwAppStatus('current','','');
    },version);
    const settings=p.getByRole('button',{name:'设置',exact:true});
    const dialog=p.getByRole('dialog',{name:'设置'});
    const control=act=>dialog.locator('[data-act="'+act+'"]');
    const active=()=>p.evaluate(()=>document.activeElement.dataset.act);
    const visible=loc=>loc.evaluate(el=>{
      const box=el.getBoundingClientRect();
      return box.width>0&&box.height>0&&box.left>=0&&box.top>=0&&box.right<=innerWidth&&box.bottom<=innerHeight&&
        el.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2));
    });
    const key=k=>p.keyboard.press(k);
    fs.mkdirSync('test-shots',{recursive:true});
    await p.goto(url);
    for(const [width,height] of [[1240,900],[1440,680],[390,844],[375,667],[360,430]]){
      await p.setViewportSize({width,height});
      await p.evaluate(()=>scrollTo(0,document.body.scrollHeight));
      assert(await visible(settings),'settings hidden at '+width);
      assert.equal(await settings.innerText(),'设置');
      await settings.click();
      assert(await visible(control('appCheck')),'check below fold at '+width);
      assert.equal(await control('appCheck').innerText(),'检查更新');
      assert((await p.locator('.appStatus h3').innerText()).includes('v'+version));
      for(const name of ['窗口显示','游戏资料','常规']){
        await p.getByRole('tab',{name}).click();
        assert(await p.locator('#prefs').evaluate(el=>el.clientWidth>=el.scrollWidth&&el.scrollTop===0),'overflow '+width+name);
      }
      await key('Escape');
      assert.equal(await active(),'connect');
    }
    await p.evaluate(()=>scrollTo(0,0));
    await key('Control+,');
    await key('ArrowRight');
    await control('dock').nth(2).click();
    await p.evaluate(()=>mwDocked('left'));
    assert.equal(await p.locator('.dockLocation').innerText(),'游戏左侧');
    assert.equal(await p.evaluate(()=>modes.at(-1)),'left');
    for(const act of ['pin','compact']){
      await control(act).click();
      await p.waitForFunction(act=>document.querySelector('dialog [data-act="'+act+'"]').getAttribute('aria-checked')==='true',act);
      assert.equal(await active(),act);
    }
    await p.getByRole('tab',{name:'游戏资料'}).click();
    const position=await p.locator('#prefs').evaluate(el=>el.scrollTop=80);
    await p.evaluate(()=>{
      mwFeed(epoch,'brain',{},'暂时离线');
      mwAppStatus('ready','3.0.0','');
      mwDetected({status:'matched',hero:'kez',spells:3});
    });
    assert.equal(await p.locator('#prefs').evaluate(el=>el.scrollTop),position);
    assert.equal(await p.locator('.feedRow .error').innerText(),'保留原数据');
    await key('Home');
    assert(await visible(control('appRestart')));
    assert.deepEqual(await p.evaluate(()=>chestFlags),[true]);
    await control('shuffle').click();
    await p.waitForFunction(()=>!trackChests);
    assert.equal(await control('shuffle').getAttribute('aria-checked'),'false');
    assert.equal(await active(),'shuffle');
    assert.deepEqual(await p.evaluate(()=>chestFlags),[true,false]);
    await control('speechSwitch').click();
    assert.equal(await control('speechSwitch').getAttribute('aria-checked'),'false');
    await control('listen').click();
    assert.match(await p.evaluate(()=>spoken.at(-1)),/选中间/);
    await control('watch').click();
    await p.waitForFunction(()=>!auto);
    assert.equal(await active(),'watch');
    await control('dismiss').click();
    assert.equal(await active(),'connect');
    assert(await p.locator('.readyMark').isVisible());
    await p.reload();
    assert.deepEqual(await p.evaluate(()=>chestFlags),[false]);
    assert.deepEqual(await p.evaluate(()=>[auto,speaking,dockMode,autoUpdate,online]),[false,false,'left',true,true]);
    await settings.click();
    await control('watch').click();
    await p.waitForFunction(()=>auto);
    await control('shuffle').click();
    await p.waitForFunction(()=>trackChests);
    assert.deepEqual(await p.evaluate(()=>chestFlags),[false,true]);
    await control('speechSwitch').click();
    await p.evaluate(()=>mwDetected({status:'picked',hero:'hoodwink',spells:3}));
    await control('watch').click();
    await p.waitForFunction(()=>!auto&&!picking);
    assert(await dialog.isVisible());
    await key('Escape');
    await p.evaluate(()=>scrollTo(0,0));
    await p.setViewportSize({width:375,height:667});
    await p.locator('nav [data-id="book"]').click();
    assert(await p.locator('.bookScroll').evaluate(el=>el.scrollWidth===el.clientWidth));
    await p.screenshot({path:'test-shots/book-narrow.png'});
    const manual=await browser.newPage({viewport:{width:390,height:844}});
    manual.on('pageerror',e=>errors.push(e.message));
    await manual.goto(url);
    await manual.getByRole('button',{name:'设置',exact:true}).click();
    assert.equal(await manual.locator('.appStatus').count(),0);
    await manual.locator('dialog [data-act=compact]').click();
    assert(await manual.locator('body.compact').count());
    assert.deepEqual(errors,[]);
    console.log('PASS: settings visibility, update entry, focus, native actions, live events, preferences and manual preview.');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
