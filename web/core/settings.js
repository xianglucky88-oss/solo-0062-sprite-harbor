const sizes=new Set([128,256,512,1024]);
export function atlasSettings(size,bleed,rotate=false) {
  if(!sizes.has(size)||!Number.isInteger(bleed)||bleed<0||bleed>8||typeof rotate!=='boolean') throw new Error('图集边长、外扩像素或旋转开关无效。');
  return {size,bleed,rotate};
}
