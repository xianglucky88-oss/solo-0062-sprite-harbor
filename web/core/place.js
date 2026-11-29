import { occupy } from './shelf.js';
export function place(pages,item,size) {
  for(const [index,page] of pages.entries()) {
    const slot=occupy(page,item,size);
    if(slot) return {page:index,slot};
  }
  const page={ shelves:[],used:0 };
  pages.push(page);
  return { page:pages.length-1,slot:occupy(page,item,size) };
}
