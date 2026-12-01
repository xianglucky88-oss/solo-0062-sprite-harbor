import { surface } from './surface.js';
import { transfer } from './transfer.js';
export function paintPage(result,page) {
  const image=surface(result.size);
  for(const entry of result.entries) if(entry.page===page) transfer(image,entry);
  return image;
}
