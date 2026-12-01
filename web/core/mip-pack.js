import { atlasItems } from './items.js';
import { packingOrder } from './order.js';
import { place } from './place.js';
import { mipLevels, mipCells } from './mip.js';
export function packMip(assets,settings) {
  const levels=mipLevels(settings.size,settings.minSize);
  const depth=levels.length-1;
  const items=atlasItems(assets,{size:settings.size,bleed:0}).map(item=>{
    const cells=levels.map(({k})=>mipCells(item,k));
    return {...item,cells,w:cells[depth].w,h:cells[depth].h};
  });
  const pages=[];
  const entries=packingOrder(items).map(item=>{
    const {page,slot}=place(pages,item,settings.minSize);
    const frames=levels.map((_,index)=>{
      const scale=2**(depth-index);
      return {x:slot.x*scale,y:slot.y*scale,w:item.cells[index].w,h:item.cells[index].h};
    });
    return {key:item.key,image:item.image,rect:item.rect,empty:item.empty,page,frames};
  });
  return { mode:'mip',size:settings.size,bleed:0,minSize:settings.minSize,levels,pages:pages.length,entries };
}
