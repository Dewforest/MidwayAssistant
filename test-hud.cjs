// Generate sample-hud.json via TestHUDScenes with MIDWAY_EXPORT=1.
const fs = require('node:fs'), assert = require('node:assert/strict');
const {chromium} = require('playwright');
const samples = require('./sample-hud.json');
const {heroes}=require('./data.json');
const source=fs.readFileSync('hud.js','utf8');
const parser=readStrips=>new Function('D','readStrips',source+'\nreturn parseHUD')({heroes},readStrips);
async function contract(){
  const parse=parser(async rows=>rows.map(row=>row?[row]:[]));
  const cases=['关卡1-1','关卡1-2','关卡1-3','第1关：终章','杂耍表演1',
               '关卡2-1','关卡2-2','关卡2-3','第2关：终章','杂耍表演2',
               '关卡3-1','关卡3-2','关卡3-3','盛大终场','安可','法师之巅'];
  for(const [i,label] of cases.entries()){
    const out=await parse('sniper',{digit:String(i+1),stage:'接下来：'+label});
    assert.equal(out.round,i+1);
    assert.equal(out.difficulty,i+1);
    assert.equal(!!out.start,i===0);
  }
  assert.deepEqual(await parse('lina',{result:'挑战成功！'}),{result:'win'});
  assert.deepEqual(await parse('lina',{result:'失 败'}),{result:'loss'});
  assert.deepEqual(await parser(async()=>[[],[],['失败','胜利']])('lina',{result:'test'}),{});
  assert.deepEqual(await parse('lina',{result:'任务失败',stage:'关卡1-7',digit:'8?'}),{});
  assert.deepEqual(await parse('lina',{}),{});
  assert.deepEqual(await parse('unknown',{digit:'8'}),{});
  assert.deepEqual(await parse('lina',{bar:[{name:'龙破斩',four:-1}]}),{});
  const orbs=await parse('invoker',{bar:[{name:'冰',nine:9},{name:'雷',nine:6,plus:true},{name:'电磁脉冲',nine:7}]});
  assert.deepEqual(orbs,{levels:{冰:9,雷:6},levelUp:true,upgradeable:['雷']});
}
async function replay(){
  const browser=await chromium.launch({channel:'chrome'});
  try{
    const page=await browser.newPage();
    const worker=fs.readFileSync('index.html','utf8').match(/<script id="reader" type="text\/plain">([\s\S]+?)<\/script>/)[1];
    const byName={'054033':['void_spirit',5,3],'054136':['void_spirit',5,5],'054435':['void_spirit',5,10],
      '182128':['hoodwink',1,2],'182339':['hoodwink',1,9],'182344':['hoodwink',1,9],'182421':['hoodwink',1,10],
      '183253':['venomancer',5,14],'badge':['sniper',6]};
    const result=await page.evaluate(async({worker,source,samples,heroes,byName})=>{
      const url=URL.createObjectURL(new Blob([worker],{type:'text/javascript'}));
      const w=new Worker(url);
      URL.revokeObjectURL(url);
      const event=()=>new Promise((resolve,reject)=>{
        w.onmessage=e=>e.data.error?reject(Error(e.data.error)):resolve(e.data);
        w.onerror=e=>reject(Error(e.message));
      });
      await event();
      const read=async strips=>{
        const next=event();
        w.postMessage({id:1,strips});
        return (await next).values;
      };
      const parse=new Function('D','readStrips',source+'\nreturn parseHUD')({heroes},read);
      const result={};
      for(const [key,raw] of Object.entries(samples)){
        const hero=byName[key.split('-')[0]][0];
        result[key]=await parse(hero,raw);
      }
      w.terminate();
      return result;
    },{worker,source,samples,heroes,byName});
    let difficulties=0,stages=0;
    for(const [key,out] of Object.entries(result)){
      const [id,size]=key.split('-'),[hero,difficulty,round]=byName[id];
      if(id==='badge'){assert.deepEqual(out,{difficulty:6});continue}
      const native=+size>1080;
      if(out.difficulty||native){assert.equal(out.difficulty,difficulty,key);difficulties++}
      if(out.round||native){assert.equal(out.round,round,key);stages++}
      assert.equal(Object.keys(out.levels).length,4,key);
      assert(out.teammates.length>=2,key);
      assert.equal(out.levelUp,['182339','182344'].includes(id),key);
      if(out.levelUp)assert.deepEqual(out.upgradeable,['野地奇袭']);
      assert.equal(out.levels[Object.keys(heroes[hero].skills)[3]],samples[key].bar[3].three);
      assert(!out.result&&!out.start);
    }
    console.log('PASS: 8 real HUDs × 4 layouts. Confirmed difficulty',difficulties,'round',stages,'of 32. Also tested N6 badge, +/gear, 16 labels and terminal text.');
  }finally{await browser.close()}
}
contract().then(replay).catch(e=>{console.error(e);process.exitCode=1});
