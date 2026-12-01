// 本工作台固定 1024 像素页、零外扩；保留设置对象形状以便装箱/坐标表复用。
export const ATLAS_SIZE=1024;
export const ATLAS_BLEED=0;
export function atlasSettings() {
  return { size:ATLAS_SIZE, bleed:ATLAS_BLEED };
}
