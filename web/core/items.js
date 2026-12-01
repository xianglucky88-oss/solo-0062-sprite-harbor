import { trim } from './trim.js';
import { assetKey } from './keys.js';
import { glyphItem } from './sdf/sdf-item.js';

// 普通图标沿用透明裁边；登记为字形的素材保留原画布，两者可混排在同一图集页。
export function atlasItems(assets,{size,bleed}) {
  if(!assets.length||assets.length>32) throw new Error('请提供 1 到 32 张素材。');
  const seen=new Set();
  return assets.map(asset=>{
    const key=assetKey(asset.name);
    if(seen.has(key)) throw new Error(`素材名重复：${key}`);
    seen.add(key);
    const item=asset.kind==='glyph'
      ? glyphItem(asset,key,bleed)
      : (()=>{ const trimmed=trim(asset); return {kind:'icon',...trimmed,key,w:trimmed.rect.w+2*bleed,h:trimmed.rect.h+2*bleed}; })();
    if(item.w>size||item.h>size) throw new Error(`${key} 裁切并外扩后超出图集边长。`);
    return item;
  });
}
