import { readImage } from './read-image.js';
import { checkOldPageFiles } from '../core/old-manifest.js';

// 旧包是成品图集页，数量可能超过素材批量上限，边长由定位表约束，因此独立读取。
export async function readOldPages(expectedNames,files) {
  const ordered=checkOldPageFiles(expectedNames,files);
  return Promise.all(ordered.map(file=>readImage(file)));
}
