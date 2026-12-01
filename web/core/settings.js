const sizes=new Set([128,256,512,1024]);
export function atlasSettings(size,bleed) {
  if(!sizes.has(size)||!Number.isInteger(bleed)||bleed<0||bleed>8) throw new Error('图集边长或外扩像素无效。');
  return {size,bleed};
}
export function mipSettings(size,minSize) {
  if(!sizes.has(size)||!Number.isInteger(minSize)||minSize<1||minSize>=size||(minSize&(minSize-1))!==0) throw new Error('图集边长或最小级无效。');
  return {size,minSize,bleed:0};
}
