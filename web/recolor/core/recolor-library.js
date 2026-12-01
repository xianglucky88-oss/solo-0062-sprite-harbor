import { decodeIndexedPng } from './indexed-png-decode.js';
async function readBytes(source) {
  if(source instanceof Uint8Array) return source;
  if(source instanceof ArrayBuffer) return new Uint8Array(source);
  if(typeof source==='string'||source instanceof URL) return new Uint8Array(await (await fetch(source)).arrayBuffer());
  if(typeof source.arrayBuffer==='function') return new Uint8Array(await source.arrayBuffer());
  throw new Error('无法读取图集 PNG，请提供路径、Blob 或字节数组。');
}
export async function loadRecolorAtlas(manifest,pngs) {
  if(!manifest||manifest.kind!=='indexed-recolor'||manifest.version!==2) throw new Error('定位 JSON 不是索引换装格式（version 2）。');
  if(!Array.isArray(pngs)||pngs.length!==manifest.pages.length) throw new Error('图集 PNG 页数与定位 JSON 不一致。');
  const pages=[];
  for(let page=0;page<pngs.length;page++) {
    const decoded=await decodeIndexedPng(await readBytes(pngs[page]));
    if(decoded.width!==manifest.size||decoded.height!==manifest.size) throw new Error(`第 ${page+1} 页尺寸与定位 JSON 不一致。`);
    pages.push({...decoded,working:decoded.palette.map(color=>[...color])});
  }
  const sprites=new Map();
  for(const sprite of manifest.sprites) {
    if(sprite.page<0||sprite.page>=pages.length) throw new Error(`精灵 ${sprite.key} 的页码越界。`);
    const rules=(sprite.colors??[]).map(({index,default:fallback})=>{
      if(!Number.isInteger(index)||index<0||index>=pages[sprite.page].palette.length) throw new Error(`精灵 ${sprite.key} 的换色索引越界。`);
      return {index,alpha:pages[sprite.page].palette[index][3],default:[...fallback]};
    });
    sprites.set(sprite.key,{...sprite,rules});
  }
  return {pages,sprites,has:key=>sprites.has(key),keys:()=>[...sprites.keys()],restore,restoreAll,recolor,defaults};
  function locate(key) {
    const sprite=sprites.get(key);
    if(!sprite) throw new Error(`未知精灵：${key}`);
    return {sprite,page:pages[sprite.page]};
  }
  function compose({indices,working},{frame,trim},source) {
    const data=new Uint8ClampedArray(source.w*source.h*4);
    for(let y=0;y<frame.h;y++) for(let x=0;x<frame.w;x++) {
      const color=working[indices[(frame.y+y)*manifest.size+frame.x+x]];
      const offset=((trim.y+y)*source.w+trim.x+x)*4;
      data.set(color,offset);
    }
    return {width:source.w,height:source.h,data};
  }
  function restore(key) {
    const {sprite,page}=locate(key);
    for(const rule of sprite.rules) page.working[rule.index]=[...rule.default];
    return compose(page,sprite,sprite.source);
  }
  function restoreAll() {
    for(const sprite of sprites.values()) for(const rule of sprite.rules) pages[sprite.page].working[rule.index]=[...rule.default];
  }
  function recolor(key,rgb) {
    const {sprite,page}=locate(key);
    if(!rgb||!Number.isInteger(rgb[0])||!Number.isInteger(rgb[1])||!Number.isInteger(rgb[2])||rgb.some(channel=>channel<0||channel>255)) throw new Error(`精灵 ${key} 的目标 RGB 必须是 0-255 的三通道整数。`);
    for(const rule of sprite.rules) page.working[rule.index]=[rgb[0],rgb[1],rgb[2],rule.alpha];
    return compose(page,sprite,sprite.source);
  }
  function defaults(key) {
    const {sprite}=locate(key);
    return sprite.rules.map(rule=>({index:rule.index,rgb:[...rule.default.slice(0,3)],alpha:rule.alpha}));
  }
}
