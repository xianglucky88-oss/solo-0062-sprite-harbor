export function intensityOf({width,height,data},mode) {
  const offset=mode==='gray'?0:3, out=new Uint8Array(width*height);
  for(let index=0;index<out.length;index++) out[index]=data[index*4+offset];
  return out;
}
