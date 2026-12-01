// Receiver-side verification.
//
// Given the delivered PNG pages, the location manifest (JSON) and the sender's
// receipt, decide for every sprite whether it can be trusted, and explain each
// failure without ever letting a wrong claim vouch for itself.
//
// Verification stages:
//   1. Receipt seal   — the receipt itself must be internally consistent.
//   2. Page inventory — for each receipt page, find the delivered file by name,
//                       decode it, and compare dimensions and the full-page
//                       decoded-sample digest.
//   3. Geometry / manifest — a sprite is only considered if the receipt, the
//                       manifest and the actual page all agree on its frame
//                       rectangle and source size, and the frame lies on the page.
//                       A frame that points off-page is rejected even if a
//                       matching digest was supplied for it.
//   4. Frame samples  — compare the decoded frame samples against the receipt.
//
// A sprite that fails any stage is rejected. A sprite that can be verified is
// marked verified and remains viewable on the original canvas. When a page is
// missing, undecodable or the wrong size, every sprite on that page is marked
// affected. When a single frame's samples changed, only that sprite is rejected
// and its page-mates stay verified and viewable.
import { pageName } from './page-name.js';
import { frameDigest, frameInBounds, pageDigest, borderDigest } from './digest.js';
import { decodePng, PngError } from './png.js';
import { verifyReceiptSeal, manifestDigestOf } from './receipt.js';

const PAGE_OK = 'ok';
const PAGE_MISSING = 'missing';
const PAGE_UNDECODABLE = 'undecodable';
const PAGE_SIZE = 'size';

export const STATUS = {
  VERIFIED: 'verified',
  REJECTED: 'rejected',
  REVIEW: 'review',
};

/**
 * @param deliveries   Array<{ name: string, bytes: Uint8Array }> delivered PNG files
 *                     (several may share a name if the batch was mixed up)
 * @param manifestObj  parsed sprites.json (may be null)
 * @param receipt      parsed receipt (may be null)
 * @returns {Promise<{overall, hasReceipt, receiptCheck, pages, sprites, manifest}>}
 */
export async function verifyHandover({ deliveries, pagesByName, manifestObj, receipt }) {
  const files = deliveries ?? [...(pagesByName ?? new Map())].map(([name, bytes]) => ({ name, bytes }));
  const receiptCheck = receipt ? await verifyReceiptSeal(receipt) : { ok: false, reason: '没有提供收图凭据。' };
  const hasReceipt = Boolean(receipt);

  if (!hasReceipt) {
    return noReceiptResult({ deliveries: files, manifestObj });
  }
  if (!receiptCheck.ok) {
    return {
      overall: 'unverified', hasReceipt: true, receiptCheck,
      pages: await inventoryOnlyPages(files), sprites: [], unexpected: [], duplicates: [], headerIssues: [],
      manifest: manifestObj, size: null,
    };
  }

  // --- Receipt cross-checks against the manifest -------------------------
  const receiptSprites = new Map(receipt.sprites.map((sprite) => [sprite.key, sprite]));
  const receiptPages = new Map(receipt.pages.map((page) => [page.index, page]));
  const manifestSprites = new Map((manifestObj?.sprites ?? []).map((sprite) => [sprite.key, sprite]));
  const size = receipt.size;

  // Group delivered files by name. A page that arrives more than once cannot be
  // authenticated: which copy is the delivery is unknowable from local files.
  const byName = new Map();
  for (const file of files) {
    if (!byName.has(file.name)) byName.set(file.name, []);
    byName.get(file.name).push(file);
  }

  // --- Decode pages -------------------------------------------------------
  const pages = [];
  const claimed = new Set();
  for (const page of [...receipt.pages].sort((a, b) => a.index - b.index)) {
    pages.push(await decodePageForReceipt({ page, copies: byName.get(page.file) ?? [], claimed, receipt }));
  }

  const unexpected = files.map((file) => file.name).filter((name) => !claimed.has(name));
  const duplicates = [...byName.entries()]
    .filter(([, copies]) => copies.length > 1)
    .map(([name, copies]) => ({ file: name, count: copies.length, reason: `收到 ${copies.length} 份名为 ${name} 的页，无法确定哪一份是交付页。` }));

  // --- Per-sprite verification -------------------------------------------
  const sprites = [];
  for (const expected of receipt.sprites) {
    sprites.push(await verifySprite({ expected, receiptPages, manifestSprites, pages }));
  }
  // Sprites only present in the manifest (e.g. injected by an edited JSON).
  for (const [key, sprite] of manifestSprites) {
    if (receiptSprites.has(key)) continue;
    sprites.push({
      key, status: STATUS.REJECTED, page: sprite.page, frame: sprite.frame,
      reasons: ['定位 JSON 中的该精灵不在收图凭据里。'], viewable: false, source: sprite.source, trim: sprite.trim, empty: sprite.empty,
    });
  }

  // Manifest integrity: the receipt pins the SHA-256 of the canonical manifest.
  const manifestIssues = [];
  if (!manifestObj) manifestIssues.push('缺少定位 JSON（sprites.json）。');
  else {
    const actualManifestDigest = await manifestDigestOf(manifestObj);
    if (receipt.manifest?.sha256 && actualManifestDigest !== receipt.manifest.sha256) {
      manifestIssues.push('定位 JSON 与凭据记录的清单摘要不符（JSON 被改动或与凭据不配套）。');
    }
    if (manifestObj.size !== receipt.size) manifestIssues.push(`定位 JSON 图集边长 ${manifestObj.size} 与凭据 ${receipt.size} 不一致。`);
    if (manifestObj.bleed !== receipt.bleed) manifestIssues.push(`定位 JSON 外扩 ${manifestObj.bleed} 与凭据 ${receipt.bleed} 不一致。`);
    if (!Array.isArray(manifestObj.pages) || manifestObj.pages.length !== receipt.pages.length) manifestIssues.push('定位 JSON 页数与凭据不一致。');
  }

  const overall = summarize(sprites, pages) === 'verified' && manifestIssues.length === 0 ? 'verified' : 'issues';
  return {
    overall, hasReceipt: true, receiptCheck, pages, unexpected, duplicates, headerIssues: manifestIssues,
    sprites, manifest: manifestObj, size,
  };
}

