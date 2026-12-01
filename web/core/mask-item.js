import { validatePixels } from './validate-pixels.js';
import { assetKey } from './keys.js';
import { intensityOf } from './mask-intensity.js';
import { intensityBounds } from './mask-bounds.js';
export function maskItems(assets,{size,bleed}) {
  if(!assets.length||assets.length>32) throw new Error('请提供 1 到 32 张素材。');
  const seen=new Set();
  return assets.map(asset=>{
    const key=assetKey(asset.name);
    if(seen.has(key)) throw new Error(`素材名重复：${key}`);
    seen.add(key);
    const mode=asset.mode??'gray';
    if(mode!=='gray'&&mode!=='alpha') throw new Error(`${key} 的强度来源必须是灰度或透明度。`);
    validatePixels(asset);
    const intensity=intensityOf(asset,mode);
    const bounds=intensityBounds(intensity,asset.width,asset.height);
    const rect=bounds??{x:0,y:0,w:1,h:1}, w=rect.w+2*bleed, h=rect.h+2*bleed;
    if(w>size||h>size) throw new Error(`${key} 裁切并外扩后超出图集边长。`);
    return { key,mode,empty:!bounds,source:{w:asset.width,h:asset.height},trim:rect,intensity,w,h };
  });
}
