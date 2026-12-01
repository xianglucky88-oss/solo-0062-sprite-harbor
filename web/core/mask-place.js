import { occupy } from './shelf.js';
import { CHANNELS } from './mask-channels.js';
export function placeMask(pages,item,size) {
  for(const [index,page] of pages.entries()) for(const channel of CHANNELS) {
    const slot=occupy(page[channel],item,size);
    if(slot) return {page:index,channel,slot};
  }
  const page=Object.fromEntries(CHANNELS.map(channel=>[channel,{ shelves:[],used:0 }]));
  pages.push(page);
  return { page:pages.length-1,channel:CHANNELS[0],slot:occupy(page[CHANNELS[0]],item,size) };
}
