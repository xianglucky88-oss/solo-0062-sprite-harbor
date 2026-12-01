import { atlasItems } from './items.js';
import { packingOrder } from './order.js';
import { place } from './place.js';
import { frameFor } from './frame.js';
import { defaultThreshold } from './collision.js';
export function pack(assets,settings,threshold=defaultThreshold) {
  const pages=[];
  const entries=packingOrder(atlasItems(assets,{...settings,threshold})).map(item=>{
    const {page,slot}=place(pages,item,settings.size);
    return {...item,page,slot,frame:frameFor(slot,settings.bleed)};
  });
  return { ...settings,threshold,entries,pages:pages.length };
}
