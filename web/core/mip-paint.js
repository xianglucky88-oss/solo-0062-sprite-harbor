import { surface } from './surface.js';
import { sampleCell } from './mip-sample.js';
export function paintMipPage(result,level,page) {
  const image=surface(result.levels[level].size);
  for(const entry of result.entries) {
    if(entry.page!==page||entry.empty) continue;
    const frame=entry.frames[level];
    for(let cy=0;cy<frame.h;cy++) for(let cx=0;cx<frame.w;cx++) {
      const [red,green,blue,alpha]=sampleCell(entry.image,entry.rect,level,cx,cy);
      const at=((frame.y+cy)*image.width+(frame.x+cx))*4;
      image.data[at]=red; image.data[at+1]=green; image.data[at+2]=blue; image.data[at+3]=alpha;
    }
  }
  return image;
}
