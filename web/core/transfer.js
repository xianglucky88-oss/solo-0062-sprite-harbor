import { clampCoordinate } from './clamp.js';
// 将一张已解码的源图按其 slot/frame 搬运到目标页；半透明边按原逐字节规则写入。
export function transfer(target,entry,image) {
  const {rect,slot,frame,empty}=entry;
  if(empty) return;
  for(let y=slot.y;y<slot.y+slot.h;y++) for(let x=slot.x;x<slot.x+slot.w;x++) {
    const sx=rect.x+clampCoordinate(x-frame.x,rect.w), sy=rect.y+clampCoordinate(y-frame.y,rect.h);
    const from=(sy*image.width+sx)*4,to=(y*target.width+x)*4;
    for(let index=0;index<4;index++) target.data[to+index]=image.data[from+index];
  }
}
