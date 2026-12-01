const sizes=new Set([128,256,512,1024]);

function checkSize(size) {
  if(!sizes.has(size)) throw new Error('图集边长无效。');
  return size;
}

export function atlasSettings(size,bleed) {
  checkSize(size);
  if(!Number.isInteger(bleed)||bleed<0||bleed>8) throw new Error('图集边长或外扩像素无效。');
  return {size,bleed};
}

/** 网格模式固定零外扩。 */
export function meshSettings(size) {
  return {size:checkSize(size),bleed:0};
}
