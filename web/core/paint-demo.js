export function demoSprite(name,width,height,hue,shape,allowRotate=false) {
  const data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
    const dx=(x+.5-width/2)/(width*.39), dy=(y+.5-height/2)/(height*.37);
    const coverage=shape(dx,dy);
    if(coverage>=1) continue;
    const index=(y*width+x)*4, light=.68+.32*Math.max(0,1-coverage);
    data.set([...hue.map(channel=>channel*light),Math.min(255,(1-coverage)*1350)],index);
  }
  return {name,width,height,data,allowRotate};
}
