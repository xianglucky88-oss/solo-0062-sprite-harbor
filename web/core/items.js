import { trim } from './trim.js';
import { assetKey } from './keys.js';
import { collisionMask, defaultThreshold } from './collision.js';
export function atlasItems(assets,{size,bleed,threshold=defaultThreshold}) {
  if(!assets.length||assets.length>32) throw new Error('请提供 1 到 32 张素材。');
  const seen=new Set();
  return assets.map(asset=>{
    const key=assetKey(asset.name);
    if(seen.has(key)) throw new Error(`素材名重复：${key}`);
    seen.add(key);
    const item=trim(asset), w=item.rect.w+2*bleed, h=item.rect.h+2*bleed;
    if(w>size||h>size) throw new Error(`${key} 裁切并外扩后超出图集边长。`);
    return { ...item,key,w,h,collision:collisionMask(asset,threshold) };
  });
}
