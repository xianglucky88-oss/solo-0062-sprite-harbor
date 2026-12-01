import { indexSurface } from './index-surface.js';
import { transferIndices } from './index-transfer.js';
export function paintIndexPage(result,page) {
  const image=indexSurface(result.size);
  for(const entry of result.entries) if(entry.page===page) transferIndices(image,entry);
  return image;
}
