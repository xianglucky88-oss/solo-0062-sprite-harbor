import { packColorPages } from './color-pack.js';
import { recolorAsset } from './color-fit.js';
import { transfer } from './transfer.js';
import { surface } from './surface.js';

// Colour-preserving delivery: sprites are repacked per page with the declared
// colour space of that page, then painted with the same slot/bleed geometry as
// the ordinary atlas so a consumer can still recover the original canvas.
export function packColor(assets,{size,bleed,pages,maxP3}) {
  const planned=packColorPages(assets,{size,bleed,pages,maxP3});
  const sheets=planned.pages.map(page=>{
    const image=surface(size);
    for(const entry of page.entries) transfer(image,{...entry,image:recolorAsset(entry.image,page.colorSpace)});
    return { ...page,image };
  });
  return { ...planned, pages:sheets };
}
