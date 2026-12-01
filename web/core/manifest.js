import { pageName } from './page-name.js';
export function manifest(result) {
  return { version:1,size:result.size,bleed:result.bleed,pages:Array.from({length:result.pages},(_,index)=>pageName(index)),
    sprites:result.entries.map(({key,page,image,rect,frame,empty,rotated})=>({key,page,frame,source:{w:image.width,h:image.height},trim:rect,empty,...(rotated?{rotated:true}:{})})),
  };
}
