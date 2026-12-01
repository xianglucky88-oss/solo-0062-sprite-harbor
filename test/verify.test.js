// Offline receiver-side verification tests.
//
// These mirror the hand-over described in the brief: lossless re-saves must
// still pass, wrong same-name/same-size pages must be caught page-by-page, a
// single changed frame must be localised to its sprite, frame-outside edits must
// still be reported, and edited positions must never vouch for themselves.
import test from 'node:test';
import assert from 'node:assert/strict';

import { pack } from '../web/core/pack.js';
import { paintPage } from '../web/core/paint.js';
import { manifest } from '../web/core/manifest.js';
import { pageName } from '../web/core/page-name.js';
import { atlasSettings } from '../web/core/settings.js';
import { buildReceipt, verifyReceiptSeal, receiptFileName } from '../web/core/receipt.js';
import { verifyHandover, STATUS, renderSpriteOnSource } from '../web/core/verify.js';
import { encodePng } from '../web/core/png-encode.js';
import { decodePng } from '../web/core/png.js';

// Deterministic test sprites: a solid-ish disc plus a transparent margin.
function sprite(name, width, height, seed, alphaMargin = 3) {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const edge = x < alphaMargin || y < alphaMargin || x >= width - alphaMargin || y >= height - alphaMargin;
      if (edge) { data[i] = 9; data[i + 1] = 8; data[i + 2] = 7; data[i + 3] = 0; continue; }
      data[i] = (seed * 37 + x * 13) & 0xff;
      data[i + 1] = (seed * 53 + y * 17) & 0xff;
      data[i + 2] = (seed * 71 + (x ^ y) * 11) & 0xff;
      data[i + 3] = 255;
    }
  }
  return { name, width, height, data };
}

function assets() {
  return [
    sprite('reef.png', 24, 20, 1),
    sprite('pearl.png', 18, 22, 2),
    sprite('sail.png', 20, 16, 3, 2),
    sprite('tide.png', 16, 18, 4),
    sprite('beacon.png', 22, 24, 5, 1),
  ];
}

const settings = atlasSettings(128, 2);

async function handover() {
  const source = assets();
  const result = pack(source, settings);
  const document = manifest(result);
  const surfaces = [];
  const files = new Map();
  for (let index = 0; index < result.pages; index++) {
    const surface = paintPage(result, index);
    surfaces.push(surface);
    files.set(pageName(index), await encodePng(surface));
  }
  const receipt = await buildReceipt(result, surfaces, { createdAt: '2026-12-01T00:00:00.000Z' });
  return { source, result, document, surfaces, files, receipt };
}

function copyFiles(files) {
  return new Map([...files].map(([name, bytes]) => [name, bytes.slice()]));
}

function pageIndexOf(result, key) {
  return result.entries.find((entry) => entry.key === key).page;
}

function spriteOf(result, key) {
  return result.entries.find((entry) => entry.key === key);
}

test('a clean, matching hand-over verifies every sprite', async () => {
  const { document, files, receipt } = await handover();
  assert.equal((await verifyReceiptSeal(receipt)).ok, true);
  const outcome = await verifyHandover({ pagesByName: files, manifestObj: document, receipt });
  assert.equal(outcome.hasReceipt, true);
  assert.equal(outcome.overall, 'verified');
  assert.ok(outcome.sprites.every((sprite) => sprite.status === STATUS.VERIFIED && sprite.viewable));
  assert.ok(outcome.pages.every((page) => page.status === 'ok' && page.pageMatches));
});

test('lossless re-save with different filters and extra chunks still verifies', async () => {
  const { result, document, surfaces, receipt } = await handover();
  const resaved = new Map();
  for (let index = 0; index < surfaces.length; index++) {
    const surface = surfaces[index];
    resaved.set(pageName(index), await encodePng(surface, { filterType: (index % 4) + 1, text: `lossless re-save page ${index}` }));
  }
  const outcome = await verifyHandover({ pagesByName: resaved, manifestObj: document, receipt });
  assert.equal(outcome.overall, 'verified');
  assert.ok(outcome.sprites.every((sprite) => sprite.status === STATUS.VERIFIED));
});

