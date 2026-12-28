'use strict';
function decode64(s){
  if(Uint8Array.fromBase64)return Uint8Array.fromBase64(s);
  const binary=atob(s),bytes=new Uint8Array(binary.length);
  for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
  return bytes;
}
let network,chars;
async function loadReader(){
  const wasm=decode64('@@WASM@@');
  const binary=decode64('@@REC@@');
  const url=URL.createObjectURL(new Blob([wasm],{type:'application/wasm'}));
  ort.env.wasm.numThreads=1;
  ort.env.wasm.wasmPaths={'ort-wasm-simd.wasm':url};
  chars=['',...new TextDecoder().decode(binary.subarray(@@DICT@@)).split('\n'),' '];
  try{
    network=await ort.InferenceSession.create(binary,{executionProviders:['wasm']});
  }finally{URL.revokeObjectURL(url)}
}
const width=300;
function splitRows(input,maxRows){
  const height=input.length/width;
  const boxes=[];
  let last=-3;
  for(let y=0;y<height;y++){
    let x0=width,x1=0,n=0;
    for(let x=13;x<width-13;x++){
      if(input[y*width+x]>=106){n++;x0=Math.min(x0,x);x1=x}
    }
    if(n<3)continue;
    if(y-last>2)boxes.push({x0,x1,y0:y,y1:y});
    const b=boxes.at(-1);
    b.x0=Math.min(b.x0,x0);b.x1=Math.max(b.x1,x1);b.y1=y;
    last=y;
  }
  return boxes.filter(b=>b.y1-b.y0>=6&&b.y1-b.y0<=28&&b.x1-b.x0>=12)
    .slice(0,maxRows).map(b=>({input,x:b.x0-4,y:b.y0-4,w:b.x1-b.x0+9,h:b.y1-b.y0+9}));
}
async function readLines(rows){
  if(!rows.length)return [];
  const height=48;
  const widths=rows.map(b=>Math.min(640,Math.ceil(b.w*height/b.h)));
  const stride=Math.ceil(Math.max(...widths)/8)*8;
  const plane=stride*height;
  const data=new Float32Array(plane*3*rows.length);
  for(const [k,b] of rows.entries()){
    const rowWidth=widths[k],base=k*3*plane;
    for(let y=0;y<height;y++){
      const sy=b.y+Math.floor((y+.5)*b.h/height);
      for(let x=0;x<rowWidth;x++){
        const sx=b.x+Math.floor((x+.5)*b.w/rowWidth);
        const val=b.input[sy*width+sx]??0;
        const normalized=Math.min(1,Math.max(-1,(110-val)/80));
        const n=base+y*stride+x;
        data[n]=data[n+plane]=data[n+2*plane]=normalized;
      }
    }
  }
  const input=new ort.Tensor('float32',data,[rows.length,3,height,stride]);
  const result=await network.run({[network.inputNames[0]]:input});
  const out=result[network.outputNames[0]];
  const [,time,classes]=out.dims;
  if(classes!==chars.length)throw Error('OCR 字符表不匹配 '+classes+' / '+chars.length);
  return rows.map((_,k)=>{
    let previous=-1,line='';
    for(let t=0;t<time;t++){
      const base=(k*time+t)*classes;
      let best=0;
      for(let i=1;i<classes;i++)if(out.data[base+i]>out.data[base+best])best=i;
      if(best && best!==previous && out.data[base+best]>.38)line+=chars[best];
      previous=best;
    }
    return line.replace(/\s/g,'');
  });
}
const ready=loadReader().then(()=>postMessage({ready:true})).catch(e=>postMessage({error:String(e)}));
onmessage=async({data:{id,strips}})=>{
  try{
    await ready;
    if(!network)throw Error('强化文字识别未启动');
    const groups=strips.map(s=>s?splitRows(decode64(s),4):[]);
    const tasks=groups.flatMap((group,index)=>group.map((box,line)=>({box,index,line})));
    tasks.sort((a,b)=>a.box.w/a.box.h-b.box.w/b.box.h);
    const values=groups.map(()=>[]);
    for(let i=0;i<tasks.length;i+=3){
      const batch=tasks.slice(i,i+3);
      const lines=await readLines(batch.map(t=>t.box));
      batch.forEach((task,k)=>values[task.index][task.line]=lines[k]);
    }
    postMessage({id,values});
  }catch(e){postMessage({id,error:String(e)})}
};
