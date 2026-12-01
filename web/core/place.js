import { occupy } from './shelf.js';
const footprint=(item,rotated)=>rotated?{w:item.h,h:item.w}:{w:item.w,h:item.h};
export function place(pages,item,settings) {
  const turns=settings.rotate&&item.allowRotate?[false,true]:[false];
  for(const rotated of turns) for(const [index,page] of pages.entries()) {
    const slot=occupy(page,footprint(item,rotated),settings.size);
    if(slot) return {page:index,slot,rotated};
  }
  const page={ shelves:[],used:0 };
  pages.push(page);
  return { page:pages.length-1,slot:occupy(page,footprint(item,false),settings.size),rotated:false };
}
