import { readBatch } from './read-batch.js';
import { makeSdfDescriptor } from '../core/sdf/descriptor.js';

// 读取一批 PNG，并对勾选为字形的素材附加距离场登记信息。
// 普通图标不带 sdf 字段，继续走透明裁边的原流程。
export async function readAssets(pngFiles,glyphNames,form) {
  const assets=await readBatch(pngFiles);
  const lookup=new Set(glyphNames);
  for(const asset of assets) {
    if(!lookup.has(asset.name)) continue;
    asset.kind='glyph';
    asset.sdf=makeSdfDescriptor({
      contour:Number(form.contour),
      insideHigh:form.insideHigh==='high',
      ticksPerPixel:Number(form.ticksPerPixel),
    });
  }
  return assets;
}
