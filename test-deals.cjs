// Use the image strips exported from the Go test, with a simulated WebView bridge.
const {chromium}=require('playwright'),assert=require('node:assert/strict'),fs=require('node:fs');
const {pathToFileURL}=require('node:url'),path=require('node:path');
const samples=require('./sample-panels.json');
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{
  const page=await browser.newPage({viewport:{width:1240,height:860}});
  fs.mkdirSync('test-shots',{recursive:true});
  const errors=[];
  page.on('pageerror',e=>{console.error(e);errors.push(String(e))});
  page.on('request',r=>{if(!/^(file|data|blob):/.test(r.url()))errors.push(r.url())});
  await page.addInitScript(()=>{
    window.calls=[];
    window.mwWindow=async()=>({pinned:false,compact:false,hotkey:true});
    window.mwTip=async(seq,line,why)=>{calls.push({seq,line,why});return true};
  });
  page.setDefaultTimeout(4500);
  const pathURL=pathToFileURL(path.resolve('index.html')).href;
  await page.goto(pathURL);
  let seq=0,hero;
  const detect=async key=>{
    hero=key;await page.evaluate(hero=>mwDetected({hero,status:'matched',spells:2}),key);
  };
  const table=async(type,extra={})=>page.evaluate(ev=>mwTable(ev),{type,hero,seq,...extra});
  const state=()=>page.evaluate(()=>structuredClone(S));
  const deal=async x=>{
    seq++;
    await table('offer',x);
    await page.waitForFunction(seq=>pending?.seq===seq&&pending?.cards,seq);
    return page.evaluate(()=>({cards:pending.cards.map(c=>c?.id||null),costs:pending.cards.map(priceOf),choice:pending.choice,opening:pending.opening,tip:calls.at(-1),error:readerError}));
  };
  const expected={
   'found':['sniper','se-3','se-96','se-28'],
   '054136':['void_spirit','se-101','se-6','pack3'],
   '182421':['hoodwink','se-46','se-4','pack4'],
   '182344':['hoodwink','spell_amp','magic_resistance','gold']
  };
  for(const [key,sample] of Object.entries(samples)){
    if(key.startsWith('scroll-')){
      const [who,id,tier]={'054033':['void_spirit','hs-325',1],'182128':['hoodwink','hs-13',1],'183253':['venomancer','hs-109',4]}[key.split('-')[1]];
      await detect(who);
      const row=await deal({scroll:sample.cards[0]});
      console.log(key,row.cards,row.tip?.line);
      assert.deepEqual(row.cards,[id]);
      assert.equal(await page.evaluate(()=>pending.cards[0].tier),tier);
      assert.equal(row.tip.seq,seq);
      await table('close');
      continue;
    }
    const [name,...ids]=expected[key.split('-')[0]];
    await detect(name);
    if(name==='hoodwink')await table('bag',{owned:['se-40','se-38']});
    if(name==='void_spirit')await table('bag',{owned:['se-4']});
    const before=await state(),result=await deal(sample);
    console.log(key,result.cards,result.tip?.line,result.error);
    assert.deepEqual(result.cards,ids);
    assert.equal(result.opening,name==='sniper');
    if(['found','found-1080'].includes(key))assert.deepEqual(result.costs,['全属性 −3','基础攻击力 −6%','敏捷 −6']);
    if(['054136','054136-1080'].includes(key))assert.deepEqual(result.costs,['力量 −6','最大生命值 −7%','力量 −3']);
    if(['found-720','054136-720'].includes(key))assert(result.choice.uncertain);
    assert(result.choice&&result.tip.seq===seq);
    assert.equal(result.error,'');
    await table('close');
    assert.deepEqual(await state(),before);
  }
  await detect('void_spirit');
  const mix=await deal(samples['054136']);
  assert.equal(mix.choice.i,2);
  await page.locator('#toast.visible').waitFor({state:'hidden'});
  await page.screenshot({path:'test-shots/deal.png'});
  await table('close',{pick:2});
  await table('close',{pick:2});
  await table('bag',{owned:['se-4','se-6']});
  assert.deepEqual((await state()).owned,['se-4','se-6']);
  assert.equal((await state()).picks.length,2);
  assert.deepEqual((await state()).picks.at(-1),{id:'se-6',slot:2,cost:{name:'最大生命值',n:7,percent:true,label:'最大生命值 −7%'}});
  await detect('hoodwink');
  await deal(samples['182421']);await table('close',{pick:3});
  assert.equal((await state()).picks.at(-1).id,'pack4');
  assert.deepEqual((await state()).sockets,[]);
  await deal(samples['182344']);await table('close',{pick:1});
  assert.equal((await state()).picks.at(-1).id,'spell_amp');
  await page.setViewportSize({width:400,height:810});
  await deal(samples['182344']);await page.screenshot({path:'test-shots/narrow.png'});
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  assert(await page.locator('.liveCard.chosen').evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight));
  const before=await state();
  await table('cancel');await table('close',{pick:3});
  assert.deepEqual(await state(),before);
  await page.reload();
  await detect('hoodwink');
  assert.deepEqual(await state(),before);
  await detect('sniper');
  await table('bag',{owned:['se-3']});
  await deal(samples.found);await table('close',{pick:2});
  assert.deepEqual((await state()).owned,['se-96']);
  await detect('lina');
  const terms=await page.evaluate(()=>{
    const lines=['龙破斩 伤害 +255','光击阵 眩晕时间 +0.6','神灭斩 冷却时间减少 20% 魔法消耗降低 10%'];
    const cards=lines.map(s=>identify(M,{},[s]));
    return {cards,choice:decide(M,S,cards)};
  });
  assert.deepEqual(terms.cards,[{id:'hs-163',tier:3},{id:'hs-168',tier:2},{id:'hs-175',tier:4}]);
  assert(terms.choice);
  // A fast click that closes before the OCR promise resolves is still recorded once.
  await detect('hoodwink');seq++;
  await table('offer',samples['182344']);await table('close',{pick:2});
  await page.waitForFunction(()=>S.picks.at(-1)?.id==='magic_resistance');
  assert.equal((await state()).picks.length,before.picks.length+1);
  await detect('venomancer');
  await deal({scroll:samples['scroll-183253-2160'].cards[0]});
  await table('close',{pick:1});
  assert.deepEqual((await state()).picks,[{id:'hs-109',tier:4,shop:true}]);
  assert.deepEqual((await state()).sockets,[]);
  assert.deepEqual(errors,[]);
  console.log('PASS: 16 panels, 12 shop scrolls, actual vs recommended, no pick, focus loss, one receipt, bag sync, saved session, opening reset, term grades and late OCR.');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
