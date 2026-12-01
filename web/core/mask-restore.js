import { channelIndex } from './mask-channels.js';
export function maskEntry(manifest,key) {
  const entry=manifest.masks.find(mask=>mask.key===key);
  if(!entry) throw new Error(`定位 JSON 中找不到素材：${key}`);
  return entry;
}
export function restoreMask(pageImage,entry) {
  const {w,h}=entry.source, out=new Uint8Array(w*h);
  if(entry.empty) return out;
  const at=channelIndex(entry.channel), {x,y,w:fw,h:fh}=entry.frame;
  for(let row=0;row<fh;row++) for(let col=0;col<fw;col++)
    out[(entry.trim.y+row)*w+entry.trim.x+col]=pageImage.data[((y+row)*pageImage.width+x+col)*4+at];
  return out;
}
