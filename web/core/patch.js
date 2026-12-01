import { trim } from './trim.js';
import { assetKey } from './keys.js';
import { packingOrder } from './order.js';
import { occupy } from './shelf.js';
import { frameFor } from './frame.js';
import { bestFit, reconstructFree, removeRect } from './geometry.js';
import { cropRegion, samePixels } from './pixels.js';

function sameRect(a,b) {
  return !!a&&!!b&&a.x===b.x&&a.y===b.y&&a.w===b.w&&a.h===b.h;
}

// 跨页最紧适配候选比较：面积小者优先，再按宽、高、页号、y、x 确定性决胜。
function tighterChoice(candidate,current) {
  if(!current) return true;
  const ca=candidate.rect.w*candidate.rect.h, cu=current.rect.w*current.rect.h;
  if(ca!==cu) return ca<cu;
  if(candidate.rect.w!==current.rect.w) return candidate.rect.w<current.rect.w;
  if(candidate.rect.h!==current.rect.h) return candidate.rect.h<current.rect.h;
  if(candidate.page!==current.page) return candidate.page<current.page;
  if(candidate.rect.y!==current.rect.y) return candidate.rect.y<current.rect.y;
  return candidate.rect.x<current.rect.x;
}

// 在独立表面上按槽位（含外扩）渲染单个素材，返回该槽的像素，用于与旧成品整槽逐像素比对。
function renderedSlotPixels(item,slot,frame,size) {
  const surface={width:size,height:size,data:new Uint8ClampedArray(size*size*4)};
  paintEntry(surface,{image:item.image,rect:item.rect,slot,frame,empty:item.empty});
  return cropRegion(surface,slot);
}

/**
 * 基于上一版成品生成补版。
 * oldManifest: validateOldManifest 的产物；oldPages: 与旧页同名顺序一致的 {name,width,height,data}。
 * assets: 本次完整素材。返回与 pack() 同构并附带增量信息的结果。
 */
