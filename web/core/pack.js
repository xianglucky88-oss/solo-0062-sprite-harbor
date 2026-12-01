import { atlasItems } from './items.js';
import { packingOrder } from './order.js';
import { place } from './place.js';
import { frameFor } from './frame.js';
// 纯元数据装箱：确定性排序与 shelf 放置保持原算法，页归属与帧坐标完全可复现。
export function pack(assets,settings) {
  const pages=[];
  const entries=packingOrder(atlasItems(assets,settings)).map(item=>{
    const {page,slot}=place(pages,item,settings.size);
    return {...item,page,slot,frame:frameFor(slot,settings.bleed)};
  });
  return { ...settings,entries,pages:pages.length };
}
