import { validatePixels } from './validate-pixels.js';
import { alphaBounds } from './alpha-bounds.js';
// 只产出裁边元数据，不持有像素；调用方负责释放解码缓冲。
export function trim(image) {
  validatePixels(image);
  const bounds=alphaBounds(image);
  return { empty:!bounds, rect:bounds??{x:0,y:0,w:1,h:1} };
}
