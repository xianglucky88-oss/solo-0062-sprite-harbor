// 测试辅助：构造内存素材、运行装箱、读取表面像素，全部不依赖浏览器。
import { pack } from '../web/core/pack.js';
import { manifest } from '../web/core/manifest.js';
import { encodePng } from '../web/core/png-encode.js';
import { validateOldManifest } from '../web/core/old-manifest.js';

export function solidAsset(name,w,h,[r,g,b],alpha=255) {
  const data=new Uint8ClampedArray(w*h*4);
  for(let i=0;i<w*h;i++) data.set([r,g,b,alpha],i*4);
  return {name,width:w,height:h,data};
}

// 带透明边的素材：实际不透明内容位于 (padX,padY) 起的 innerW×innerH。
export function paddedAsset(name,outerW,outerH,innerW,innerH,padX,padY,color) {
  const data=new Uint8ClampedArray(outerW*outerH*4);
  for(let y=0;y<innerH;y++) for(let x=0;x<innerW;x++) {
    const index=((padY+y)*outerW+(padX+x))*4;
    data.set([...color,255],index);
  }
  return {name,width:outerW,height:outerH,data};
}

export function runPack(assets,size,bleed) {
  return pack(assets,{size,bleed});
}

export function toOldPackage(result) {
  const old=validateOldManifest(JSON.stringify(manifest(result)));
  return { old,pages:result.surfaces.map(surface=>({width:surface.width,height:surface.height,data:new Uint8ClampedArray(surface.data)})) };
}

export function findEntry(entries,key) {
  const entry=entries.find(e=>e.key===key);
  if(!entry) throw new Error(`定位表缺少素材 ${key}`);
  return entry;
}

export function alphaAt(surface,x,y) { return surface.data[(y*surface.width+x)*4+3]; }

export function regionAllTransparent(surface,rect) {
  for(let y=rect.y;y<rect.y+rect.h;y++) for(let x=rect.x;x<rect.x+rect.w;x++)
    if(alphaAt(surface,x)!==0) return false;
  return true;
}

export function regionAllOpaque(surface,rect) {
  for(let y=rect.y;y<rect.y+rect.h;y++) for(let x=rect.x;x<rect.x+rect.w;x++)
    if(alphaAt(surface,x)!==255) return false;
  return true;
}

export function surfacesEqual(a,b) {
  if(a.width!==b.width||a.height!==b.height) return false;
  for(let i=0;i<a.data.length;i++) if(a.data[i]!==b.data[i]) return false;
  return true;
}

export async function pngBytes(surface) { return encodePng(surface); }

export function decodedManifest(result) { return manifest(result); }

// 手工构造确定性旧包：按给定槽位摆放不透明实心块，裁框/原画布与槽位等大（零透明边）。
// slots: [{key,page,x,y,w,h,color}]
export function customOldPackage(size,bleed,slots,pageCount) {
  const surfaces=Array.from({length:pageCount},()=>({width:size,height:size,data:new Uint8ClampedArray(size*size*4)}));
  const sprites=slots.map(({key,page,x,y,w,h,color})=>{
    const surface=surfaces[page];
    for(let yy=y;yy<y+h;yy++) for(let xx=x;xx<x+w;xx++) surface.data.set([...color,255],(yy*size+xx)*4);
    const frame={x:x+bleed,y:y+bleed,w:w-2*bleed,h:h-2*bleed};
    return { key,page,frame,source:{w:frame.w,h:frame.h},trim:{x:0,y:0,w:frame.w,h:frame.h},empty:false };
  });
  const raw={version:1,size,bleed,pages:Array.from({length:pageCount},(_,i)=>`sprites-${String(i+1).padStart(2,'0')}.png`),sprites};
  return { old:validateOldManifest(JSON.stringify(raw)),pages:surfaces };
}

// 从自定义旧包的存活槽位生成同尺寸实心新素材。
export function survivorAssets(slots,deletedKeys) {
  return slots.filter(s=>!deletedKeys.includes(s.key))
    .map(s=>solidAsset(`${s.key}.png`,s.w,s.h,s.color));
}
