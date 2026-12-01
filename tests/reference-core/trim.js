import { validatePixels } from './validate-pixels.js';
import { alphaBounds } from './alpha-bounds.js';
export function trim(asset) {
  validatePixels(asset);
  const bounds=alphaBounds(asset);
  return { image:asset,empty:!bounds,rect:bounds??{x:0,y:0,w:1,h:1} };
}