function formatIssue(image) {
  if (image.colorType !== 6) return `色彩类型为 ${image.colorType}，要求 6（RGBA）。`;
  if (image.bitDepth !== 8) return `位深为 ${image.bitDepth}，要求 8 位。`;
  return null;
}

// Decode the delivered copy of one receipt page and classify it.
async function decodePageForReceipt({ page, copies, claimed, receipt }) {
  const entry = {
    index: page.index, file: page.file, expected: { width: page.width, height: page.height },
    status: PAGE_OK, reason: null, actual: null,
  };
  claimed.add(page.file);
  if (copies.length === 0) {
    entry.status = PAGE_MISSING;
    entry.reason = `缺少页 ${page.file}。`;
    return entry;
  }
  if (copies.length > 1) {
    entry.status = PAGE_UNDECODABLE;
    entry.reason = `收到 ${copies.length} 份名为 ${page.file} 的页，无法确定哪一份是交付页。`;
    return entry;
  }
  let image;
  try {
    image = await decodePng(copies[0].bytes);
  } catch (error) {
    entry.status = PAGE_UNDECODABLE;
    entry.reason = error instanceof PngError ? `无法解码 ${page.file}：${error.message}` : `无法解码 ${page.file}。`;
    return entry;
  }
  entry.actual = { width: image.width, height: image.height };
  if (image.width !== page.width || image.height !== page.height) {
    entry.status = PAGE_SIZE;
    entry.reason = `${page.file} 尺寸为 ${image.width}×${image.height}，凭据要求 ${page.width}×${page.height}。`;
    return entry;
  }
  entry.pixels = image.data;
  entry.colorType = image.colorType;
  entry.bitDepth = image.bitDepth;
  entry.srgb = image.srgb;
  // The page must still decode to the agreed 8-bit sRGB RGBA samples. A file
  // that only agrees after colour-space normalisation is not the same page.
  const problem = formatIssue(image);
  if (problem) {
    entry.status = PAGE_UNDECODABLE;
    entry.reason = `${page.file} 不是八位 sRGB RGBA 页：${problem}`;
    return entry;
  }
  const digest = await pageDigest(image.data, image.width, image.height);
  entry.pageMatches = digest === page.digest;
  if (!entry.pageMatches) {
    entry.reason = `${page.file} 的整页样本与凭据不符。`;
    const pageFrames = receipt.sprites.filter((sprite) => sprite.page === page.index && !sprite.empty).map((sprite) => sprite.frame);
    const allFramesOnPage = pageFrames.every((frame) => frameInBounds(frame, image.width, image.height));
    if (allFramesOnPage && page.borderDigest) {
      entry.borderMatches = (await borderDigest(image.data, image.width, image.height, pageFrames)) === page.borderDigest;
      // Border unchanged => the difference sits inside a sprite frame.
      // Border changed  => the difference sits in the page margin.
      entry.scope = entry.borderMatches ? 'frames' : 'border';
    } else {
      entry.scope = 'page';
    }
  } else {
    entry.scope = 'none';
  }
  return entry;
}

