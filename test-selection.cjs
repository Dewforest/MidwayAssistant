const {chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const bar=require('./sample-hud.json')['182344-2160'].bar;
(async()=>{
  const browser=await chromium.launch({channel:'chrome'});
  try{
    const page=await browser.newPage({viewport:{width:1230,height:870},locale:'zh-CN'});
    const errors=[];
    page.on('pageerror',e=>{console.error(e);errors.push(e.message)});
    await page.addInitScript(()=>{
      window.words=[];window.lessons=[];window.lines=[];
      window.mwWindow=async()=>({hotkey:true,compact:false,pinned:false});
      window.mwSpeak=async text=>words.push(text);
      window.mwDock=async(...a)=>lines.push(a);
      window.mwSkillTip=async(...a)=>{lessons.push(a);return true};
    });
    await page.goto(pathToFileURL(path.resolve('index.html')).href);
    const detect=(status,hero='')=>page.evaluate(([status,hero])=>mwDetected({status,hero,spells:3}),[status,hero]);
    const skills=(b,blocked=false)=>page.evaluate(([b,blocked])=>mwSkills(S.hero,b,blocked),[b,blocked]);
    const state=()=>page.evaluate(()=>({hero:S.hero,matched,picking,level:S.levels,up:S.levelUp,next:plan.next,tip:lessons.at(-1),words,edge:lines.at(-1),saved:JSON.parse(localStorage.getItem(storageKey))}));
    fs.mkdirSync('test-shots',{recursive:true});
    const shot=async id=>{
      await page.locator('#toast.visible').waitFor({state:'hidden'});
      await page.screenshot({path:'test-shots/'+id+'.png',animations:'disabled'});
    };
    // Each tile holds the portraits and the left detail strip. Use the real
    // bundled art, with the selected portrait dimmed as it is before lock-in.
    const tiles=await page.evaluate(async()=>{
      const heroes=Object.values(D.heroes),canvas=document.createElement('canvas');
      canvas.width=4*630;canvas.height=heroes.length*210;
      const ctx=canvas.getContext('2d'),cache=new Map();
      async function art(key){
        if(!cache.has(key)){
          const img=new Image();
          img.src=src(key);
          await img.decode();
          cache.set(key,img);
        }
        return cache.get(key);
      }
      for(const [i,hero] of heroes.entries())for(let seat=0;seat<4;seat++){
        ctx.save();ctx.translate(630*seat,210*i);
        ctx.fillStyle='#10123c';ctx.fillRect(0,0,630,210);
        for(let j=0;j<4;j++){
          ctx.filter=j===seat?'grayscale(100%) brightness(65%)':'none';
          const member=heroes[(i+j-seat+heroes.length)%heroes.length];
          ctx.drawImage(await art(member.icon),122+122.7*j,3,115,65);
        }
        ctx.filter='none';
        const spells=Object.values(hero.skills).filter(s=>s.role==='basic'||s.role==='ultimate').slice(0,4);
        for(const [j,spell] of spells.entries())ctx.drawImage(await art(spell.icon),26.25*(j+3)-10.75,94,21.5,21.5);
        ctx.fillStyle='#34c239';ctx.fillRect(16,144,318,24);
        ctx.fillStyle='#3696f1';ctx.fillRect(16,173,318,24);
        ctx.restore();
      }
      return canvas.toDataURL().split(',')[1];
    });
    fs.writeFileSync('test-shots/selection-fixture.png',Buffer.from(tiles,'base64'));
    await detect('matched','kez');
    await page.evaluate(()=>{S.levels['回音重斩']=4;S.round=11;save()});
    await detect('selecting');
    assert.equal((await state()).saved.round,11);
    assert.equal((await state()).tip,undefined);
    await page.evaluate(async()=>{
      const read=readStrips;
      try{
        readStrips=async()=>[['凯'],['凯']];
        await mwDetected({status:'picked',hero:'lina',names:['a','b']});
        if(picking||S.hero!=='kez')throw Error('accepted conflicting title');
        let finish;
        readStrips=()=>new Promise(resolve=>{finish=resolve});
        const old=mwDetected({status:'picked',hero:'lina',names:['a','b']});
        await mwDetected({status:'selecting'});
        finish([['莉娜'],['莉娜']]);
        await old;
        if(picking||S.hero!=='kez')throw Error('late OCR changed the preview');
      }finally{readStrips=read}
    });
    await detect('picked','lina');
    await detect('scanning');
    assert.equal((await state()).hero,'kez');
    assert.equal((await state()).saved.round,11);
    await detect('picked','kez');
    let s=await state();
    assert(s.picking&&!s.matched);
    assert.equal(s.saved.round,11);
    assert.deepEqual(s.level,{});
    assert.match(s.tip[1],/凯.*开局先学.*回音重斩/);
    assert.match(s.edge[2],/回音重斩/);
    await page.evaluate(()=>mwTable({hero:'kez',type:'bag',owned:['se-81']}));
    assert.deepEqual(await page.evaluate(()=>S.owned),[]);
    await shot('selected-hero');
    await detect('matched','kez');
    s=await state();
    assert(!s.picking&&s.matched==='kez'&&s.saved.round===1);
    assert.equal(s.tip[1],'');
    await detect('picked','lina');
    await detect('matched','hoodwink');
    s=await state();
    assert.equal(s.hero,'hoodwink');assert.equal(s.saved.hero,'hoodwink');
    // A busy OCR worker must not delay either point, or clear it on completion.
    await page.evaluate(()=>{sceneBusy=true});
    await skills(bar);
    assert(!(await state()).up);
    await skills(bar,true);
    assert(!(await state()).tip[1]);
    await skills(bar);
    s=await state();
    assert.match(s.tip[1],/现在学.*野地奇袭/);
    assert.match(s.tip[2],/第 2 格.*2 → 3 级/);
    assert.match(s.edge[1],/野地奇袭/);
    assert(!s.saved.levelUp&&!s.saved.upgradeable);
    await page.evaluate(()=>{sceneBusy=false;acceptScene({difficulty:1},null,false)});
    await skills(bar);
    assert((await state()).up);
    await shot('skill-prompt');
    await page.setViewportSize({width:390,height:840});
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
    const point=page.locator('.point.learnNow');
    assert.match(await point.innerText(),/野地奇袭/);
    assert(await point.evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight));
    await shot('skill-narrow');
    await skills(bar,true);
    assert.equal((await state()).tip[1],'');
    await skills(bar);
    assert.equal((await state()).words.filter(t=>t.includes('下一点，野地奇袭')).length,1);
    const learned=structuredClone(bar);
    learned[1].four=3;
    await skills(learned);await skills(learned);
    s=await state();
    assert.match(s.tip[2],/3 → 4 级/);
    assert.equal(s.words.filter(t=>t.includes('下一点，野地奇袭')).length,2);
    learned[1].four=4;delete learned[1].plus;
    await skills(learned);await skills(learned);
    s=await state();
    assert(!s.up&&s.tip[1]===''&&s.saved.levels['野地奇袭']===4);
    await detect('matched','lina');
    const spells=['龙破斩','光击阵','炽魂','神灭斩'].map((name,i)=>({name,four:0,three:0,plus:i<3}));
    await skills(spells);await skills(spells);
    assert.equal((await state()).next,'龙破斩');
    // The player chose the third slot and only the second slot is available now.
    spells[2].four=1;spells[2].plus=spells[0].plus=false;
    await skills(spells);await skills(spells);
    s=await state();
    assert.equal(s.next,'光击阵');assert.equal(s.level['炽魂'],1);
    assert.equal(s.level['龙破斩'],0);
    await detect('waiting');
    assert.equal((await state()).tip[1],'');
    await page.reload();
    assert(!(await state()).up);
    assert.deepEqual(errors,[]);
    console.log('PASS: opening pick preview, HUD correction, saved runs, live slots and ranks, OCR isolation, alternative choices, repeated points and prompt priority.');
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
