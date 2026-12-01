import { validatePixels } from '../validate-pixels.js';
import { normalizeSdfDescriptor } from './descriptor.js';

// 字形素材保留整张原画布：即使源 Alpha 全零也不裁边、不生成空帧，
// 距离样本与原画布坐标逐一对应。外扩仅复制字形自身的末端样本。
export function glyphItem(asset,key,bleed) {
  validatePixels(asset);
  const descriptor=normalizeSdfDescriptor(asset.sdf);
  const rect={x:0,y:0,w:asset.width,h:asset.height};
  return { kind:'glyph',image:asset,key,empty:false,rect,descriptor,
    w:asset.width+2*bleed,h:asset.height+2*bleed };
}
