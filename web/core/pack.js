import { atlasItems } from './items.js';
import { packingOrder } from './order.js';
import { place } from './place.js';
import { frameFor } from './frame.js';
import { surface } from './surface.js';
import { transfer } from './transfer.js';
export function pack(assets,settings) {
  const pages=[];
  const entries=packingOrder(atlasItems(assets,settings)).map(item=>{
    const {page,slot}=place(pages,item,settings.size);
    return {...item,page,slot,frame:frameFor(slot,settings.bleed)};
  });
  const surfaces=Array.from({length:pages.length},()=>surface(settings.size));
  for(const entry of entries) transfer(surfaces[entry.page],entry);
  return { ...settings,entries,pages:pages.length,
    pageNames:Array.from({length:pages.length},(_,index)=>`sprites-${String(index+1).padStart(2,'0')}.png`),
    oldPageCount:0,changedPages:[],addedPages:Array.from({length:pages.length},(_,index)=>index),
    surfaces };
}
