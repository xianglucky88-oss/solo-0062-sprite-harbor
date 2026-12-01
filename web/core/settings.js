const sizes=new Set([128,256,512,1024]);
const edgeModes=new Set(['bleed','clamp']);
export function atlasSettings(size,bleed,edgeMode='bleed') {
  if(!sizes.has(size)||!Number.isInteger(bleed)||bleed<0||bleed>8) throw new Error('图集边长或外扩像素无效。');
  if(!edgeModes.has(edgeMode)) throw new Error('透明边着色方式无效。');
  return {size,bleed,edgeMode};
}
