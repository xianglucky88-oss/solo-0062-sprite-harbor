import { codeNeedsP3, convertCode } from './color.js';

// Rewrites the straight RGB of every visible pixel into the colour space the
// destination page declares.  Alpha is untouched, so placement, trim and
// bleed are unaffected.  Visible pixels have already been proved inside the
// destination gamut and are converted colorimetrically.  Fully transparent
// pixels are left byte-identical: their colour can never be observed, and
// copying them avoids ever clipping a stored value.
export function recolorAsset(image, targetSpace) {
  const { data } = image;
  const out = new Uint8ClampedArray(data);
  const cache = new Map();
  const from = image.colorSpace;
  for (let index = 0; index < data.length; index += 4) {
    if (data[index + 3] === 0) continue;
    const key = (data[index] << 16) | (data[index + 1] << 8) | data[index + 2];
    let converted = cache.get(key);
    if (converted === undefined) {
      converted = convertCode([data[index], data[index + 1], data[index + 2]], from, targetSpace);
      if (!converted) throw new Error('颜色无法在不裁剪的情况下进入目标色域。');
      cache.set(key, converted);
    }
    out[index] = converted[0];
    out[index + 1] = converted[1];
    out[index + 2] = converted[2];
  }
  return { ...image, data: out, colorSpace: targetSpace };
}

// True when every visible pixel can be represented in sRGB without clipping.
// Fully transparent pixels are ignored: their colour cannot be observed, and a
// P3-only code hidden under alpha 0 must not force a P3 page.
export function fitsSrgb(image) {
  if (image.colorSpace === 'srgb') return true;
  if (image.colorSpace !== 'p3') throw new Error('素材色彩空间不受支持。');
  const seen = new Set();
  for (let index = 0; index < image.data.length; index += 4) {
    if (image.data[index + 3] === 0) continue;
    const key = (image.data[index] << 16) | (image.data[index + 1] << 8) | image.data[index + 2];
    if (seen.has(key)) continue;
    seen.add(key);
    if (codeNeedsP3([image.data[index], image.data[index + 1], image.data[index + 2]], 'p3')) return false;
  }
  return true;
}
