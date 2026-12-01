const sizes=new Set([128,256,512,1024]);
export function maskSettings(size,bleed,maxPages) {
  if(!sizes.has(size)||!Number.isInteger(bleed)||bleed<0||bleed>8) throw new Error('图集边长或外扩像素无效。');
  if(!Number.isInteger(maxPages)||maxPages<1||maxPages>32) throw new Error('页数上限必须是 1 到 32 的整数。');
  return {size,bleed,maxPages};
}