async function verifySprite({ expected, receiptPages, manifestSprites, pages }) {
  const base = {
    key: expected.key,
    page: expected.page,
    frame: expected.frame ? { ...expected.frame } : null,
    source: expected.source ? { ...expected.source } : null,
    trim: expected.trim ? { ...expected.trim } : null,
    empty: expected.empty,
    receipt: expected,
    reasons: [],
  };
  const reject = (reason) => ({ ...base, status: STATUS.REJECTED, viewable: false, reasons: [...base.reasons, reason] });

  const manifestSprite = manifestSprites.get(expected.key);
  const page = receiptPages.get(expected.page);
  if (!page) return reject(`凭据中不存在第 ${expected.page + 1} 页。`);

  const pageEntry = pages.find((entry) => entry.index === expected.page);
  if (!pageEntry || pageEntry.status !== PAGE_OK) {
    // The page itself is unavailable (missing / undecodable / wrong size /
    // duplicated). Every sprite on it is affected but cannot be individually
    // confirmed, so it goes to review rather than being called wrong.
    return { ...base, status: STATUS.REVIEW, viewable: false, pageStatus: pageEntry?.status ?? PAGE_MISSING,
      reasons: [...base.reasons, pageEntry?.reason ?? `第 ${expected.page + 1} 页不可用。`] };
  }

  // Geometry must be attested by the receipt AND by the manifest.
  if (!manifestSprite) return reject('定位 JSON 中没有该精灵。');
  if (manifestSprite.page !== expected.page) {
    return reject(`定位 JSON 把该精灵放在第 ${manifestSprite.page + 1} 页，凭据写的是第 ${expected.page + 1} 页。`);
  }
  const geometryIssue = compareGeometry(expected, manifestSprite);
  if (geometryIssue) return reject(geometryIssue);
  if (!frameInBounds(expected.frame, page.width, page.height)) {
    return reject(`帧矩形 ${rectLabel(expected.frame)} 超出 ${page.width}×${page.height} 页范围。`);
  }
  if (expected.source && (expected.source.w < 1 || expected.source.h < 1)) {
    return reject('原画布尺寸无效。');
  }

  if (!pageEntry.pageMatches) {
    // The page-level digest differs; fall back to the per-frame comparison to
    // localise the change and keep clean frames verifiable.
    const actual = await frameDigest(pageEntry.pixels, page.width, page.height, expected.frame);
    if (actual !== expected.digest) {
      return { ...base, status: STATUS.REJECTED, viewable: false, pageStatus: 'frame', scope: 'frames',
        reasons: [...base.reasons, `精灵 ${expected.key} 的帧内样本与凭据不符。`] };
    }
    const where = pageEntry.scope === 'frames' ? '某个精灵帧内' : pageEntry.scope === 'border' ? '帧外空白区' : '整页其他位置';
    return {
      ...base, status: STATUS.VERIFIED, viewable: true, pageStatus: 'frame', scope: pageEntry.scope ?? 'page',
      note: `精灵 ${expected.key} 的帧样本一致；同一页 ${page.file} 在${where}有改动，该页整体已标差异。`,
    };
  }

  const actual = await frameDigest(pageEntry.pixels, page.width, page.height, expected.frame);
  if (actual !== expected.digest) {
    return { ...base, status: STATUS.REJECTED, viewable: false, pageStatus: 'frame',
      reasons: [...base.reasons, `精灵 ${expected.key} 的帧内样本与凭据不符。`] };
  }
  return { ...base, status: STATUS.VERIFIED, viewable: true, pageStatus: 'ok', reasons: [] };
}

function compareGeometry(expected, manifestSprite) {
  const a = expected.frame, b = manifestSprite.frame;
  if (!b || !Number.isInteger(b.x) || !Number.isInteger(b.y) || !Number.isInteger(b.w) || !Number.isInteger(b.h)) {
    return '定位 JSON 的帧矩形无效。';
  }
  if (a.x !== b.x || a.y !== b.y || a.w !== b.w || a.h !== b.h) {
    return `定位 JSON 的帧矩形 ${rectLabel(b)} 与凭据 ${rectLabel(a)} 不一致。`;
  }
  if (Boolean(manifestSprite.empty) !== Boolean(expected.empty)) return '定位 JSON 的空帧标记与凭据不一致。';
  const ea = expected.trim, eb = manifestSprite.trim;
  if (!eb || !ea) return null;
  if (ea.x !== eb.x || ea.y !== eb.y || ea.w !== eb.w || ea.h !== eb.h) {
    return `定位 JSON 的裁边偏移与凭据不一致。`;
  }
  const sa = expected.source, sb = manifestSprite.source;
  if (!sb || !sa) return '定位 JSON 缺少原画布尺寸。';
  if (sa.w !== sb.w || sa.h !== sb.h) return `定位 JSON 的原画布尺寸与凭据不一致。`;
  return null;
}

