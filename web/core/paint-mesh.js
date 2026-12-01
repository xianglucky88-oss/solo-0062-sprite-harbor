import { surface } from './surface.js';

/**
 * 网格页绘制：每个 quad 严格按最近邻把源矩形像素复制到页内绝对坐标，
 * 外框、饰片和细线各自落在与源图一致的位置，透明孔保持透明。
 */
export function paintMeshPage(result,page) {
  const image=surface(result.size);
  for(const entry of result.entries) {
    if(entry.page!==page) continue;
    for(const quad of entry.quads) {
      for(let y=0;y<quad.atlas.h;y++) for(let x=0;x<quad.atlas.w;x++) {
        const sx=quad.source.x+x,sy=quad.source.y+y;
        if(sx>=entry.image.width||sy>=entry.image.height) continue;
        const from=(sy*entry.image.width+sx)*4;
        const to=((quad.atlas.y+y)*image.width+quad.atlas.x+x)*4;
        for(let channel=0;channel<4;channel++) image.data[to+channel]=entry.image.data[from+channel];
      }
    }
  }
  return image;
}
