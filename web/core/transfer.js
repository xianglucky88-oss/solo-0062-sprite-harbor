import { clampCoordinate } from './clamp.js';
export function transfer(target,{image,rect,slot,frame,empty}) {
  if(empty) return;
  for(let y=slot.y;y<slot.y+slot.h;y++) for(let x=slot.x;x<slot.x+slot.w;x++) {
    const sx=rect.x+clampCoordinate(x-frame.x,rect.w), sy=rect.y+clampCoordinate(y-frame.y,rect.h);
    const from=(sy*image.width+sx)*4,to=(y*target.width+x)*4;
    for(let index=0;index<4;index++) target.data[to+index]=image.data[from+index];
  }
}
