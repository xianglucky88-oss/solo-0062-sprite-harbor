import { clampCoordinate } from './clamp.js';
export function transfer(target,{image,rect,slot,frame,empty,rotated}) {
  if(empty) return;
  for(let y=slot.y;y<slot.y+slot.h;y++) for(let x=slot.x;x<slot.x+slot.w;x++) {
    const across=clampCoordinate(x-frame.x,rotated?rect.h:rect.w), along=clampCoordinate(y-frame.y,rotated?rect.w:rect.h);
    const sx=rotated?rect.x+along:rect.x+across, sy=rotated?rect.y+rect.h-1-across:rect.y+along;
    const from=(sy*image.width+sx)*4,to=(y*target.width+x)*4;
    for(let index=0;index<4;index++) target.data[to+index]=image.data[from+index];
  }
}