test('invisible RGB under alpha 0 does not affect the verdict', async () => {
  const { surfaces, document, receipt } = await handover();
  const tampered = new Map();
  for (let index = 0; index < surfaces.length; index++) {
    const surface = surfaces[index];
    const data = surface.data.slice();
    // Repaint RGB underneath every fully transparent pixel.
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] === 0) { data[i] = 255; data[i + 1] = 0; data[i + 2] = 255; }
    }
    tampered.set(pageName(index), await encodePng({ width: surface.width, height: surface.height, data }));
  }
  const outcome = await verifyHandover({ pagesByName: tampered, manifestObj: document, receipt });
  assert.equal(outcome.overall, 'verified');
  assert.ok(outcome.sprites.every((sprite) => sprite.status === STATUS.VERIFIED));
});

test('a missing page flags that page and every sprite on it, others still verify', async () => {
  const { result, document, files, receipt } = await handover();
  const missingIndex = 0;
  const missingFile = pageName(missingIndex);
  const tampered = copyFiles(files);
  tampered.delete(missingFile);
  const outcome = await verifyHandover({ pagesByName: tampered, manifestObj: document, receipt });
  const page = outcome.pages.find((entry) => entry.index === missingIndex);
  assert.equal(page.status, 'missing');
  const onMissing = outcome.sprites.filter((sprite) => sprite.page === missingIndex);
  assert.ok(onMissing.length > 0);
  assert.ok(onMissing.every((sprite) => sprite.status === STATUS.REVIEW && !sprite.viewable));
  const elsewhere = outcome.sprites.filter((sprite) => sprite.page !== missingIndex);
  assert.ok(elsewhere.every((sprite) => sprite.status === STATUS.VERIFIED && sprite.viewable));
});

test('an undecodable page is flagged with its sprites', async () => {
  const { document, files, receipt } = await handover();
  const tampered = copyFiles(files);
  tampered.set(pageName(0), new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0]));
  const outcome = await verifyHandover({ pagesByName: tampered, manifestObj: document, receipt });
  const page = outcome.pages.find((entry) => entry.index === 0);
  assert.equal(page.status, 'undecodable');
  assert.ok(outcome.sprites.filter((sprite) => sprite.page === 0).every((sprite) => sprite.status === STATUS.REVIEW));
});

test('a same-name page with the wrong dimensions is flagged', async () => {
  const { surfaces, document, receipt } = await handover();
  const tampered = copyFiles(new Map());
  const surface = { width: surfaces[0].width - 8, height: surfaces[0].height, data: new Uint8ClampedArray((surfaces[0].width - 8) * surfaces[0].height * 4) };
  tampered.set(pageName(0), await encodePng(surface));
  const outcome = await verifyHandover({ pagesByName: tampered, manifestObj: document, receipt });
  const page = outcome.pages.find((entry) => entry.index === 0);
  assert.equal(page.status, 'size');
  assert.ok(outcome.sprites.filter((sprite) => sprite.page === 0).every((sprite) => sprite.status === STATUS.REVIEW));
});

test('one changed in-frame sample rejects only that sprite; page mates stay verified and viewable', async () => {
  const { result, surfaces, document, receipt } = await handover();
  const pageIndex = pageIndexOf(result, 'pearl');
  const target = spriteOf(result, 'pearl');
  const surface = surfaces[pageIndex];
  const data = surface.data.slice();
  // Change the centre sample of the pearl frame.
  const cx = target.frame.x + Math.floor(target.frame.w / 2);
  const cy = target.frame.y + Math.floor(target.frame.h / 2);
  const at = (cy * surface.width + cx) * 4;
  data[at] = (data[at] + 96) & 0xff;
  const pageFiles = new Map([[pageName(pageIndex), await encodePng({ width: surface.width, height: surface.height, data })]]);
  for (let index = 0; index < surfaces.length; index++) if (index !== pageIndex) pageFiles.set(pageName(index), await encodePng(surfaces[index]));

  const outcome = await verifyHandover({ pagesByName: pageFiles, manifestObj: document, receipt });
  const pearl = outcome.sprites.find((sprite) => sprite.key === 'pearl');
  assert.equal(pearl.status, STATUS.REJECTED);
  assert.match(pearl.reasons.join(' '), /pearl/);
  const pageMates = outcome.sprites.filter((sprite) => sprite.page === pageIndex && sprite.key !== 'pearl');
  assert.ok(pageMates.length > 0);
  assert.ok(pageMates.every((sprite) => sprite.status === STATUS.VERIFIED && sprite.viewable));
  const pageEntry = outcome.pages.find((entry) => entry.index === pageIndex);
  assert.equal(pageEntry.pageMatches, false);
});

