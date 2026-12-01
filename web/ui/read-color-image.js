import { decodePng } from '../core/png.js';
import { validatePixels } from '../core/validate-pixels.js';

// Colour-preserving mode reads the PNG bytes itself.  A canvas decode would
// silently convert wide-gamut pixels to the display space and drop the
// source's colour declaration.
export async function readColorImage(file) {
  if (file.size > 10_000_000) throw new Error(`${file.name} 超过 10 MB。`);
  let image;
  try {
    image = await decodePng(new Uint8Array(await file.arrayBuffer()));
  } catch (error) {
    throw new Error(`${file.name}：${error.message}`);
  }
  if (image.width > 1024 || image.height > 1024) throw new Error(`${file.name} 的最大边长是 1024。`);
  validatePixels(image);
  return { ...image, name: file.name };
}
