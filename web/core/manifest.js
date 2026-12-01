import { pageName } from './page-name.js';
export function manifest(result) {
  return { version:1,size:result.size,bleed:result.bleed,pages:Array.from({length:result.pages},(_,index)=>pageName(index)),
    sprites:result.entries.map(({kind,key,page,image,rect,frame,empty,descriptor})=>({
      key,page,kind:kind??'icon',frame,source:{w:image.width,h:image.height},trim:rect,empty,
      ...(descriptor?{sdf:descriptor}:{}),
    })),
  };
}