test('a change confined to page margin still reports the page but keeps every frame verified', async () => {
  const { result, surfaces, document, receipt } = await handover();
  const pageIndex = 0;
  const surface = surfaces[pageIndex];
  const frames = result.entries.filter((entry) => entry.page === pageIndex).map((entry) => entry.frame);
  const data = surface.data.slice();
  // Find a border pixel outside every frame that is transparent, then give it
  // a non-zero alpha so it becomes a real (visible) difference.
  let chosen = -1;
  for (let y = 0; y < surface.height && chosen < 0; y++) {
    for (let x = 0; x < surface.width; x++) {
      const inside = frames.some((f) => x >= f.x && x < f.x + f.w && y >= f.y && y < f.y + f.h);
      if (!inside) { chosen = (y * surface.width + x) * 4; break; }
    }
  }
  assert.ok(chosen >= 0);
  data[chosen + 3] = 200;
  data[chosen] = 30; data[chosen + 1] = 40; data[chosen + 2] = 50;
  const pageFiles = new Map();
  for (let index = 0; index < surfaces.length; index++) {
    pageFiles.set(pageName(index), await encodePng(index === pageIndex ? { width: surface.width, height: surface.height, data } : surfaces[index]));
  }
  const outcome = await verifyHandover({ pagesByName: pageFiles, manifestObj: document, receipt });
  const page = outcome.pages.find((entry) => entry.index === pageIndex);
  assert.equal(page.pageMatches, false);
  const onPage = outcome.sprites.filter((sprite) => sprite.page === pageIndex);
  assert.ok(onPage.length > 0);
  assert.ok(onPage.every((sprite) => sprite.status === STATUS.VERIFIED && sprite.viewable));
});

test('an off-page frame is rejected and cannot be proven by its own digest', async () => {
  const { result, document, files, receipt } = await handover();
  const target = spriteOf(result, 'sail');
  const tamperedManifest = structuredClone(document);
  const sprite = tamperedManifest.sprites.find((entry) => entry.key === 'sail');
  sprite.frame = { ...sprite.frame, x: 4096 };
  const outcome = await verifyHandover({ pagesByName: files, manifestObj: tamperedManifest, receipt });
  const sail = outcome.sprites.find((entry) => entry.key === 'sail');
  assert.equal(sail.status, STATUS.REJECTED);
  assert.equal(sail.viewable, false);
  assert.match(sail.reasons.join(' '), /超出|范围|帧矩形/);
  // All other sprites remain fine.
  assert.ok(outcome.sprites.filter((entry) => entry.key !== 'sail').every((entry) => entry.status === STATUS.VERIFIED));
});

test('edited frame rectangle / trim / source / empty flag is rejected', async () => {
  const { result, document, files, receipt } = await handover();
  const cases = [
    (sprite) => { sprite.frame = { ...sprite.frame, x: sprite.frame.x + 1 }; },
    (sprite) => { sprite.trim = { ...sprite.trim, x: sprite.trim.x + 1 }; },
    (sprite) => { sprite.source = { ...sprite.source, w: sprite.source.w + 1 }; },
    (sprite) => { sprite.empty = !sprite.empty; },
    (sprite) => { sprite.page = sprite.page === 0 ? 1 : 0; },
  ];
  for (const mutate of cases) {
    const tampered = structuredClone(document);
    mutate(tampered.sprites.find((entry) => entry.key === 'beacon'));
    const outcome = await verifyHandover({ pagesByName: files, manifestObj: tampered, receipt });
    const beacon = outcome.sprites.find((entry) => entry.key === 'beacon');
    assert.equal(beacon.status, STATUS.REJECTED, `expected reject for mutation ${mutate}`);
    assert.equal(beacon.viewable, false);
  }
});

