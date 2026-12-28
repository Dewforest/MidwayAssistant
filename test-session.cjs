// Raw inputs are exported from game screenshots by the Go tests.
const {chromium}=require('playwright'),path=require('node:path'),fs=require('node:fs');
const assert=require('node:assert/strict'),{pathToFileURL}=require('node:url');
const hud=require('./sample-hud.json'),market=require('./sample-market.json'),cards=require('./sample-panels.json');
(async()=>{
  const browser=await chromium.launch({channel:'chrome'});
  try{
    const p=await browser.newPage({viewport:{width:1260,height:900},locale:'zh-CN'});
    const errors=[];
    p.on('pageerror',e=>{errors.push(e.message);console.error(e)});
    p.on('request',r=>{if(!/^(file|blob|data):/.test(r.url()))errors.push(r.url())});
    p.setDefaultTimeout(6500);
    await p.addInitScript(()=>{
      window.said=[];window.tips=[];window.strips=[];
      window.mwWindow=async()=>({hotkey:true,compact:false,pinned:false});
      window.mwSpeak=async(text,test)=>said.push({text,test});
      window.mwDock=async(...v)=>strips.push(v);
      window.mwTip=async(...v)=>{tips.push(v);return true};
      window.mwSync=async(gen,known)=>{for(const id of Object.keys(known))window.mwFeed(gen,id,{version:known[id]},'')};
    });
    await p.goto(pathToFileURL(path.resolve('index.html')).href);
    fs.mkdirSync('test-shots',{recursive:true});
    const shot=async id=>{
      await p.evaluate(()=>window.scrollTo(0,0));
      await p.locator('#toast.visible').waitFor({state:'hidden'});
      await p.screenshot({path:'test-shots/'+id+'.png',animations:'disabled'});
    };
    const click=(act)=>p.locator('[data-act="'+act+'"]:visible').first().click();
    const detect=hero=>p.evaluate(hero=>mwDetected({status:'matched',hero,spells:3}),hero);
    const scene=key=>p.evaluate(async([h,row])=>{
      const {bar,...labels}=h||{};
      for(let i=0;i<2;i++){
        mwSkills(S.hero,bar,!!row?.shopOpen);
        await mwScene(S.hero,labels,row);
      }
      if(sceneError)throw Error(sceneError);
      return {difficulty:S.difficulty,round:S.round,items:S.items,team:S.teammates,next:plan.next,ready:plan.skillReady,gold:market.gold,title:shopReadout?.title,level:S.levels};
    },[hud[key],market[key]]);
    const offer=(seq,key)=>p.evaluate(([seq,v])=>mwTable({hero:S.hero,type:'offer',seq,...v}),[seq,cards[key]]);
    const select=(seq,pick)=>p.evaluate(([seq,pick])=>mwTable({hero:S.hero,type:'close',seq,pick}),[seq,pick]);
    // A real 932-gold shop. The 500-gold extra life used to block the 450-gold gloves.
    await detect('hoodwink');
    await p.evaluate(scroll=>{
      mwTable({hero:S.hero,type:'bag',owned:['se-40']});
      mwTable({hero:S.hero,type:'offer',seq:1,scroll});
    },cards['scroll-182128-1080'].cards[0]);
    await p.waitForFunction(()=>pending?.choice);
    const store=await scene('182128-1080');
    assert.equal(store.title,'建议买加速手套');
    const detail=await p.evaluate(()=>({edge:strips.at(-1),tip:tips.at(-1),after:shopReadout.after}));
    assert.equal(detail.after,482);
    assert.equal(detail.edge[1],store.title);
    assert.match(detail.edge[2],/450 金.*剩 482 金/);
    assert.match(detail.tip[1],/建议买加速手套.*450 金/);
    assert.match(detail.tip[2],/强化卷轴/);
    assert.equal(await p.locator('.shelf .wanted').count(),1);
    assert(await p.evaluate(()=>document.querySelector('.shopping').getBoundingClientRect().top<document.querySelector('.live').getBoundingClientRect().top));
    await shot('store241');
    await p.setViewportSize({width:390,height:840});
    assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    assert(await p.evaluate(()=>document.querySelector('.live').getBoundingClientRect().bottom<=innerHeight));
    assert.deepEqual(await p.locator('.cost b').allTextContents(),['932','450','482']);
    await shot('slim241');
    const shelf=p.locator('.shelf');
    assert(!await shelf.isVisible());
    await click('shelf');
    assert(await shelf.isVisible());
    assert.match(await p.locator('.shelf .wanted').innerText(),/加速手套/);
    await click('shelf');
    await p.setViewportSize({width:1260,height:900});
    await p.evaluate(()=>{
      const row={...market,gold:undefined,lives:1,lifeCost:undefined};
      acceptScene({},row,false);
      acceptScene({},{...row,lives:2,lifeCost:500},false);
    });
    const partial=await p.evaluate(()=>({voice:said.map(x=>x.text),edge:strips.at(-1),tip:tips.at(-1)}));
    assert.match(partial.edge[1],/优先看/);
    assert.doesNotMatch(partial.edge.join('')+partial.tip.join(''),/补命|核对|确认金币|建议买/);
    assert(!partial.voice.some(x=>/补命|核对|确认金币/.test(x)));
    assert.equal(partial.voice.filter(x=>x===store.title).length,1);
    await select(1,0);
    await p.evaluate(()=>localStorage.clear());
    await p.reload();
    await detect('void_spirit');
    const shop=await scene('054033-1456');
    assert.equal(shop.round,3);assert.equal(shop.difficulty,5);assert.equal(shop.gold,1538);assert(shop.title);
    assert.equal(shop.items.length,2);
    await shot('shopping24');
    const f=await scene('054136-1456');
    assert.deepEqual(f.level,{'残阴':2,'异化':1,'共鸣脉冲':4,'太虚之径':1});
    assert.equal(f.round,5);assert(f.team.length>=2);
    await p.evaluate(()=>mwTable({hero:S.hero,type:'bag',owned:['se-4']}));
    await offer(1,'054136');
    await p.waitForFunction(()=>pending?.cards?.[2]);
    assert.match(await p.evaluate(()=>tips.at(-1)[2]),/力量 −3/);
    assert.match(await p.evaluate(()=>said.at(-1).text),/选右边.*减3/);
    await shot('play24');
    await select(1,1);
    assert.equal(await p.evaluate(()=>S.picks.at(-1).id),'se-101');
    assert.equal(await p.evaluate(()=>plan.focus),'太虚之径');
    await p.evaluate(()=>{mwTable({hero:S.hero,type:'close',seq:1,pick:2});});
    assert.equal(await p.evaluate(()=>S.picks.length),2);
    await click('review');await shot('review24');
    assert.match(await p.locator('.review').innerText(),/跨维度之刃/);
    await p.keyboard.press('Escape');
    await click('speech');await click('speechSwitch');
    assert.equal(await p.evaluate(()=>speaking),false);
    await click('speechSwitch');await click('listen');
    assert(await p.evaluate(()=>said.at(-1).test));await p.keyboard.press('Escape');
    await detect('hoodwink');
    const h=await scene('182344-2160');
    assert.equal(h.next,'野地奇袭');assert(h.ready);assert.equal(h.difficulty,1);assert.equal(h.round,9);
    await scene('182344-2160');
    assert.equal(await p.evaluate(()=>said.filter(x=>x.text.includes('下一点，野地奇袭')).length),1);
    await shot('team24');
    await p.evaluate(()=>mwSkills(S.hero,[]));
    assert(await p.evaluate(()=>!S.levelUp&&!S.upgradeable&&S.levels['野地奇袭']===2));
    // Both clicks complete before OCR. Keep the results in game order.
    await p.evaluate(([a,b])=>{
      const emit=ev=>mwTable({hero:S.hero,...ev});
      emit({type:'offer',seq:2,...a});emit({type:'close',seq:2,pick:1});
      emit({type:'offer',seq:3,...b});emit({type:'close',seq:3,pick:3});
    },[cards['182344'],cards['182421']]);
    await p.waitForFunction(()=>deals.length===0);
    assert.deepEqual(await p.evaluate(()=>S.picks.map(p=>p.id)),['spell_amp','pack4']);
    const roll=await p.evaluate(()=>{
      acceptScene({result:'win'},null,true);const one=S.result;
      acceptScene({result:'win'},null,true);
      return {one,done:S.result,results:reviews.filter(r=>r.hero===S.hero).length};
    });
    assert.equal(roll.one,undefined);assert.equal(roll.done,'win');assert.equal(roll.results,1);
    await p.reload();
    await click('review');
    assert.match(await p.locator('.review').innerText(),/通关/);
    await p.keyboard.press('Escape');
    await detect('sniper');
    await p.evaluate(()=>{S.round=8;S.owned=['se-3'];addEvent('识别','旧局');sync()});
    await offer(4,'found');
    await p.evaluate(()=>{
      const start={round:1,start:true,difficulty:6,stage:'1-1'};
      acceptScene(start,null,false);acceptScene(start,null,false);
      mwTable({type:'bag',hero:S.hero,owned:['se-96']});
    });
    await select(4,2);
    await p.waitForFunction(()=>deals.length===0);
    assert.deepEqual(await p.evaluate(()=>S.owned),['se-96']);
    assert.equal(await p.evaluate(()=>S.difficulty),6);
    assert(await p.evaluate(()=>S.picks.length===1&&S.picks[0].slot===2&&validRun(D,S)));
    assert.equal(await p.evaluate(()=>reviews.filter(r=>r.hero==='sniper').length),1);
    const quick=await p.evaluate(v=>{
      const count=said.length;
      mwTable({hero:S.hero,type:'receipt',seq:5,pick:1,...v});
      return count;
    },cards.found);
    await p.waitForFunction(()=>!deals.length);
    assert.equal(await p.evaluate(()=>said.length),quick);
    assert.deepEqual(await p.evaluate(()=>S.owned),['se-3']);
    await offer(6,'found');
    await p.evaluate(()=>mwTable({type:'bag',hero:S.hero,owned:['se-96']}));
    await select(6,0);
    await p.waitForFunction(()=>!deals.length);
    assert.deepEqual(await p.evaluate(()=>S.owned),['se-96']);
    assert.equal(await p.evaluate(()=>S.picks[0].slot),undefined);
    await detect('arc_warden');
    await scene('found_04-1080');
    assert.equal(await p.evaluate(()=>S.confirmed[3].notes.length),3);
    assert.equal(await p.evaluate(()=>S.sockets.length),0);
    await detect('lina');
    const checks=await p.evaluate(()=>{
      const hand=['hs-165','hs-167','hs-178'].map(id=>({id,tier:3}));
      const before=decide(M,S,hand,plan);
      const frame={gearSlots:['item_ultimate_scepter','','','','',''],socketSlot:0,sockets:[['hs-178',3]]};
      const hud={difficulty:6,round:3,teammates:['axe','muerta','dazzle']};
      acceptScene(hud,frame,false);acceptScene(hud,frame,false);
      const once=JSON.stringify(S.sockets);
      acceptScene(hud,frame,false);
      const after=decide(M,S,hand,plan),twice=JSON.stringify(S.sockets);
      const blank={gearSlots:['','','','','','']};
      acceptScene(hud,blank,false);acceptScene(hud,blank,false);
      return {once,twice,before,after,removed:S.sockets.length,diff:M.statsDifficulty};
    });
    assert.notEqual(checks.before.i,2);assert(checks.after);assert.equal(checks.diff,6);
    assert.equal(checks.once,'[["hs-178",3]]');assert.equal(checks.once,checks.twice);assert.equal(checks.removed,0);
    await p.evaluate(()=>mwTable({type:'bag',owned:['se-76'],hero:S.hero}));
    assert.equal(await p.evaluate(()=>plan.focus),'神灭斩');
    for(const width of [360,385,440,520,700,883,1100,1260]){
      await p.setViewportSize({width,height:870});
      assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1&&document.querySelector('.coach').scrollWidth<=document.querySelector('.coach').clientWidth+1),'overflow '+width);
      if(width===440)await shot('compact24');
    }
    assert.deepEqual(errors,[]);
    console.log('PASS: actual HUD and store to guidance, choices, costs, voice commands, high difficulty, route, repeated hover and empty slot, overlapping OCR, live restart and saved review.',JSON.stringify({shop:shop.title,levelUp:h.next}));
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
