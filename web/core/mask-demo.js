function grayMask(name,width,height,shade) {
  const data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
    const value=shade(x,y), index=(y*width+x)*4;
    data.set([value,value,value,255],index);
  }
  return {name,width,height,data,mode:'gray'};
}
function alphaMask(name,width,height,shade) {
  const data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) data.set([255,255,255,shade(x,y)],(y*width+x)*4);
  return {name,width,height,data,mode:'alpha'};
}
export function maskDemoAssets() {
  return [
    grayMask('wet-stain.png',90,70,(x,y)=>{
      const r=Math.hypot((x-45)/34,(y-35)/26);
      return Math.max(0,Math.round(220*(1-r*r)));
    }),
    alphaMask('edge-wear.png',60,96,(x,y)=>{
      const d=Math.min(x,y,59-x,95-y);
      return d>=6?0:Math.round(200*(1-d/6));
    }),
    grayMask('glow-band.png',84,84,(x,y)=>{
      const d=Math.abs(x-41.5)/30;
      return d>=1?0:Math.round(180*(1-d)*(0.55+0.45*Math.sin(y/9)));
    }),
  ];
}