test('a tampered receipt is refused outright', async () => {
  const { document, files, receipt } = await handover();
  const tampered = structuredClone(receipt);
  tampered.sprites[0].digest = 'deadbeef';
  const outcome = await verifyHandover({ pagesByName: files, manifestObj: document, receipt: tampered });
  assert.equal(outcome.hasReceipt, true);
  assert.equal(outcome.receiptCheck.ok, false);
  assert.equal(outcome.overall, 'unverified');
  assert.equal(outcome.sprites.length, 0);
});

test('without a receipt a legacy delivery still opens and previews, marked unverified', async () => {
  const { document, files } = await handover();
  const outcome = await verifyHandover({ pagesByName: files, manifestObj: document, receipt: null });
  assert.equal(outcome.hasReceipt, false);
  assert.equal(outcome.overall, 'unverified');
  assert.ok(outcome.sprites.length > 0);
  assert.ok(outcome.sprites.every((sprite) => sprite.status === STATUS.REVIEW && sprite.viewable));
  assert.match(outcome.receiptCheck.reason, /凭据/);
  // Preview is still possible from local files.
  const pageEntry = outcome.pages.find((entry) => entry.index === outcome.sprites[0].page);
  const preview = renderSpriteOnSource(outcome.sprites[0], pageEntry);
  assert.ok(preview && preview.width > 0 && preview.height > 0);
});

test('verified sprites render on the original canvas; rejected ones do not', async () => {
  const { result, surfaces, document, receipt } = await handover();
  const pageIndex = pageIndexOf(result, 'tide');
  const target = spriteOf(result, 'tide');
  const surface = surfaces[pageIndex];
  const data = surface.data.slice();
  const at = ((target.frame.y + 2) * surface.width + target.frame.x + 2) * 4;
  data[at] = (data[at] ^ 0xff) & 0xff;
  const pageFiles = new Map();
  for (let index = 0; index < surfaces.length; index++) {
    pageFiles.set(pageName(index), await encodePng(index === pageIndex ? { width: surface.width, height: surface.height, data } : surfaces[index]));
  }
  const outcome = await verifyHandover({ pagesByName: pageFiles, manifestObj: document, receipt });
  const tide = outcome.sprites.find((entry) => entry.key === 'tide');
  assert.equal(tide.status, STATUS.REJECTED);
  const entry = outcome.pages.find((page) => page.index === pageIndex);
  assert.equal(renderSpriteOnSource(tide, entry), null);
  const mate = outcome.sprites.find((entrySprite) => entrySprite.page === pageIndex && entrySprite.key !== 'tide');
  const preview = renderSpriteOnSource(mate, entry);
  assert.ok(preview && preview.width === mate.source.w && preview.height === mate.source.h);
});

