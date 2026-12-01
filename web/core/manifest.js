import { pageName } from './page-name.js';
export function manifest(result) {
  const pages=result.pageNames
    ??Array.from({length:result.pages},(_,index)=>pageName(index));
  return { version:1,size:result.size,bleed:result.bleed,pages,
    sprites:result.entries.map(({key,page,image,rect,frame,empty})=>({key,page,frame,source:{w:image.width,h:image.height},trim:rect,empty})),
  };
}
