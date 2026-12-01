import { maskPageName } from './mask-page-name.js';
export function maskManifest(result) {
  return { version:1,size:result.size,bleed:result.bleed,pages:Array.from({length:result.pages},(_,index)=>maskPageName(index)),
    masks:result.entries.map(({key,page,channel,mode,frame,source,trim,empty})=>({key,page,channel,mode,frame,source,trim,empty})),
  };
}
