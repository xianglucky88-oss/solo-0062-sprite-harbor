// Runs the colour-preserving pipeline in Node against the spec's acceptance
// batch and checks it with the independent verifier.  No browser required.
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stripAssets, revisedAssets } from './fixtures.js';
import { checkDelivery } from './verify-delivery.js';
import { decodePng, encodePng } from '../web/core/png.js';
import { packColor } from '../web/core/color-atlas.js';
import { colorManifest } from '../web/core/color-manifest.js';

const LIMITS = { size: 128, bleed: 1, pages: 2, maxP3: 1 };
const NAMES = ['vertical-red', 'vertical-green', 'vertical-brown', 'vertical-blue', 'vertical-red-srgb'];
let failures = 0;
const check = (condition, message) => { if (!condition) { failures += 1; console.log('FAIL', message); } };

async function deliver(assets) {
  const sourceDir = mkdtempSync(join(tmpdir(), 'sprite-source-'));
  for (const asset of assets) writeFileSync(join(sourceDir, `${asset.name.replace(/\.png$/, '')}.png`), asset.bytes);
  const decoded = await Promise.all(assets.map(asset => decodePng(asset.bytes).then(image => ({ ...image, name: asset.name }))));
  const result = packColor(decoded, LIMITS);
  const outDir = mkdtempSync(join(tmpdir(), 'sprite-out-'));
  for (const [index, page] of result.pages.entries()) {
    writeFileSync(join(outDir, `sprites-${String(index + 1).padStart(2, '0')}.png`), await encodePng(page.image, page.colorSpace));
  }
  writeFileSync(join(outDir, 'sprites.json'), JSON.stringify(colorManifest(result), null, 2));
  return { sourceDir, outDir, result };
}

// Original batch: must fit in two pages with at most one P3 page and verify.
const original = await deliver(await stripAssets());
console.log('original pages:', original.result.pages.map(page => page.colorSpace));
check(original.result.pages.length <= 2, 'original batch needs more than two pages');
check(original.result.pages.filter(page => page.colorSpace === 'p3').length <= 1, 'original batch needs more than one P3 page');
const originalFailures = checkDelivery({ ...original, names: NAMES });
originalFailures.forEach(message => check(false, message));
check(originalFailures.length === 0, 'original delivery failed verification');
check(original.result.pages.some(page => page.colorSpace === 'p3'), 'original batch should use its P3 page');
check(original.result.pages.some(page => page.colorSpace === 'srgb'), 'original batch should not put everything on P3 pages');

// Which pages did the colour-tolerant sprites actually land on?
const placement = Object.fromEntries(original.result.entries.map(entry => [entry.key, original.result.pages[entry.page].colorSpace]));
console.log('placement:', placement);
check(placement['vertical-brown'] === 'srgb', 'in-gamut P3 brown strip should be allowed on an sRGB page');
check(placement['vertical-blue'] === 'srgb' || placement['vertical-blue'] === 'p3', 'sRGB blue strip may use either page');

// Revised batch: the visible alpha-1 pixel becomes P3 pure blue, so no valid
// packing exists under the same two-page / one-P3-page ceilings.
let rejected = false;
try {
  await deliver(await revisedAssets());
} catch (error) {
  rejected = true;
  console.log('revised batch rejected:', error.message);
}
check(rejected, 'revised batch must be rejected rather than delivered out of gamut or over the limits');
rmSync(original.sourceDir, { recursive: true, force: true });
rmSync(original.outDir, { recursive: true, force: true });

if (failures) { console.log(`${failures} failure(s)`); process.exit(1); }
console.log('acceptance PASSED');
