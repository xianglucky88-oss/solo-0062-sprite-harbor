import { trim } from './trim.js';
import { assetKey } from './keys.js';
import { fitsSrgb } from './color-fit.js';

// Builds packable items for colour-preserving delivery.  Every asset keeps its
// decoded straight-alpha bytes and its declared colour space; the visibility
// of a pixel is decided solely by alpha, so fully transparent pixels never
// influence which pages a sprite may enter.
export function colorItems(assets,{size,bleed}) {
  if(!assets.length||assets.length>32) throw new Error('请提供 1 到 32 张素材。');
  const seen=new Set();
  return assets.map(asset=>{
    const key=assetKey(asset.name);
    if(seen.has(key)) throw new Error(`素材名重复：${key}`);
    seen.add(key);
    if(asset.unsupported) throw new Error(`${key}：${asset.unsupported}`);
    if(asset.colorSpace!=='srgb'&&asset.colorSpace!=='p3') throw new Error(`${key} 缺少受支持的色彩空间声明，请使用只带 sRGB 块或标准全范围 Display P3 cICP 块的 PNG。`);
    const item=trim(asset), w=item.rect.w+2*bleed, h=item.rect.h+2*bleed;
    if(w>size||h>size) throw new Error(`${key} 裁切并外扩后超出图集边长。`);
    return { ...item,key,w,h,colorSpace:asset.colorSpace,needP3:!fitsSrgb(asset) };
  });
}
