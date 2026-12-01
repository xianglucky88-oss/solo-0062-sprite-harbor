export function validatePixels(image) {
  const {width,height,data}=image;
  if(!Number.isInteger(width)||!Number.isInteger(height)||width<1||height<1||width>1024||height>1024||data.length!==width*height*4) throw new Error('单张图片必须在 1×1 到 1024×1024 之间。');
}
