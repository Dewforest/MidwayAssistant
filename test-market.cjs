// First run TestMarketFrames with MIDWAY_EXPORT=1 and the reference directory.
const fs=require('node:fs'),assert=require('node:assert/strict'),{chromium}=require('playwright');
const samples=require('./sample-market.json'),market=require('./market.json');
const {heroes,relics,aff}=require('./data.json');
const source=['engine.js','choices.js','strategy.js','market.js'].map(f=>fs.readFileSync(f,'utf8')).join('\n');
const data={heroes,relics,aff};
const heroByFrame={'054033':'void_spirit','054136':'void_spirit','182128':'hoodwink','182344':'hoodwink','183253':'venomancer','found_04':'arc_warden'};
async function replay(){
 const browser=await chromium.launch({channel:'chrome'});
 try{
  const page=await browser.newPage();
  const worker=fs.readFileSync('index.html','utf8').match(/<script id="reader" type="text\/plain">([\s\S]+?)<\/script>/)[1];
  return await page.evaluate(async({worker,source,data,market,samples,heroByFrame})=>{
    const url=URL.createObjectURL(new Blob([worker],{type:'text/javascript'}));
    const reader=new Worker(url);
    URL.revokeObjectURL(url);
    const receive=()=>new Promise((resolve,reject)=>{
      reader.onmessage=({data})=>data.error?reject(Error(data.error)):resolve(data);
      reader.onerror=e=>reject(Error(e.message));
    });
    await receive();
    const read=async strips=>{
      const pending=receive();
      reader.postMessage({id:1,strips});
      return (await pending).values;
    };
    const parse=new Function('D','MarketData','readStrips',source+'\nreturn parseMarket;')(data,market,read);
    const results={};
    for(const [name,raw] of Object.entries(samples)){
      results[name]=await parse(heroByFrame[name.split('-')[0]],raw);
      if(raw.open){
        const missing=await parse(heroByFrame[name.split('-')[0]],{...raw,gold:null,offers:[]});
        results[name].corner=missing.gold;
      }
    }
    reader.terminate();
    return results;
  },{worker,source,data,market,samples,heroByFrame});
 }finally{await browser.close()}
}
const {parseMarket,shopAdvice,emptyRun,model,planBuild,identify}=new Function('D','MarketData','readStrips','StrategyData',source+'\nreturn {parseMarket,shopAdvice,emptyRun,model,planBuild,identify};')(data,market,async rows=>rows.map(r=>Array.isArray(r)?r:[]),require('./strategy.json'));
async function validate(){
 const hero='lina',s=emptyRun(hero),m=model(data,s);
 const expected={slots:['item_boots','','','','',''],hover:0,open:false,rows:[
   {tier:3,text:['龙破斩','伤害：+255']},{tier:2,text:['光击阵','眩晕时间：+0.6']}]};
 const hover=await parseMarket(hero,expected);
 assert.deepEqual(hover.sockets,[['hs-163',3],['hs-168',2]]);
 assert.equal(hover.socketSlot,0);
 expected.rows[1].text=['乱码'];
 assert(!('sockets' in await parseMarket(hero,expected)));
 expected.rows[1].text=['光击阵','眩晕时间：+0.6'];
 expected.rows[1].target='龙破斩';
 assert(!('sockets' in await parseMarket(hero,expected)));
 const plan={gear:[{id:'item_black_king_bar',name:'黑皇杖'}],terms:['hs-163']};
 const row={shopOpen:true,gearSlots:expected.slots,lives:2,lifeCost:500,gold:1250,items:[
    {id:'item_black_king_bar',name:'黑皇杖',kind:'target',price:4050},
    {id:'item_ogre_axe',name:'食人魔之斧',kind:'part',price:1500},
    {id:'item_gloves',name:'加速手套',kind:'part',price:700,term:'hs-163'}]};
 const get=()=>shopAdvice(m,s,plan,row);
 assert.equal(get().id,'item_gloves');
 assert.equal(get().after,550);
 row.items[2].curse=true;
 assert.equal(get().id,'item_black_king_bar');
 assert.match(get().detail,/差 2800 金/);
 assert(!get().alternatives.some(c=>c.item.curse));
 row.items[2].curse=false;
 row.gold=1150;
 assert.equal(get().id,'item_gloves');
 assert.equal(get().after,450);
 row.gold=450;
 assert.match(get().title,/攒钱/);
 assert(!/补命/.test(get().why));
 row.gold=1000;row.lives=1;s.round=14;
 assert.equal(get().after,300);
 assert.equal(get().shortfall,200);
 assert.equal(get().title,'建议买加速手套');
 delete row.lifeCost;
 assert.equal(get().shortfall,0);
 assert.equal(get().title,'建议买加速手套');
 delete row.gold;
 assert.equal(get().title,'优先看黑皇杖');
 assert.equal(get().after,undefined);
 assert.doesNotMatch(get().why,/剩|还差|补命|核对/);
 row.gold=0;
 assert.match(get().title,/攒钱/);
 row.gold=700;
 assert.equal(get().after,0);
 row.items=[];
 assert.match(get().title,/路线目标.*黑皇杖/);
 assert(!get().id);
 row.shopOpen=false;
 assert.equal(get(),null);
 const unknown=await parseMarket(hero,{open:true,slots:expected.slots,gold:['?'],hudGold:['１，５３８'],offers:[
    {id:'item_gloves',kind:'part',price:['?']}]});
 assert.equal(unknown.gold,1538);
 assert.equal(unknown.items[0].price,undefined);
 const route={gear:[{id:'item_mjollnir',name:'雷神之锤'}],terms:[]};
 const piece=()=>shopAdvice(m,s,route,unknown);
 assert.equal(piece().title,'优先看加速手套');
 assert.match(piece().why,/用于合成雷神之锤/);
 assert.equal(piece().after,undefined);
 unknown.equipment=['item_maelstrom'];
 assert(!piece().id);
 const missing=await parseMarket(hero,{open:true,slots:expected.slots,gold:['0'],hudGold:['2,300']});
 assert.equal(missing.gold,0);
 const uncertain=await parseMarket(hero,{open:true,slots:[],small:true,gold:['9321'],hudGold:['932'],offers:[
   {kind:'part',title:['秘银锤'],price:['1,600']},
   {kind:'part',title:['恶魔刀锋'],id:'item_gloves',price:['450']},
   {kind:'sale',title:['圣化护服'],price:['1,950'],check:['1,050']},
   {kind:'sale',hint:'item_dagon_4',price:['5,920'],check:['5920'],discount:['-20%折扣']},
   {kind:'sale',hint:'item_dagon_4',price:['5,920'],check:['5920']},
   {kind:'part',title:['已拥有'],price:['250']}
 ]});
 assert.equal(uncertain.gold,undefined);
 assert.deepEqual(uncertain.items.map(o=>[o.id,o.price]),[['item_mithril_hammer',1600],['item_consecrated_wraps',undefined],['item_dagon_5',5920]]);
 const ks={...emptyRun('kez',5),round:11,owned:['se-61']},km=model(data,ks);
 const scroll=['回重新','COOLDOWN:-12%','MANACOST:-6%','天冲'];
 assert.deepEqual(identify(km,{tier:2},scroll),{id:'hs-78',tier:2});
 assert.equal(identify(km,{tier:2},[...scroll.slice(0,3),'渡鸦之纱']),null);
 const shop=await parseMarket('kez',{open:true,slots:[],gold:['1,425'],lives:1,life:['800'],offers:[
    {kind:'part',id:'item_demon_edge',price:['2,200']},
    {kind:'part',id:'item_buckler',adjusted:true,price:['675'],addon:{tier:1,target:'天隼冲击',text:['天华冲击','持续时间：+0.75']}},
    {kind:'part',id:'item_ring_of_basilius',price:['425'],curse:true},
 ]});
 const ksAdvice=shopAdvice(km,ks,planBuild(km,ks),shop);
 assert.equal(ksAdvice.id,'item_buckler');
 assert.equal(ksAdvice.after,750);
 assert.match(ksAdvice.why,/补命还差 50 金/);

 const captures=await replay();
 let confirmed=0,priced=0,expectedCount=0;
 for(const [key,value] of Object.entries(captures)){
   const [name,h]=key.split('-');
   const amounts={'054033':[1538,680],'182128':[932,500],'183253':[5686,800]};
   if(value.shopOpen){
     console.log(key,value.gold,value.lifeCost,value.items.map(o=>o.name+' '+o.price+(o.curse?'!':'')+(o.term?' '+o.term:'')).join(' | '));
     assert.equal(value.gold,amounts[name][0],key);
     if(+h>=1080)assert.equal(value.lifeCost,amounts[name][1],key);
     else assert.equal(value.lifeCost,undefined,key);
     const prices={
       '054033':{black_king_bar:4550,mithril_hammer:1600,ogre_axe:1500,falcon_blade:1625,blades_of_attack:700,fluffy_hat:500,sobi_mask:175,dagon:3000,point_booster:1200,crown:450,wizard_hat:250,power_treads:1038,gloves:700,belt_of_strength:338,aghanims_shard:1050,consecrated_wraps:1950},
       '182128':{maelstrom:2950,mithril_hammer:1600,gloves:450,kaya:2160,staff_of_wizardry:1250,robe:360,arcane_boots:1250,ring_of_basilius:425,wizard_hat:500,falcon_blade:900},
       '183253':{force_staff:2145,staff_of_wizardry:1000,fluffy_hat:195,wind_waker:4200,mystic_staff:2800,vampire_fangs:1850,lifesteal:900,voodoo_mask:650,yasha:2500,blade_of_alacrity:1250,boots_of_elves:700,blink:1755},
     };
     const equipment=value.items.filter(o=>o.id.startsWith('item_'));
     const actual=new Map(equipment.map(o=>[o.id.slice(5),o.price]));
     assert.equal(actual.size,equipment.length,key);
     for(const [id,v] of actual)if(v!==undefined)assert.equal(v,prices[name][id],key+' '+id);
     for(const [id,price] of Object.entries(prices[name])){
       expectedCount++;
       if(actual.get(id)===price)priced++;
       else if(+h>=1080||['mithril_hammer','staff_of_wizardry'].includes(id))assert.fail(key+' missing '+id);
     }
     assert.equal(value.corner,amounts[name][0],key+' HUD balance');
     const [diff,round,owned]={'054033':[5,3,['se-4']],'182128':[1,2,['se-40']],'183253':[5,14,['se-25','se-58']]}[name];
     const state={...emptyRun(heroByFrame[name],diff),round,owned,items:value.equipment};
     if(round===14)state.gear=['神杖','魔晶'];
     const reference=model(data,state),build=planBuild(reference,state);
     const advice=shopAdvice(reference,state,build,value);
     assert(value.items.includes(advice.item)&&!advice.item.curse&&!value.equipment.includes(advice.id),key);
     assert(advice.title.includes(advice.item.name),key);
     assert.doesNotMatch(advice.title,/补命|核对|确认金币|留金币/);
     if(name==='182128')assert.equal(advice.after,482);
     if(advice.price!==undefined)assert.equal(advice.after,value.gold-advice.price);
     else assert.equal(advice.after,undefined);
     const partial=shopAdvice(reference,state,build,{...value,lives:1,gold:undefined,lifeCost:undefined});
     assert(partial.item&&partial.title.includes(partial.item.name)&&partial.after===undefined,key);
     confirmed++;
     if(+h>=1080){
       assert(value.items.filter(x=>x.price).length>=8,key);
       if(name==='054033'){
        assert(value.items.some(o=>o.id==='item_aghanims_shard'&&o.price===1050),key);
        assert(value.items.some(o=>o.id==='item_ogre_axe'&&o.price===1500&&o.curse),key);
        assert(value.items.some(o=>o.id==='item_black_king_bar'&&o.price===4550),key);
       }
       if(name==='182128')assert(value.items.some(o=>o.id==='item_robe'&&o.price===360),key);
       if(name==='183253')assert(value.items.some(o=>o.id==='item_blink'&&o.price===1755),key);
     }
     assert(!('sockets' in value));
   }else if(name==='found_04'&&+h>=1079){
     assert.equal(value.socketSlot,3);
     assert.deepEqual(value.sockets,[]);
     assert.deepEqual(value.socketNotes,['远古 · 物品基础属性 +157%','罕见 · 物品基础属性 +63%','稀有 · 强化增幅 +25%']);
   }
 }
 assert.equal(confirmed,12);
 assert(priced>=148);
 console.log('PASS:',priced+'/'+expectedCount,'reference equipment prices and all mirrored/corner balances');
 console.log('PASS: 12/12 shelf recommendations plus 12/12 missing-balance cases, HUD gold, remaining budget, shop targets, socket and inventory tests.');
}
validate().catch(e=>{console.error(e);process.exitCode=1});
