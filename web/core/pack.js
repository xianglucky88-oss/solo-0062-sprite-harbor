import { atlasItems } from './items.js';
import { packingOrder } from './order.js';
import { place } from './place.js';
import { frameFor } from './frame.js';
export function pack(assets,settings) {
  const pages=[];
  const entries=packingOrder(atlasItems(assets,settings)).map(item=>{
    const {page,slot}=place(pages,item,settings.size);
    return {...item,page,slot,frame:frameFor(slot,settings.bleed),edgeMode:settings.edgeMode};
  });
  return { ...settings,entries,pages:pages.length };
}
