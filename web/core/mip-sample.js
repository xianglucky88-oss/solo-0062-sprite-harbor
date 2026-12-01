const roundHalfUp=value=>Math.floor(value+.5);
export function sampleCell(image,rect,k,cx,cy) {
  const step=2**k, x0=rect.x+cx*step, y0=rect.y+cy*step;
  const x1=Math.min(x0+step,rect.x+rect.w), y1=Math.min(y0+step,rect.y+rect.h);
  let alpha=0, red=0, green=0, blue=0;
  for(let y=y0;y<y1;y++) for(let x=x0;x<x1;x++) {
    const at=(y*image.width+x)*4, a=image.data[at+3];
    alpha+=a; red+=image.data[at]*a; green+=image.data[at+1]*a; blue+=image.data[at+2]*a;
  }
  if(!alpha) return [0,0,0,0];
  const count=(x1-x0)*(y1-y0);
  return [roundHalfUp(red/alpha),roundHalfUp(green/alpha),roundHalfUp(blue/alpha),Math.max(1,roundHalfUp(alpha/count))];
}
