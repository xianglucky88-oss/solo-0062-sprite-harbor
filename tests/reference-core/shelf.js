import { bestShelf } from './shelf-fit.js';
export function occupy(page,item,size) {
  let shelf=bestShelf(page.shelves,item,size);
  if(!shelf) {
    if(page.used+item.h>size) return null;
    shelf={ y:page.used,height:item.h,used:0 };
    page.shelves.push(shelf); page.used+=item.h;
  }
  const rect={x:shelf.used,y:shelf.y,w:item.w,h:item.h};
  shelf.used+=item.w;
  return rect;
}
