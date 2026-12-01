import { decodeDds } from '../core/dds.js';

export function showCompressedPreview(canvas, page) {
  if (!page) { canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height); return; }
  const image = decodeDds(page.dds);
  canvas.width = image.width; canvas.height = image.height;
  canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(image.data), image.width, image.height), 0, 0);
}
