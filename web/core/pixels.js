// RGBA 逐像素比对与帧区域提取，用于判定同名图是否原样留槽、旧页是否有变化。
export function samePixels(a,b) {
  if(a.length!==b.length) return false;
  for(let index=0;index<a.length;index++) if(a[index]!==b[index]) return false;
  return true;
}

export function cropRegion(surface,rect) {
  const out=new Uint8ClampedArray(rect.w*rect.h*4);
  for(let y=0;y<rect.h;y++) {
    const from=((rect.y+y)*surface.width+rect.x)*4, to=y*rect.w*4;
    out.set(surface.data.subarray(from,from+rect.w*4),to);
  }
  return out;
}