export function patch(oldManifest,oldPages,assets) {
  const {size,bleed,pages:oldPageNames,sprites:oldSprites}=oldManifest;
  if(!Array.isArray(oldPages)||oldPages.length!==oldPageNames.length) throw new Error('旧页与定位表页数不一致，已拒绝本次更新。');
  oldPages.forEach((page,index)=>{
    if(!page||page.width!==size||page.height!==size||!page.data||page.data.length!==size*size*4)
      throw new Error(`旧页 ${oldPageNames[index]} 像素或尺寸无效，已拒绝本次更新。`);
  });
  if(!assets.length||assets.length>32) throw new Error('请提供 1 到 32 张素材。');

  // 本次素材按现有素材名规则取键、去重、裁切。
  const seen=new Set();
  const newItems=assets.map(asset=>{
    const key=assetKey(asset.name);
    if(seen.has(key)) throw new Error(`素材名重复：${key}`);
    seen.add(key);
    const item=trim(asset);
    const w=item.rect.w+2*bleed, h=item.rect.h+2*bleed;
    if(w>size||h>size) throw new Error(`${key} 裁切并外扩后超出图集边长。`);
    return { ...item,key,w,h };
  });
  const oldByKey=new Map(oldSprites.map(sprite=>[sprite.key,sprite]));
  const entries=[];
  const queue=[];
  const staySlots=Array.from({length:oldPageNames.length},()=>[]);
  const reclaimedSlots=Array.from({length:oldPageNames.length},()=>[]);

  // 第一遍分类：几何一致的同名图留槽（A 原样 / B 换像素），其余迁位或新增；删除项不入表。
  for(const item of newItems) {
    const old=oldByKey.get(item.key);
    if(!old) { queue.push({item,reason:'new'}); continue; }
    const geometrySame=sameRect(old.trim,item.rect)
      &&old.source.w===item.image.width&&old.source.h===item.image.height;
    if(!geometrySame) {
      // 裁后宽高或原画布偏移变化：整个旧槽连同外扩一起回收。
      reclaimedSlots[old.page].push(old.slot);
      queue.push({item,reason:'move',old});
      continue;
    }
    // 几何一致，留在原页原框，沿用原画布偏移。
    const slot={...old.slot};
    const frame={...old.frame};
    // A：用新素材按该槽完整重绘（含外扩边缘拉伸）后，与旧成品整槽逐像素一致；否则 B 留槽换像素。
    const stay=item.empty||samePixels(renderedSlotPixels(item,slot,frame,size),cropRegion(oldPages[old.page],slot))?'A':'B';
    staySlots[old.page].push(slot);
    entries.push({ key:item.key,image:item.image,rect:item.rect,page:old.page,slot,frame,empty:item.empty,stay });
  }

  // 被删除素材的旧槽整体回收（含外扩），其名字不会进入新版定位表。
  const newKeys=new Set(newItems.map(item=>item.key));
  for(const old of oldSprites) if(!newKeys.has(old.key)) reclaimedSlots[old.page].push(old.slot);

  // 仅以确定留槽的占用重建自由空间：迁位替换图与删除素材的旧槽（含外扩）天然回收为透明空位。
  const free=Array.from({length:oldPageNames.length},(_,page)=>reconstructFree(size,staySlots[page]));

  // 迁位替换图与新增图同批竞争旧页空位；迁位图先安排（它们腾自旧页、需回旧页体系），
  // 新增图随后。两阶段都用最紧适配，全部旧页都放不下时才在末尾追加新页。
  const movedItems=packingOrder(queue.filter(q=>q.reason==='move').map(q=>q.item));
  const newAddItems=packingOrder(queue.filter(q=>q.reason==='new').map(q=>q.item));
  const newPageShelves=[];
  const placed=[];
  function placeInOldPages(item) {
    let chosen=null;
    for(let page=0;page<oldPageNames.length;page++) {
      const rect=bestFit(free[page],item.w,item.h);
      if(rect&&tighterChoice({rect,page},chosen)) chosen={rect,page};
    }
    if(!chosen) return false;
    const {page,rect}=chosen;
    const slot={x:rect.x,y:rect.y,w:item.w,h:item.h};
    free[page]=removeRect(free[page],slot);
    placed.push({item,page,slot,frame:frameFor(slot,bleed)});
    return true;
  }
  function placeInNewPages(item) {
    let page=oldPageNames.length, slot=null;
    for(let index=0;index<newPageShelves.length;index++) {
      const rect=occupy(newPageShelves[index],item,size);
      if(rect) { page=oldPageNames.length+index; slot=rect; break; }
    }
    if(!slot) {
      const shelf={shelves:[],used:0}; newPageShelves.push(shelf);
      page=oldPageNames.length+newPageShelves.length-1;
      slot=occupy(shelf,item,size);
    }
    placed.push({item,page,slot,frame:frameFor(slot,bleed)});
  }
  for(const item of movedItems) if(!placeInOldPages(item)) placeInNewPages(item);
  for(const item of newAddItems) if(!placeInOldPages(item)) placeInNewPages(item);
  for(const {item,page,slot,frame} of placed)
    entries.push({ key:item.key,image:item.image,rect:item.rect,page,slot,frame,empty:item.empty,stay:false });

  // 新版页清单：旧页名与顺序原样保留，新增页按现有命名规则接续追加。
  const totalPages=oldPageNames.length+newPageShelves.length;
  const pageNames=Array.from({length:totalPages},(_,index)=>oldPageNames[index]??`sprites-${String(index+1).padStart(2,'0')}.png`);

  // 逐页重绘为完整产物。先把回收旧槽（含外扩）整体擦成全透明，留槽 A/B 沿用旧页像素；
  // 其余槽位用新素材重画，已回收但未被重新占用的区域因此保持完全透明。
  const surfaces=Array.from({length:totalPages},(_,index)=>index<oldPageNames.length
    ? {width:size,height:size,data:new Uint8ClampedArray(oldPages[index].data)}
    : {width:size,height:size,data:new Uint8ClampedArray(size*size*4)});
  for(let page=0;page<oldPageNames.length;page++) {
    for(const slot of reclaimedSlots[page]) clearRect(surfaces[page],slot);
  }
  for(const entry of entries) {
    if(entry.stay==='A') continue;
    paintEntry(surfaces[entry.page],entry);
  }

  const changedPages=[];
  for(let page=0;page<oldPageNames.length;page++) {
    if(entries.some(entry=>entry.page===page&&entry.stay!=='A')||!samePixels(surfaces[page].data,oldPages[page].data))
      changedPages.push(page);
  }

  return {
    size,bleed,
    entries:entries.map(({key,page,image,rect,slot,frame,empty,stay})=>({key,page,image,rect,slot,frame,empty,stay})),
    pages:totalPages,
    pageNames,
    oldPageCount:oldPageNames.length,
    changedPages,
    addedPages:Array.from({length:newPageShelves.length},(_,i)=>oldPageNames.length+i),
    surfaces,
  };
}

function clearRect(surface,rect) {
  for(let y=rect.y;y<rect.y+rect.h;y++) for(let x=rect.x;x<rect.x+rect.w;x++)
    surface.data.fill(0,(y*surface.width+x)*4,(y*surface.width+x)*4+4);
}

function paintEntry(target,{image,rect,slot,frame,empty}) {
  if(empty) return;
  for(let y=slot.y;y<slot.y+slot.h;y++) for(let x=slot.x;x<slot.x+slot.w;x++) {
    const dx=x-frame.x, dy=y-frame.y;
    const sx=rect.x+Math.max(0,Math.min(rect.w-1,dx));
    const sy=rect.y+Math.max(0,Math.min(rect.h-1,dy));
    const from=(sy*image.width+sx)*4, to=(y*target.width+x)*4;
    for(let channel=0;channel<4;channel++) target.data[to+channel]=image.data[from+channel];
  }
}
