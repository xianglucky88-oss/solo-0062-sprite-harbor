import { pageName } from './page-name.js';

// Locator JSON for colour-preserving pages.  `pages` stays a plain list of
// file names like the ordinary manifest, so existing consumers keep working;
// the page colour space is spelled out alongside and repeated per sprite.
export function colorManifest(result) {
  return {
    version: 2,
    mode: 'color-preserving',
    size: result.size,
    bleed: result.bleed,
    pageLimit: result.pageLimit,
    p3Limit: result.p3Limit,
    pages: result.pages.map((_, index) => pageName(index)),
    pageDeclarations: result.pages.map((page, index) => ({
      name: pageName(index),
      colorSpace: page.colorSpace,
      declaration: page.colorSpace === 'p3' ? 'cICP' : 'sRGB',
    })),
    sprites: result.entries.map(({ key, page, image, rect, frame, empty }) => ({
      name: key,
      file: image.name ?? null,
      key,
      page,
      pageName: pageName(page),
      colorSpace: result.pages[page].colorSpace,
      frame,
      source: { w: image.width, h: image.height },
      trim: rect,
      empty,
    })),
  };
}