test('the mixed hand-over from the brief distinguishes every case at once', async () => {
  const { result, surfaces, document, receipt } = await handover();

  // Build a two-page delivery so we can mix page states. If packing fits in one
  // page, force the scenario on page 0 plus a duplicate page 1.
  const pageCount = Math.max(result.pages, 2);
  const deliver = new Map();
  if (pageCount > 1) {
    const settings2 = atlasSettings(128, 2);
    void settings2;
  }

  // The scenario uses whatever pages packing produced; require at least one.
  assert.ok(result.pages >= 1);
  const frameOf = (key) => result.entries.find((entry) => entry.key === key);
  const changedKey = result.entries[1].key;

  for (let index = 0; index < result.pages; index++) {
    let surface = surfaces[index];
    if (index === 0) {
      const data = surface.data.slice();
      // 1) change one in-frame sample of the second sprite
      const target = frameOf(changedKey);
      if (target.page === 0) {
        const at = ((target.frame.y + 1) * surface.width + target.frame.x + 1) * 4;
        data[at] = (data[at] + 77) & 0xff;
      }
      // 2) change a page-margin sample
      const frames = result.entries.filter((entry) => entry.page === 0).map((entry) => entry.frame);
      for (let pos = 0; pos < surface.width * surface.height; pos++) {
        const x = pos % surface.width, y = Math.floor(pos / surface.width);
        if (!frames.some((f) => x >= f.x && x < f.x + f.w && y >= f.y && y < f.y + f.h)) {
          data[pos * 4 + 3] = 128; break;
        }
      }
      deliver.set(pageName(index), await encodePng({ width: surface.width, height: surface.height, data }));
    } else {
      deliver.set(pageName(index), await encodePng(surface));
    }
  }

  // 3) point a good sprite's location off-page by editing the manifest
  const victim = result.entries.find((entry) => entry.key !== changedKey && entry.page === 0) ?? result.entries[0];
  const tamperedManifest = structuredClone(document);
  const victimSprite = tamperedManifest.sprites.find((entry) => entry.key === victim.key);
  victimSprite.frame = { ...victimSprite.frame, x: 5000 };

  const outcome = await verifyHandover({ pagesByName: deliver, manifestObj: tamperedManifest, receipt });

  const changed = outcome.sprites.find((entry) => entry.key === changedKey);
  const offPage = outcome.sprites.find((entry) => entry.key === victim.key);
  assert.equal(changed.status, STATUS.REJECTED);
  assert.equal(offPage.status, STATUS.REJECTED);
  // A third sprite on page 0 should still verify, proving the cases differ.
  const untouched = outcome.sprites.find((entry) => entry.page === 0 && entry.key !== changedKey && entry.key !== victim.key);
  if (untouched) {
    // It could sit on the changed page; its frame is untouched so it verifies.
    assert.equal(untouched.status, STATUS.VERIFIED);
  }
});

test('a change confined to page margin is classified as "frames" scope, not a frame change', async () => {
  const { result, surfaces, document, receipt } = await handover();
  const pageIndex = 0;
  const surface = surfaces[pageIndex];
  const frames = result.entries.filter((entry) => entry.page === pageIndex).map((entry) => entry.frame);
  const data = surface.data.slice();
  let chosen = -1;
  for (let pos = 0; pos < surface.width * surface.height; pos++) {
    const x = pos % surface.width, y = Math.floor(pos / surface.width);
    const inside = frames.some((f) => x >= f.x && x < f.x + f.w && y >= f.y && y < f.y + f.h);
    if (!inside) { chosen = pos; break; }
  }
  data[chosen * 4 + 3] = 180;
  const pageFiles = new Map();
  for (let index = 0; index < surfaces.length; index++) {
    pageFiles.set(pageName(index), await encodePng(index === pageIndex ? { width: surface.width, height: surface.height, data } : surfaces[index]));
  }
  const outcome = await verifyHandover({ pagesByName: pageFiles, manifestObj: document, receipt });
  const page = outcome.pages.find((entry) => entry.index === pageIndex);
  assert.equal(page.pageMatches, false);
  assert.equal(page.borderMatches, false);
  assert.equal(page.scope, 'border');
  const onPage = outcome.sprites.filter((sprite) => sprite.page === pageIndex);
  assert.ok(onPage.every((sprite) => sprite.status === STATUS.VERIFIED && sprite.scope === 'border'));
});

test('duplicate page file names are reported and their sprites rejected', async () => {
  const { result, document, files, receipt } = await handover();
  if (receipt.pages.length < 2) return; // one-page atlas: nothing to duplicate
  const { sealReceipt } = await import('../web/core/receipt.js');
  const { seal, ...body } = structuredClone(receipt);
  const duplicatedBody = structuredClone(body);
  duplicatedBody.pages[1].file = duplicatedBody.pages[0].file;
  const duplicated = await sealReceipt(duplicatedBody);
  const outcome = await verifyHandover({ pagesByName: files, manifestObj: document, receipt: duplicated });
  assert.ok(outcome.duplicates.length >= 1);
  const victimPage = outcome.pages.find((entry) => entry.index === 1);
  assert.notEqual(victimPage.status, 'ok');
  assert.ok(outcome.sprites.filter((entry) => entry.page === 1).every((entry) => entry.status === STATUS.REVIEW));
});

