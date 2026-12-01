// 测试辅助：确定性生成 RGBA 像素、装箱资产，以及带内存记账的假解码器。
export function mulberry32(seed) {
  let a=seed>>>0;
  return function random() {
    a|=0; a=(a+0x6D2B79F5)|0;
    let t=Math.imul(a^(a>>>15),1|a);
    t=(t+Math.imul(t^(t>>>7),61|t))^t;
    return ((t^(t>>>14))>>>0)/4294967296;
  };
}

// 生成带各类透明情况的 RGBA 图：半透明边、全透像素；fullyTransparent=true 时整图 alpha=0。
export function makeImage(name,width,height,seed,{fullyTransparent=false}={}) {
  const random=mulberry32(seed);
  const data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
    const i=(y*width+x)*4;
    data[i]=Math.floor(random()*256);
    data[i+1]=Math.floor(random()*256);
    data[i+2]=Math.floor(random()*256);
    if(fullyTransparent) { data[i+3]=0; continue; }
    const edge=x===0||y===0||x===width-1||y===height-1;
    data[i+3]=edge?1+Math.floor(random()*128):128+Math.floor(random()*128); // 边永远半透明
  }
  return { name,width,height,data };
}

export function makeBatch(count,{size=1024,transparentEvery=7}={}) {
  const assets=[];
  for(let i=0;i<count;i++) {
    const image=makeImage(`sprite-${String(i).padStart(2,'0')}.png`,size,size,1000+i,
      { fullyTransparent:i%transparentEvery===transparentEvery-1 });
    assets.push({ image, source:{name:image.name,token:i}, width:size, height:size });
  }
  return assets;
}

// 复用真实 trim 产出与生产一致的资产元数据（生产里在导入阶段完成）。
export async function buildAssets(batch,{trim}) {
  return batch.map(({image,source,width,height})=>{
    const {empty,rect}=trim(image);
    return { name:image.name, source, width, height, empty, rect };
  });
}

// 假解码：按 token 找回像素；返回的 image 与真实 decodeImage 一样向预算记账并带 dispose。
export function makeFakeDecode(batch,{acquire,release},delayTicks=0) {
  const byToken=new Map(batch.map(item=>[item.source.token,item]));
  let active=0, maxActive=0;
  const decode=async(source)=>{
    const item=byToken.get(source.token);
    if(!item) throw new Error(`未知编码源：${source.name}`);
    for(let i=0;i<delayTicks;i++) await Promise.resolve();
    const bytes=acquire(item.image.data.byteLength);
    active++; maxActive=Math.max(maxActive,active);
    return { name:source.name, width:item.image.width, height:item.image.height, data:item.image.data,
      dispose(){ if(this.data){ release(bytes); this.data=null; active--; } } };
  };
  decode.stats=()=>({active,maxActive});
  return decode;
}

export function makeFakeEncode() {
  const calls=[];
  const encodePng=async image=>{
    // 成品是已编码字节，不占像素预算；拷贝快照以便断言下载到的是哪一页的像素。
    const blob={ size:image.data.byteLength, width:image.width, height:image.height, data:image.data.slice() };
    calls.push(blob);
    return blob;
  };
  return { encodePng, calls };
}

export function makeSaveRecorder() {
  const saved=[];
  return { saveBlob:(blob,name)=>saved.push({blob,name}), saved };
}

export function byteEqual(a,b) {
  if(a.length!==b.length) return false;
  for(let i=0;i<a.length;i++) if(a[i]!==b[i]) return false;
  return true;
}
