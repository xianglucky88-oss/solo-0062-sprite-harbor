import { surface } from './surface.js';
import { clampCoordinate } from './clamp.js';
import { channelIndex } from './mask-channels.js';
export function paintMaskPage(result,page) {
  const image=surface(result.size);
  for(let index=3;index<image.data.length;index+=4) image.data[index]=255;
  for(const entry of result.entries) if(entry.page===page) stamp(image,entry);
  return image;
}
function stamp(target,{slot,frame,trim,source,intensity,channel,empty}) {
  if(empty) return;
  const at=channelIndex(channel);
  for(let y=slot.y;y<slot.y+slot.h;y++) for(let x=slot.x;x<slot.x+slot.w;x++) {
    const sx=trim.x+clampCoordinate(x-frame.x,frame.w), sy=trim.y+clampCoordinate(y-frame.y,frame.h);
    target.data[(y*target.width+x)*4+at]=intensity[sy*source.w+sx];
  }
}
