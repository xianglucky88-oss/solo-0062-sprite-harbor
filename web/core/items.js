import { assetKey } from './keys.js';
// 资产仅含编码句柄与裁边元数据；装箱全程不接触像素缓冲。
export function atlasItems(assets,{size,bleed}) {
  if(!assets.length||assets.length>32) throw new Error('请提供 1 到 32 张素材。');
  const seen=new Set();
  return assets.map(asset=>{
    const key=assetKey(asset.name);
    if(seen.has(key)) throw new Error(`素材名重复：${key}`);
    seen.add(key);
    const {empty,rect}=asset;
    const w=rect.w+2*bleed, h=rect.h+2*bleed;
    if(w>size||h>size) throw new Error(`${key} 裁切并外扩后超出图集边长。`);
    return { name:asset.name, source:asset.source, width:asset.width, height:asset.height, key, empty, rect, w, h };
  });
}
