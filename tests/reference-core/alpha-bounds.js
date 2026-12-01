export function alphaBounds({width,height,data}) {
  let left=width,top=height,right=-1,bottom=-1;
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
    if(data[(y*width+x)*4+3]===0) continue;
    left=Math.min(x,left); right=Math.max(x,right); top=Math.min(y,top); bottom=Math.max(y,bottom);
  }
  return right<0 ? null : { x:left,y:top,w:right-left+1,h:bottom-top+1 };
}
