import { pageName } from './page-name.js';
import { contains, intersects } from './geometry.js';

const isInt=value=>Number.isInteger(value);
function rectShape(value) {
  return !!value&&isInt(value.x)&&isInt(value.y)&&isInt(value.w)&&isInt(value.h)
    &&value.w>0&&value.h>0;
}

// 校验并归一化上一版定位表。任何结构、设定或自洽性问题都显式拒绝补版。
export function validateOldManifest(raw) {
  let parsed=raw;
  if(typeof raw==='string'||raw instanceof ArrayBuffer) {
    try { parsed=JSON.parse(raw); } catch { throw new Error('旧版定位表不是有效的 JSON，已拒绝本次更新。'); }
  }
  const m=parsed;
  if(!m||typeof m!=='object') throw new Error('旧版定位表结构无效，已拒绝本次更新。');
  if(m.version!==1) throw new Error('旧版定位表版本不受支持，已拒绝本次更新。');
  if(![128,256,512,1024].includes(m.size)) throw new Error('旧版页边长不受支持，已拒绝本次更新。');
  if(!isInt(m.bleed)||m.bleed<0||m.bleed>8) throw new Error('旧版外扩像素无效，已拒绝本次更新。');
  if(!Array.isArray(m.pages)||!m.pages.length) throw new Error('旧版定位表缺少页清单，已拒绝本次更新。');
  if(!Array.isArray(m.sprites)) throw new Error('旧版定位表缺少精灵清单，已拒绝本次更新。');
  const {size,bleed}=m;
  if(m.pages.some((name,index)=>name!==pageName(index))) throw new Error('旧版页名或页序与规范不符，已拒绝本次更新。');
  const seen=new Set();
  const sprites=m.sprites.map((sprite,index)=>{
    if(!sprite||typeof sprite.key!=='string'||!sprite.key) throw new Error(`第 ${index+1} 条旧精灵缺少素材名，已拒绝本次更新。`);
    if(seen.has(sprite.key)) throw new Error(`旧版定位表素材名重复：${sprite.key}，已拒绝本次更新。`);
    seen.add(sprite.key);
    if(!isInt(sprite.page)||sprite.page<0||sprite.page>=m.pages.length) throw new Error(`旧精灵 ${sprite.key} 所在页越界，已拒绝本次更新。`);
    if(!rectShape(sprite.frame)||!rectShape(sprite.trim)) throw new Error(`旧精灵 ${sprite.key} 的裁框无效，已拒绝本次更新。`);
    if(!sprite.source||!isInt(sprite.source.w)||!isInt(sprite.source.h)||sprite.source.w<1||sprite.source.h<1)
      throw new Error(`旧精灵 ${sprite.key} 的原画布尺寸无效，已拒绝本次更新。`);
    const {frame,trim}=sprite;
    if(trim.x<0||trim.y<0||trim.x+trim.w>sprite.source.w||trim.y+trim.h>sprite.source.h)
      throw new Error(`旧精灵 ${sprite.key} 的裁框超出原画布，已拒绝本次更新。`);
    const slot={x:frame.x-bleed,y:frame.y-bleed,w:frame.w+2*bleed,h:frame.h+2*bleed};
    if(!contains({x:0,y:0,w:size,h:size},slot))
      throw new Error(`旧精灵 ${sprite.key} 的装箱槽位超出页画布，已拒绝本次更新。`);
    if(sprite.empty!==undefined&&typeof sprite.empty!=='boolean') throw new Error(`旧精灵 ${sprite.key} 的空帧标记无效，已拒绝本次更新。`);
    return { ...sprite,slot,empty:sprite.empty===true };
  });
  // 同页槽位不得重叠，否则旧包本身不自洽。
  for(let page=0;page<m.pages.length;page++) {
    const slots=sprites.filter(s=>s.page===page).map(s=>s.slot);
    for(let i=0;i<slots.length;i++) for(let j=i+1;j<slots.length;j++)
      if(intersects(slots[i],slots[j])) throw new Error('旧版定位表存在重叠槽位，已拒绝本次更新。');
  }
  return { version:1,size,bleed,pages:[...m.pages],sprites };
}

// 旧页 PNG 文件集合必须与定位表逐页同名、数量一致，否则无法核对像素。
export function checkOldPageFiles(expectedNames,files) {
  const byName=new Map(files.map(file=>[file.name,file]));
  if(byName.size!==files.length) throw new Error('旧页 PNG 存在重名文件，已拒绝本次更新。');
  const missing=expectedNames.filter(name=>!byName.has(name));
  if(missing.length) throw new Error(`旧包缺页：${missing.join('、')}，已拒绝本次更新。`);
  const extra=[...byName.keys()].filter(name=>!expectedNames.includes(name));
  if(extra.length) throw new Error(`存在定位表之外的旧页文件：${extra.join('、')}，已拒绝本次更新。`);
  return expectedNames.map(name=>byName.get(name));
}