function rectLabel(frame) {
  return frame ? `(${frame.x},${frame.y}) ${frame.w}×${frame.h}` : '缺失';
}

function summarize(sprites, pages) {
  const bad = pages.some((page) => page.status !== PAGE_OK) || sprites.some((sprite) => sprite.status !== STATUS.VERIFIED);
  return bad ? 'issues' : 'verified';
}

// --- No-receipt fallback: legacy deliveries still open and preview. --------

function noReceiptResult({ deliveries, manifestObj }) {
  return inventoryOnlyPages(deliveries).then((resolved) => {
    const sprites = [];
    const seen = new Map();
    for (const entry of resolved) seen.set(entry.file, entry);
    for (const sprite of manifestObj?.sprites ?? []) {
      const pageEntry = seen.get(pageName(sprite.page));
      const usable = pageEntry && pageEntry.status === PAGE_OK;
      sprites.push({
        key: sprite.key, page: sprite.page, frame: sprite.frame, source: sprite.source, trim: sprite.trim,
        empty: sprite.empty, status: STATUS.REVIEW, viewable: usable,
        reasons: ['缺少收图凭据，无法核验。'], pageStatus: usable ? 'ok' : pageEntry?.status ?? PAGE_MISSING,
      });
    }
    return {
      overall: 'unverified', hasReceipt: false,
      receiptCheck: { ok: false, reason: '没有提供收图凭据，仅可打开与预览。' },
      pages: resolved, unexpected: [], duplicates: [], headerIssues: [], sprites,
      manifest: manifestObj, size: manifestObj?.size ?? null,
    };
  });
}

// Inventory used when a receipt exists but cannot be trusted: still show what
// was delivered, but mark nothing as verified.
async function inventoryOnlyPages(deliveries) {
  const pages = [];
  for (const delivery of deliveries) {
    const entry = { index: null, file: delivery.name, expected: null, status: PAGE_OK, reason: null, actual: null };
    try {
      const image = await decodePng(delivery.bytes);
      entry.actual = { width: image.width, height: image.height };
      entry.pixels = image.data;
    } catch {
      entry.status = PAGE_UNDECODABLE;
      entry.reason = `无法解码 ${delivery.name}。`;
    }
    pages.push(entry);
  }
  pages.sort((a, b) => a.file.localeCompare(b.file));
  pages.forEach((entry, index) => { entry.index = index; });
  return pages;
}

// --- Preview compositing ---------------------------------------------------

/**
 * Paint a verified sprite back onto a transparent canvas of its original size,
 * using only local delivery files: take the frame rectangle from the page and
 * place it at the manifest's trim offset. Returns null when the sprite is not
 * viewable.
 */
export function renderSpriteOnSource(sprite, pageEntry) {
  if (!sprite.viewable || !pageEntry || !pageEntry.pixels) return null;
  const source = sprite.source ?? { w: sprite.frame?.w ?? 1, h: sprite.frame?.h ?? 1 };
  const trim = sprite.trim ?? { x: 0, y: 0, w: sprite.frame?.w ?? 1, h: sprite.frame?.h ?? 1 };
  const width = Math.max(1, source.w), height = Math.max(1, source.h);
  const out = new Uint8ClampedArray(width * height * 4);
  if (sprite.empty || !sprite.frame) return { width, height, data: out };
  const pageWidth = pageEntry.actual?.width ?? pageEntry.expected?.width;
  const { frame } = sprite;
  for (let y = 0; y < frame.h; y++) {
    const destY = trim.y + y;
    if (destY < 0 || destY >= height) continue;
    for (let x = 0; x < frame.w; x++) {
      const destX = trim.x + x;
      if (destX < 0 || destX >= width) continue;
      const from = ((frame.y + y) * pageWidth + (frame.x + x)) * 4;
      const to = (destY * width + destX) * 4;
      out[to] = pageEntry.pixels[from];
      out[to + 1] = pageEntry.pixels[from + 1];
      out[to + 2] = pageEntry.pixels[from + 2];
      out[to + 3] = pageEntry.pixels[from + 3];
    }
  }
  return { width, height, data: out };
}

