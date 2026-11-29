const sizes=new Set([128,256,512,1024]);
export function atlasSettings(size,bleed) {
  if(!sizes.has(size)||!Number.isInteger(bleed)||bleed<0||bleed>8) throw new Error('图集边长或外扩像素无效。');
  return {size,bleed};
}
