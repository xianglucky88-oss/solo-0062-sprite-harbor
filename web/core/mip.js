export function mipLevels(size,minSize) {
  const levels=[];
  for(let k=0,side=size;side>=minSize;k++,side>>=1) levels.push({k,size:side});
  return levels;
}
export function mipCells({rect,empty},k) {
  if(empty) return {w:1,h:1};
  const step=2**k;
  return {w:Math.ceil(rect.w/step),h:Math.ceil(rect.h/step)};
}
