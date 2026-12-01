import { mipPageName } from './page-name.js';
export function mipManifest(result,level,page) {
  const {size}=result.levels[level];
  return { version:1,mode:'mip',level,size,baseSize:result.size,minSize:result.minSize,levels:result.levels.length,bleed:0,
    page:mipPageName(level,page),pages:result.pages,
    sprites:result.entries.filter(entry=>entry.page===page).map(({key,page:at,image,rect,empty,frames})=>({key,page:at,frame:frames[level],source:{w:image.width,h:image.height},trim:rect,empty})),
  };
}
