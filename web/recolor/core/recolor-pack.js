import { trimIndexed } from './indexed-asset.js';
import { buildPalette } from './palette-table.js';
import { packingOrder } from '../../core/order.js';
import { place } from '../../core/place.js';
import { frameFor } from '../../core/frame.js';
export function packRecolor(assets,{size,bleed}) {
  if(!assets.length||assets.length>32) throw new Error('请提供 1 到 32 张换装素材。');
  const seen=new Set();
  const trimmed=assets.map(asset=>{
    if(seen.has(asset.key)) throw new Error(`素材名重复：${asset.key}`);
    seen.add(asset.key);
    const item=trimIndexed(asset), w=item.rect.w+2*bleed, h=item.rect.h+2*bleed;
    if(w>size||h>size) throw new Error(`${asset.key} 裁切并外扩后超出图集边长。`);
    return {...item,key:asset.key,w,h};
  });
  const {palette,mapped}=buildPalette(trimmed);
  const pages=[];
  const entries=packingOrder(mapped).map(item=>{
    const {page,slot}=place(pages,item,size);
    return {...item,page,slot,frame:frameFor(slot,bleed)};
  });
  return {size,bleed,palette,pages:pages.length,entries};
}
