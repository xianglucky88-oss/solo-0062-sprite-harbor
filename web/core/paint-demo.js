// Demo sprites use hard edges: alpha is either fully opaque inside the shape
// or fully transparent outside, so the same assets are valid BC1 input.  The
// gentle edge antialiasing would otherwise create semi-transparent samples.
export function demoSprite(name,width,height,hue,shape) {
  const data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
    const dx=(x+.5-width/2)/(width*.39), dy=(y+.5-height/2)/(height*.37);
    if(shape(dx,dy)>=1) continue;
    const index=(y*width+x)*4;
    data.set([...hue,255],index);
  }
  return {name,width,height,data};
}
