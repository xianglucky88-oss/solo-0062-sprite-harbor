import { pageName } from '../../core/page-name.js';
export function recolorManifest(result) {
  return {
    version:2,
    kind:'indexed-recolor',
    size:result.size,
    bleed:result.bleed,
    pages:Array.from({length:result.pages},(_,index)=>pageName(index)),
    sprites:result.entries.map(({key,page,asset,rect,frame,empty,map})=>({
      key,page,frame,source:{w:asset.width,h:asset.height},trim:rect,empty,
      colors:asset.replaceable.map(sourceIndex=>({index:map.get(sourceIndex),default:[...asset.palette[sourceIndex]]})),
    })),
  };
}
