// The receiving receipt (收图凭据).
//
// The sender's workbench writes one receipt next to the exported pages and the
// location manifest. It is self-contained: it names every page file, carries
// the SHA-256 of the canonical manifest, and pins a sample digest for every
// delivered page and every sprite frame. The receiver only needs the delivered
// files plus this receipt — no sender state, no original artwork.
//
// An HMAC over the canonical descriptor gives the receiver a way to notice a
// receipt that was edited outside the workbench (or corrupted in transit). It is
// an integrity seal for a cooperative hand-over, not a claim of third-party
// authorship.
import { manifest } from './manifest.js';
import { pageName } from './page-name.js';
import { ALGORITHM, borderDigest, frameDigest, pageDigest } from './digest.js';
import { hmacSha256Hex, sha256Hex, stableStringify } from './hash.js';

export const RECEIPT_KIND = 'sprite-harbor-receipt';
export const RECEIPT_VERSION = 1;

// Build key: fixed so any copy of the receiver can check the seal offline.
// Rotating it would invalidate older receipts, so it is versioned by keyId.
const SEAL_KEY = 'sprite-harbor/receipt-seal/2026-12/v1';
const SEAL_KEY_ID = 'sprite-harbor-2026-12';

export function manifestDigestOf(manifestObject) {
  return sha256Hex(new TextEncoder().encode(stableStringify(manifestObject)));
}

/**
 * Build a receipt matching the current packing result.
 * @param result   output of pack()
 * @param surfaces array of decoded page surfaces (same order as pages), each
 *                 {width,height,data} exactly matching what will be exported.
 * @param options  { createdAt }
 */
export async function buildReceipt(result, surfaces, options = {}) {
  const document = manifest(result);
  const createdAt = options.createdAt ?? new Date().toISOString();
  const pages = [];
  for (let index = 0; index < surfaces.length; index++) {
    const surface = surfaces[index];
    if (surface.width !== result.size || surface.height !== result.size) {
      throw new Error('页尺寸与图集设置不一致，无法生成凭据。');
    }
    const pageFrames = document.sprites.filter((sprite) => sprite.page === index && !sprite.empty).map((sprite) => sprite.frame);
    pages.push({
      index,
      file: pageName(index),
      width: surface.width,
      height: surface.height,
      colorType: 6,
      bitDepth: 8,
      srgb: 'srgb',
      digest: await pageDigest(surface.data, surface.width, surface.height),
      borderDigest: await borderDigest(surface.data, surface.width, surface.height, pageFrames),
    });
  }

  const sprites = [];
  for (const entry of document.sprites) {
    const surface = surfaces[entry.page];
    if (!surface) throw new Error(`精灵 ${entry.key} 所在的页不存在。`);
    sprites.push({
      key: entry.key,
      page: entry.page,
      frame: { ...entry.frame },
      source: { ...entry.source },
      trim: { ...entry.trim },
      empty: entry.empty,
      digest: await frameDigest(surface.data, surface.width, surface.height, entry.frame),
    });
  }

  const body = {
    kind: RECEIPT_KIND,
    version: RECEIPT_VERSION,
    algorithm: ALGORITHM,
    createdAt,
    size: result.size,
    bleed: result.bleed,
    manifest: { file: 'sprites.json', sha256: await manifestDigestOf(document) },
    pages,
    sprites,
  };
  const signature = await hmacSha256Hex(SEAL_KEY, stableStringify(body));
  return { ...body, seal: { algorithm: 'HMAC-SHA-256', keyId: SEAL_KEY_ID, value: signature } };
}

// Seal a receipt body (used when transforming a receipt during tests/tools).
export async function sealReceipt(body) {
  const signature = await hmacSha256Hex(SEAL_KEY, stableStringify(body));
  return { ...body, seal: { algorithm: 'HMAC-SHA-256', keyId: SEAL_KEY_ID, value: signature } };
}

export async function verifyReceiptSeal(receipt) {
  if (!receipt || typeof receipt !== 'object') return { ok: false, reason: '凭据不是 JSON 对象。' };
  if (receipt.kind !== RECEIPT_KIND) return { ok: false, reason: '凭据类型不符。' };
  if (receipt.version !== RECEIPT_VERSION) return { ok: false, reason: `不支持的凭据版本 ${receipt.version}。` };
  if (!receipt.seal || receipt.seal.algorithm !== 'HMAC-SHA-256' || receipt.seal.keyId !== SEAL_KEY_ID) {
    return { ok: false, reason: '凭据缺少可校验的封印。' };
  }
  const { seal, ...body } = receipt;
  const expected = await hmacSha256Hex(SEAL_KEY, stableStringify(body));
  if (expected !== seal.value) return { ok: false, reason: '凭据封印与内容不符（可能被改动或损坏）。' };
  if (receipt.algorithm !== ALGORITHM) return { ok: false, reason: `不支持的取样算法 ${receipt.algorithm}。` };
  if (!Array.isArray(receipt.pages) || !Array.isArray(receipt.sprites)) return { ok: false, reason: '凭据缺少页或精灵清单。' };
  return { ok: true };
}

export function receiptFileName() {
  return 'sprite-receipt.json';
}
