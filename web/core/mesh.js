function alphaAt(image,x,y) {
  return image.data[(y*image.width+x)*4+3];
}

/**
 * 把外接矩形内的非零透明度像素拆成互不重叠的矩形网格。
 *
 * 从左上到右下扫描，每个尚未覆盖的像素向右扩展成一行，再向下扩展成
 * 整行都非零且未覆盖的高块。矩形只落在 alpha>0 的像素上，因此透明孔
 * 天然不会被网格覆盖。返回坐标为原画布绝对坐标。
 */
export function meshRects(image,bounds) {
  const {x:left,y:top,w:width,h:height}=bounds;
  const covered=new Uint8Array(width*height);
  const rects=[];
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
    if(covered[y*width+x]||alphaAt(image,left+x,top+y)===0) continue;
    let run=1;
    while(x+run<width&&!covered[y*width+x+run]&&alphaAt(image,left+x+run,top+y)>0) run++;
    let rows=1;
    for(;y+rows<height;rows++) {
      let solid=true;
      for(let k=0;k<run;k++) {
        const index=(y+rows)*width+x+k;
        if(covered[index]||alphaAt(image,left+x+k,top+y+rows)===0) { solid=false; break; }
      }
      if(!solid) break;
    }
    for(let yy=0;yy<rows;yy++) covered.fill(1,(y+yy)*width+x,(y+yy)*width+x+run);
    rects.push({ x:left+x,y:top+y,w:run,h:rows });
  }
  return rects;
}

/** 非零透明度像素的掩码，供装箱时精确检测占用。 */
export function alphaMask(image,bounds) {
  const mask=new Uint8Array(bounds.w*bounds.h);
  for(let y=0;y<bounds.h;y++) for(let x=0;x<bounds.w;x++) {
    if(alphaAt(image,bounds.x+x,bounds.y+y)>0) mask[y*bounds.w+x]=1;
  }
  return mask;
}
