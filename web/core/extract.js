export function extractSprite(page,sprite) {
  const {frame,trim,source,empty}=sprite, rotated=sprite.rotated===true;
  if(frame.w!==(rotated?trim.h:trim.w)||frame.h!==(rotated?trim.w:trim.h)) throw new Error(`帧与裁切尺寸不符：${sprite.key}`);
  const image={width:source.w,height:source.h,data:new Uint8ClampedArray(source.w*source.h*4)};
  if(empty) return image;
  for(let v=0;v<trim.h;v++) for(let u=0;u<trim.w;u++) {
    const fx=rotated?trim.h-1-v:u, fy=rotated?u:v;
    const from=((frame.y+fy)*page.width+frame.x+fx)*4, to=((trim.y+v)*source.w+trim.x+u)*4;
    for(let index=0;index<4;index++) image.data[to+index]=page.data[from+index];
  }
  return image;
}
