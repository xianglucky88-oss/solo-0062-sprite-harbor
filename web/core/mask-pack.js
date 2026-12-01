import { maskItems } from './mask-item.js';
import { packingOrder } from './order.js';
import { placeMask } from './mask-place.js';
import { frameFor } from './frame.js';
export function packMasks(assets,settings) {
  const pages=[];
  const entries=packingOrder(maskItems(assets,settings)).map(item=>{
    const {page,channel,slot}=placeMask(pages,item,settings.size);
    return {...item,page,channel,slot,frame:frameFor(slot,settings.bleed)};
  });
  if(pages.length>settings.maxPages) throw new Error(`页数不足：本批遮罩需要 ${pages.length} 页，超过上限 ${settings.maxPages} 页，未交付任何页面。`);
  return { ...settings,entries,pages:pages.length };
}
