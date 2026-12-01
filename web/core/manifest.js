import { pageName } from './page-name.js';
export function manifest(result) {
  return { version:1,size:result.size,bleed:result.bleed,pages:Array.from({length:result.pages},(_,index)=>pageName(index)),
    sprites:result.entries.map(({key,page,width,height,rect,frame,empty})=>({key,page,frame,source:{w:width,h:height},trim:rect,empty})),
  };
}
