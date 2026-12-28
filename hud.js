// Labels in the small "接下来" line refer to the next playable round.
function hudRound(text){
  const s=text.normalize('NFKC').replace(/\s/g,'');
  const fight=s.match(/(?:关卡|^|:)([1-3])[-–—]([1-3])$/);
  if(fight)return {round:(Number(fight[1])-1)*5+Number(fight[2]),stage:fight[1]+'-'+fight[2]};
  const boss=s.match(/(?:第|[下來来].{0,2}:)([12])关(?::|[终終]章$)/);
  if(boss)return {round:boss[1]==='1'?4:9,stage:'第'+boss[1]+'关终章'};
  const bonus=s.match(/(?:杂.{0,2}[演表].?|表演)([12])$/);
  if(bonus)return {round:5*Number(bonus[1]),stage:'杂耍表演 '+bonus[1]};
  if(s.endsWith('大终场'))return {round:14,stage:'盛大终场'};
  if(/(?:^|:)安可$/.test(s))return {round:15,stage:'安可'};
  if(/(?:法师之巅|第16关)$/.test(s))return {round:16,stage:'法师之巅'};
}
function hudRanks(skills,bar,slots={}){
  const main=n=>skills[n]?.role==='basic'||skills[n]?.role==='ultimate';
  const layout=Object.keys(skills).filter(main);
  // A cooldown overlay can cover a spell. Use fixed positions only if two
  // independent icons confirm the normal four-slot layout and none disagree.
  const known=bar.filter(b=>main(b.name));
  const fixed=layout.length===4&&bar.length===4&&known.length>=2&&
    bar.every((b,i)=>!main(b.name)||layout[i]===b.name);
  const levels={},upgradeable=[];
  for(const [i,b] of bar.entries()){
    const name=fixed?layout[i]:b.name;
    if(!main(name)||skills[name].levels<3)continue;
    slots[name]=i+1;
    const max=skills[name].levels;
    if(max===9&&!['冰','雷','火'].includes(name))continue;
    let points=max===9?b.nine:max===3?b.three:b.four;
    // A souvenir can add a fourth pip to an ultimate.
    if(max===3&&b.four>0&&points<=0)points=b.four;
    if(Number.isInteger(points)&&points>=0&&points<=Math.max(max,4))levels[name]=points;
    if(b.plus)upgradeable.push(name);
  }
  const out={};
  if(Object.keys(levels).length)out.levels=levels;
  if(upgradeable.length){
    out.levelUp=true;
    out.upgradeable=upgradeable;
  }else if(known.length>=2&&!bar.some(b=>b.plus))out.levelUp=false;
  return out;
}

async function parseHUD(hero,raw){
  const out={};
  if(!raw||!D.heroes[hero])return out;
  if(raw.team?.length)out.teammates=raw.team.filter(n=>D.heroes[n]);
  if(raw.bar?.length)Object.assign(out,hudRanks(D.heroes[hero].skills,raw.bar));
  if(raw.gear?.length)out.gear=raw.gear;
  if(!raw.stage&&!raw.title&&!raw.digit&&!raw.result)return out;
  const [digits=[],stage=[],ending=[]]=await readStrips([raw.digit,raw.stage||raw.title,raw.result]);
  const badge=digits.filter(Boolean);
  if(badge.length===1){
    const n=badge[0].normalize('NFKC').match(/^([1-9]\d?)[.。:]?$/);
    if(n)out.difficulty=Number(n[1]);
  }
  for(const line of stage){
    const match=hudRound(line);
    if(match){Object.assign(out,match);break}
  }
  if(!out.round&&raw.small){
    const [trimmed=[]]=await readStrips([raw.small]);
    const match=trimmed.map(hudRound).find(Boolean);
    if(match)Object.assign(out,match);
  }
  if(out.round===1&&raw.stage)out.start=true;
  const results=new Set();
  for(const line of ending){
    const label=line.normalize('NFKC').replace(/[\s!。]+/g,'');
    if(/^(?:胜利|通关成功|挑战成功|VICTORY)$/i.test(label))results.add('win');
    if(/^(?:失败|战败|挑战失败|DEFEAT)$/i.test(label))results.add('loss');
  }
  if(results.size===1)out.result=[...results][0];
  return out;
}
