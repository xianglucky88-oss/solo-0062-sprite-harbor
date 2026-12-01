// Sample-level digests for delivered atlas pages.
//
// The receiver compares *decoded samples*, never raw file bytes, so a lossless
// re-save (different zlib strategy, different row filters, or extra ancillary
// chunks) still matches. The comparison rule is the one the hand-over expects:
//   - alpha always has to match;
//   - RGB has to match wherever alpha is non-zero;
//   - RGB under alpha 0 is irrelevant and is normalised away.
//
// Digests are SHA-256 over a canonical byte serialisation that includes the
// geometry (page size and frame rectangle), so the same samples bytes only
// match when they land in the same place. A whole-page digest localises page
// changes at the page level; per-frame digests localise them to sprites.
import { sha256Hex } from './hash.js';

export const ALGORITHM = 'sha256-normalized-rgba-v1';

const encoder = new TextEncoder();

function prefix(text) {
  return encoder.encode(`${ALGORITHM}|${text}\n`);
}

// Normalise one RGBA pixel: alpha 0 loses its colour, everything else is kept.
function normalizeInto(out, at, data, index) {
  const a = data[index + 3];
  if (a === 0) {
    out[at] = 0; out[at + 1] = 0; out[at + 2] = 0; out[at + 3] = 0;
  } else {
    out[at] = data[index]; out[at + 1] = data[index + 1];
    out[at + 2] = data[index + 2]; out[at + 3] = a;
  }
}

export function frameInBounds(frame, width, height) {
  return Number.isInteger(frame.x) && Number.isInteger(frame.y) &&
    Number.isInteger(frame.w) && Number.isInteger(frame.h) &&
    frame.w > 0 && frame.h > 0 &&
    frame.x >= 0 && frame.y >= 0 &&
    frame.x + frame.w <= width && frame.y + frame.h <= height;
}

// Canonical normalised bytes for a frame rectangle. Throws on out-of-bounds so
// callers never silently hash the wrong region.
export function frameBytes(data, width, height, frame) {
  if (!frameInBounds(frame, width, height)) throw new Error('帧矩形超出页面范围，无法取样。');
  const out = new Uint8Array(frame.w * frame.h * 4);
  let at = 0;
  for (let y = frame.y; y < frame.y + frame.h; y++) {
    for (let x = frame.x; x < frame.x + frame.w; x++) {
      normalizeInto(out, at, data, (y * width + x) * 4);
      at += 4;
    }
  }
  return out;
}

export function frameGeometryLabel(frame) {
  return `${frame.x},${frame.y},${frame.w},${frame.h}`;
}

export async function frameDigest(data, width, height, frame) {
  const bytes = frameBytes(data, width, height, frame);
  return sha256Hex(concat(prefix(`frame|${width}x${height}|${frameGeometryLabel(frame)}|`), bytes));
}

export function pageBytes(data, width, height) {
  const out = new Uint8Array(width * height * 4);
  let at = 0;
  for (let i = 0; i < width * height; i++) {
    normalizeInto(out, at, data, i * 4);
    at += 4;
  }
  return out;
}

export async function pageDigest(data, width, height) {
  const bytes = pageBytes(data, width, height);
  return sha256Hex(concat(prefix(`page|${width}x${height}|`), bytes));
}

// Positions outside the union of the given frames (the page margin / gaps).
export function borderPositions(width, height, frames) {
  const covered = new Uint8Array(width * height);
  for (const frame of frames) {
    if (!frameInBounds(frame, width, height)) continue;
    for (let y = frame.y; y < frame.y + frame.h; y++) {
      covered.fill(1, y * width + frame.x, y * width + frame.x + frame.w);
    }
  }
  const positions = [];
  for (let i = 0; i < covered.length; i++) if (!covered[i]) positions.push(i);
  return positions;
}

// Canonical geometry label for a set of frames, so the border digest is tied to
// exactly which regions were considered "inside a sprite".
export function framesLabel(frames) {
  return [...frames]
    .map((frame) => frameGeometryLabel(frame))
    .sort()
    .join(';');
}

// Digest of every sample that lies outside all frames. Used to tell an edit in
// the page margin apart from an edit inside a sprite frame.
export async function borderDigest(data, width, height, frames) {
  const positions = borderPositions(width, height, frames);
  const out = new Uint8Array(positions.length * 4);
  let at = 0;
  for (const position of positions) {
    normalizeInto(out, at, data, position * 4);
    at += 4;
  }
  return sha256Hex(concat(prefix(`border|${width}x${height}|${framesLabel(frames)}|`), out));
}

function concat(a, b) {
  const out = new Uint8Array(a.length + b.length);
  out.set(a, 0); out.set(b, a.length);
  return out;
}
