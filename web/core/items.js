import { trim } from './trim.js';
import { assetKey } from './keys.js';
import { colorizeEdges } from './edge-color.js';
export function atlasItems(assets,{size,bleed,edgeMode}) {
  if(!assets.length||assets.length>32) throw new Error('请提供 1 到 32 张素材。');
  const seen=new Set();
  return assets.map(asset=>{
    const key=assetKey(asset.name);
    if(seen.has(key)) throw new Error(`素材名重复：${key}`);
    seen.add(key);
    const item=trim(asset), w=item.rect.w+2*bleed, h=item.rect.h+2*bleed;
    if(w>size||h>size) throw new Error(`${key} 裁切并外扩后超出图集边长。`);
    // 透明边着色：把可取样的颜色预先铺进精灵自身的透明像素（含紧贴轮廓的透明带与内部窄缝）。
    // 全透明精灵没有可借颜色，跳过。
    const paint=edgeMode==='bleed'&&!item.empty ? {...item,image:colorizeEdges(asset,item.rect,bleed)} : item;
    return { ...paint,key,w,h };
  });
}