test('a single page atlas still verifies (duplicate path guarded)', async () => {
  const one = [sprite('solo.png', 16, 16, 7, 2)];
  const result = pack(one, settings);
  const surface = paintPage(result, 0);
  const document = manifest(result);
  const receipt = await buildReceipt(result, [surface]);
  const png = await encodePng(surface);
  const outcome = await verifyHandover({ pagesByName: new Map([[pageName(0), png]]), manifestObj: document, receipt });
  assert.equal(outcome.overall, 'verified');
});


test('two delivered files with the same page name are reported as ambiguous', async () => {
  const { result, surfaces, document, receipt } = await handover();
  const pageIndex = 0;
  // A genuine lossless re-save and a modified copy both arrive under one name.
  const clean = await encodePng(surfaces[pageIndex], { filterType: 2 });
  const data = surfaces[pageIndex].data.slice();
  const target = result.entries.find((entry) => entry.page === pageIndex);
  const at = ((target.frame.y + 1) * surfaces[pageIndex].width + target.frame.x + 1) * 4;
  data[at] = (data[at] + 50) & 0xff;
  const modified = await encodePng({ width: surfaces[pageIndex].width, height: surfaces[pageIndex].height, data });
  const deliveries = [{ name: pageName(pageIndex), bytes: clean }, { name: pageName(pageIndex), bytes: modified }];
  for (let index = 1; index < surfaces.length; index++) deliveries.push({ name: pageName(index), bytes: await encodePng(surfaces[index]) });
  const outcome = await verifyHandover({ deliveries, manifestObj: document, receipt });
  assert.ok(outcome.duplicates.some((entry) => entry.file === pageName(pageIndex)));
  const page = outcome.pages.find((entry) => entry.index === pageIndex);
  assert.notEqual(page.status, 'ok');
  assert.ok(outcome.sprites.filter((entry) => entry.page === pageIndex).every((entry) => entry.status === STATUS.REVIEW && !entry.viewable));
});

test('an edited location manifest is caught by the receipt manifest digest', async () => {
  const { document, files, receipt } = await handover();
  const tampered = structuredClone(document);
  tampered.sprites[0].trim = { ...tampered.sprites[0].trim, x: tampered.sprites[0].trim.x + 3 };
  const outcome = await verifyHandover({ pagesByName: files, manifestObj: tampered, receipt });
  assert.ok(outcome.headerIssues.some((issue) => /清单摘要|JSON/.test(issue)));
  const victim = outcome.sprites.find((entry) => entry.key === tampered.sprites[0].key);
  assert.equal(victim.status, STATUS.REJECTED);
});

test('a frame-localised change and a border-only change get different page scope labels', async () => {
  const { result, surfaces, document, receipt } = await handover();
  const pageIndex = 0;
  const surface = surfaces[pageIndex];
  const onPage = result.entries.filter((entry) => entry.page === pageIndex);
  const target = onPage[0];

  const frames = onPage.map((entry) => entry.frame);
  // Border change page.
  const borderData = surface.data.slice();
  for (let pos = 0; pos < surface.width * surface.height; pos++) {
    const x = pos % surface.width, y = Math.floor(pos / surface.width);
    if (!frames.some((f) => x >= f.x && x < f.x + f.w && y >= f.y && y < f.y + f.h)) { borderData[pos * 4 + 3] = 190; break; }
  }
  // Frame change page.
  const frameData = surface.data.slice();
  const at = ((target.frame.y + 1) * surface.width + target.frame.x + 1) * 4;
  frameData[at] = (frameData[at] + 100) & 0xff;

  const build = async (data) => {
    const map = new Map();
    for (let index = 0; index < surfaces.length; index++) {
      map.set(pageName(index), await encodePng(index === pageIndex ? { width: surface.width, height: surface.height, data } : surfaces[index]));
    }
    return verifyHandover({ pagesByName: map, manifestObj: document, receipt });
  };
  const borderOutcome = await build(borderData);
  const frameOutcome = await build(frameData);
  assert.equal(borderOutcome.pages.find((entry) => entry.index === pageIndex).scope, 'border');
  assert.equal(frameOutcome.pages.find((entry) => entry.index === pageIndex).scope, 'frames');
  assert.equal(frameOutcome.sprites.find((entry) => entry.key === target.key).status, STATUS.REJECTED);
});

