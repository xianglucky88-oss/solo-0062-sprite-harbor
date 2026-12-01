function blank(width,height) {
  return { name:'',width,height,data:new Uint8ClampedArray(width*height*4) };
}

function put(image,x,y,rgba) {
  if(x<0||y<0||x>=image.width||y>=image.height) return;
  image.data.set(rgba,(y*image.width+x)*4);
}

/**
 * 验收用组合：128×128 画布中有 12 像素透明留边的外框，裁后 104×104；
 * 边框各宽 12 像素。孔内靠左的 16 列里有 4×4 半透明饰片与一像素宽半透明
 * 细线，两者都与边框分离（细线自内边水平伸出）。另一素材为 48×48 不透明方块。
 */
export function meshPairAssets() {
  const frame=blank(128,128);
  const left=12, top=12, span=104, border=12;
  for(let y=0;y<span;y++) for(let x=0;x<span;x++) {
    const edge=x<border||y<border||x>=span-border||y>=span-border;
    if(edge) put(frame,left+x,top+y,[64,120,190,255]);
  }
  for(let y=0;y<4;y++) for(let x=0;x<4;x++) put(frame,left+16+x,top+16+y,[250,164,206,140]);
  for(let x=border;x<border+16;x++) put(frame,left+x,top+40,[255,240,180,120]);
  const square=blank(48,48);
  for(let y=0;y<48;y++) for(let x=0;x<48;x++) put(square,x,y,[232,196,92,255]);
  frame.name='frame.png'; square.name='block.png';
  return [frame,square];
}
