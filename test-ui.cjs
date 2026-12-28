const {chromium}=require("playwright"),path=require('node:path'),assert=require('node:assert/strict');
const {pathToFileURL}=require('node:url');
const output="test-shots/";require('node:fs').mkdirSync(output,{recursive:true});
(async()=>{
const browser=await chromium.launch({channel:'chrome'});
try{
 const page=await browser.newPage({viewport:{width:1240,height:830}});
 const errors=[];
 page.on('pageerror',e=>{console.error('! ',e);errors.push(e.toString())});
 page.on('request',r=>{if(!/^(file|data|blob):/.test(r.url()))errors.push(r.url())});
 page.setDefaultTimeout(2800);
 await page.addInitScript(()=>{
   let compact=false,pinned=false;
   window.boundCalls=[];
   window.mwWindow=async cmd=>{boundCalls.push(cmd);if(cmd==='compact')compact=!compact;if(cmd==='pin')pinned=!pinned;return{compact,pinned,hotkey:true}};
 });
 const a=(act,id='')=>page.locator('[data-act="'+act+'"][data-id="'+id+'"]:visible').first();
 const click=async(act,id)=>a(act,id).click();
 const state=()=>page.evaluate(()=>JSON.parse(JSON.stringify(S)));
 const detect=async(hero,spells=2)=>page.evaluate(({hero,spells})=>mwDetected({status:'matched',hero,spells}),{hero,spells});
 const shot=async(name)=>page.screenshot({path:output+name+'.png',animations:'disabled'});
 await page.goto(pathToFileURL(path.resolve(__dirname,'index.html')).href);
 await page.locator('[data-act="hero"]').waitFor();
 assert.deepEqual(await page.evaluate(()=>boundCalls),['scan']);
 await shot('native');
 await detect('void_spirit');
 assert.equal((await state()).hero,'void_spirit');
 assert.equal(await page.locator('.switch').innerText(),'已识别本人');
 await click('scan');await click('watch');await detect('lina');assert.equal((await state()).hero,'void_spirit');
 await click('scan');await click('watch');await detect('lina');
 assert.equal((await state()).hero,'lina');
 await click('skill','龙破斩');await click('lv','4');
 assert.match(await page.locator('#term-hs-163').innerText(),/500/);
 await click('add','hs-163');
 assert.match(await page.locator('#term-hs-163').innerText(),/755/);
 await click('tier','4');await click('add','hs-163');
 assert.deepEqual((await state()).sockets,[['hs-163',3],['hs-163',4]]);
 await page.reload();await page.locator('.slot').first().waitFor();assert.equal((await state()).sockets.length,2);
 await click('less','hs-163');await click('undo');assert.equal((await state()).sockets.length,2);
 await detect('hoodwink',3);assert.deepEqual((await state()).sockets,[]);
 await detect('lina');assert.equal((await state()).sockets.length,2);
 await click('tab','compare');
 for(const id of ['se-73','se-75','se-76'])await click('candidate',id);
 await page.evaluate(()=>window.scrollTo(0,0));await shot('comparison');
 assert.equal(await page.locator('.best').count(),1);
 await click('take','se-76');assert.deepEqual((await state()).owned,['se-76']);
 await click('add','sa-121');await click('skill','神灭斩');
 assert.match(await page.locator('.detail').innerText(),/1 级可学/);
 await page.evaluate(()=>window.scrollTo(0,0));assert.match(await page.locator('#term-hs-174').innerText(),/1250/);
 await page.locator('#toast.visible').waitFor({state:'hidden',timeout:3800});await shot('chosen');
 await click('skill','腾焰斗篷');await click('gear','神杖');
 await page.locator('.term button.add:enabled').first().click();
 await click('gear','神杖');await click('confirm');
 assert.equal((await state()).gear.length,0);assert.equal((await state()).sockets.length,3);
 await click('pool');await page.locator('#round').selectOption('8');
 await click('source','配件自带');await page.keyboard.press('Escape');
 assert.equal((await state()).round,8);
 await click('remove','se-76');await click('confirm');
 assert.equal((await state()).sockets.length,2);
 await click('tab','book');await page.locator('#bq').fill('神灭斩');await shot('book');
 await page.locator('#bookRows [data-act="term"]').first().click();
 await click('pick');await page.locator('#rq').fill('longyi');await page.keyboard.press('Enter');
 await page.locator('dialog [data-act="take"]').first().click();
 assert.deepEqual((await state()).owned,['se-73']);
 await click('reset');await click('confirm');assert.equal((await state()).owned.length,0);
 await page.keyboard.press('h');await page.locator('#hq').fill('wr');await page.keyboard.press('Enter');
 assert.equal((await state()).hero,'windrunner');
 await page.locator('#diff').selectOption('3');assert.equal((await state()).diff,3);
 await click('pin');await click('compact');await page.setViewportSize({width:460,height:800});
 await detect('hoodwink',3);await shot('small');
 await click('pick');await shot('picker');await page.keyboard.press('Escape');
 await click('help');await page.keyboard.press('Escape');
 await click('compact');await page.setViewportSize({width:1080,height:720});
 await detect('lina',2);await shot('smalldesk');
 for(const [w,h] of [[380,760],[460,820],[768,800],[910,760],[1240,810]]){
   await page.setViewportSize({width:w,height:h});
   const overflow=await page.evaluate(()=>{
    let problems=[];
    for(const slug of ['lina','legion_commander','invoker','kez','troll_warlord','keeper_of_the_light','gyrocopter','windrunner','bex']){
      mwDetected({status:'matched',hero:slug,spells:2});
      for(const dest of ['run','book','compare']){
        jump(dest);
        if(document.documentElement.scrollWidth>innerWidth+1)problems.push([slug,dest,document.documentElement.scrollWidth]);
        if(dest==='run'&&document.querySelector('.term')?.scrollWidth>document.querySelector('.term')?.clientWidth+2)problems.push([slug,'term']);
      }
    }
    return problems;
   });
   assert.deepEqual(overflow,[],'layout '+w+' '+JSON.stringify(overflow));
 }
 assert.deepEqual(errors,[]);console.log("PASS: scan bridge, pause/resume, restore per hero, selectors, filters, levels, sockets, advice, modal reset, hotkeys and responsive layout.");
}finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
