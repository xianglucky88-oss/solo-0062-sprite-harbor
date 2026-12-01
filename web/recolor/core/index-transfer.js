import { clampCoordinate } from '../../core/clamp.js';
export function transferIndices(target,{asset,rect,slot,frame,empty,map}) {
  if(empty) return;
  for(let y=slot.y;y<slot.y+slot.h;y++) for(let x=slot.x;x<slot.x+slot.w;x++) {
    const sx=rect.x+clampCoordinate(x-frame.x,rect.w), sy=rect.y+clampCoordinate(y-frame.y,rect.h);
    target.indices[y*target.width+x]=map.get(asset.indices[sy*asset.width+sx]);
  }
}
