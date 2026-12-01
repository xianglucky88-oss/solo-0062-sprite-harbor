export function bestShelf(shelves,item,size) {
  let best=null;
  for(const shelf of shelves) {
    if(shelf.used+item.w>size || item.h>shelf.height) continue;
    if(!best||shelf.height-item.h<best.height-item.h||shelf.height===best.height&&shelf.used>best.used) best=shelf;
  }
  return best;
}
