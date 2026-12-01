import { atlasItems } from './items.js';
import { packingOrder } from './order.js';
import { place } from './place.js';
import { frameFor } from './frame.js';
export function pack(assets,settings) {
  const pages=[];
  const entries=packingOrder(atlasItems(assets,settings)).map(item=>{
    const {page,slot,rotated}=place(pages,item,settings);
    return {...item,page,slot,rotated,frame:frameFor(slot,settings.bleed)};
  });
  return { ...settings,entries,pages:pages.length };
}
