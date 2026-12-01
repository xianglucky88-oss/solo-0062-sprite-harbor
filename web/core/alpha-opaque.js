import { assetKey } from './keys.js';

/**
 * BC1/DXT1 has no continuously blended alpha, only a transparent index.
 * Accept only samples whose alpha is exactly 0 or 255 and name every asset
 * that contains a semi-transparent sample.
 */
export function semiTransparentAssets(assets) {
  const offenders = [];
  for (const asset of assets) {
    const { data } = asset;
    for (let index = 3; index < data.length; index += 4) {
      const alpha = data[index];
      if (alpha !== 0 && alpha !== 255) { offenders.push(assetKey(asset.name)); break; }
    }
  }
  return offenders;
}