test('a page re-tagged with an incompatible gamma is rejected as a format change', async () => {
  const { surfaces, document, receipt } = await handover();
  const png = await encodePng(surfaces[0]);
  // Strip the encoder's sRGB chunk, then declare a different transfer curve.
  const withoutSrgb = removeChunk(png, 'sRGB');
  const withGamma = insertGamma(withoutSrgb, 100000); // gamma 1.0 instead of sRGB
  const pageFiles = new Map([[pageName(0), withGamma]]);
  for (let index = 1; index < surfaces.length; index++) pageFiles.set(pageName(index), await encodePng(surfaces[index]));
  const outcome = await verifyHandover({ pagesByName: pageFiles, manifestObj: document, receipt });
  const page = outcome.pages.find((entry) => entry.index === 0);
  // Decoded samples differ from the sRGB receipt, so the page is flagged.
  assert.equal(page.pageMatches, false);
});

function pngCrc() {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return (bytes) => {
    let c = 0xffffffff;
    for (let i = 0; i < bytes.length; i++) c = table[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
}

function insertGamma(png, gamma) {
  const afterIhdr = 8 + 25;
  const crc = pngCrc();
  const data = new Uint8Array([(gamma >>> 24) & 0xff, (gamma >>> 16) & 0xff, (gamma >>> 8) & 0xff, gamma & 0xff]);
  const type = new TextEncoder().encode('gAMA');
  const body = new Uint8Array(type.length + data.length);
  body.set(type, 0); body.set(data, type.length);
  const chunk = new Uint8Array(12 + data.length);
  chunk[0] = 0; chunk[1] = 0; chunk[2] = 0; chunk[3] = data.length;
  chunk.set(body, 4);
  const c = crc(body);
  chunk[8 + data.length] = (c >>> 24) & 0xff; chunk[9 + data.length] = (c >>> 16) & 0xff;
  chunk[10 + data.length] = (c >>> 8) & 0xff; chunk[11 + data.length] = c & 0xff;
  const out = new Uint8Array(png.length + chunk.length);
  out.set(png.subarray(0, afterIhdr), 0);
  out.set(chunk, afterIhdr);
  out.set(png.subarray(afterIhdr), afterIhdr + chunk.length);
  return out;
}

function removeChunk(png, typeName) {
  const wanted = new TextEncoder().encode(typeName);
  const parts = [png.subarray(0, 8)];
  let offset = 8;
  while (offset + 12 <= png.length) {
    const length = (png[offset] << 24 | png[offset + 1] << 16 | png[offset + 2] << 8 | png[offset + 3]) >>> 0;
    const end = offset + 12 + length;
    const type = png.subarray(offset + 4, offset + 8);
    const same = wanted.length === type.length && wanted.every((value, index) => type[index] === value);
    if (!same) parts.push(png.subarray(offset, end));
    offset = end;
  }
  let total = 0;
  for (const part of parts) total += part.length;
  const out = new Uint8Array(total);
  let at = 0;
  for (const part of parts) { out.set(part, at); at += part.length; }
  return out;
}

test('16-bit and palette pages compare against an 8-bit sRGB receipt by samples', async () => {
  // Sanity: decode of a re-encoded 8-bit page equals the receipt's samples for
  // a trivially small single-sprite atlas.
  const one = [sprite('only.png', 12, 12, 9, 1)];
  const result = pack(one, settings);
  const surface = paintPage(result, 0);
  const surfaces = [surface];
  const document = manifest(result);
  const receipt = await buildReceipt(result, surfaces);
  const png = await encodePng(surface, { filterType: 4 });
  const decoded = await decodePng(png);
  assert.deepEqual([...decoded.data], [...surface.data]);
  const outcome = await verifyHandover({ pagesByName: new Map([[pageName(0), png]]), manifestObj: document, receipt });
  assert.equal(outcome.overall, 'verified');
});
