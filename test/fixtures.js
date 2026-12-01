// Builds the acceptance batch described by the artist's spec, entirely in
// memory.  Every strip is an 8-bit RGBA PNG with either an sRGB chunk or a
// standard full-range Display P3 cICP block.
import { encodePng } from '../web/core/png.js';

function canvas(width, height, paint) {
  const data = new Uint8ClampedArray(width * height * 4);
  paint(data, width);
  return { width, height, data };
}

function fill(data, width, x0, y0, w, h, rgba) {
  for (let y = y0; y < y0 + h; y += 1) {
    for (let x = x0; x < x0 + w; x += 1) {
      const index = (y * width + x) * 4;
      data[index] = rgba[0];
      data[index + 1] = rgba[1];
      data[index + 2] = rgba[2];
      data[index + 3] = rgba[3];
    }
  }
}

function put(data, width, x, y, rgba) { fill(data, width, x, y, 1, 1, rgba); }

const strips = [
  { file: 'vertical-red.png', width: 32, height: 140, x: 4, y: 6, w: 22, h: 126, colorSpace: 'p3', color: [255, 0, 0] },
  { file: 'vertical-green.png', width: 70, height: 136, x: 3, y: 4, w: 62, h: 126, colorSpace: 'p3', color: [0, 255, 0] },
  {
    file: 'vertical-brown.png', width: 110, height: 145, x: 5, y: 9, w: 102, h: 126, colorSpace: 'p3', color: [140, 110, 90],
    after(data, width) {
      put(data, width, 5 + 50, 9 + 60, [140, 110, 90, 1]);   // alpha 1
      put(data, width, 5 + 30, 9 + 30, [0, 0, 255, 0]);     // P3-only blue hidden under alpha 0
    },
  },
  {
    file: 'vertical-blue.png', width: 34, height: 130, x: 6, y: 2, w: 26, h: 126, colorSpace: 'srgb', color: [0, 0, 255],
    after(data, width) { put(data, width, 6 + 10, 2 + 10, [0, 0, 255, 128]); },
  },
  { file: 'vertical-red-srgb.png', width: 26, height: 128, x: 5, y: 1, w: 18, h: 126, colorSpace: 'srgb', color: [255, 0, 0] },
];

// The revised 102-wide strip: only the alpha-1 pixel is repainted P3 pure blue.
const revision = {
  ...strips[2],
  file: 'vertical-brown-recolored.png',
  after(data, width) {
    put(data, width, 5 + 50, 9 + 60, [0, 0, 255, 1]);
    put(data, width, 5 + 30, 9 + 30, [0, 0, 255, 0]);
  },
};

export async function stripAssets() {
  const assets = [];
  for (const spec of strips) {
    const image = canvas(spec.width, spec.height, (data, width) =>
      fill(data, width, spec.x, spec.y, spec.w, spec.h, [...spec.color, 255]));
    spec.after?.(image.data, spec.width);
    assets.push({
      name: spec.file,
      ...image,
      colorSpace: spec.colorSpace,
      bytes: await encodePng(image, spec.colorSpace),
      spec,
    });
  }
  return assets;
}

export async function revisedAssets() {
  const assets = await stripAssets();
  const index = assets.findIndex(asset => asset.spec === strips[2]);
  const image = canvas(revision.width, revision.height, (data, width) =>
    fill(data, width, revision.x, revision.y, revision.w, revision.h, [...revision.color, 255]));
  revision.after(image.data, revision.width);
  assets[index] = {
    name: revision.file,
    ...image,
    colorSpace: revision.colorSpace,
    bytes: await encodePng(image, revision.colorSpace),
    spec: revision,
  };
  return assets;
}
