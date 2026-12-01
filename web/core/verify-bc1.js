import { decodeDds } from './dds.js';
import { TOLERANCE } from './bc1.js';
import { clampCoordinate } from './clamp.js';

// Independent acceptance check.  Decode the bytes that are actually delivered
// (not the in-memory encoder state), then compare:
//   * every opaque sample must be fully opaque and within the RGB tolerance,
//   * every transparent sample must stay transparent,
// for both the frame and the surrounding bleed.
export function verifyPage(compressed, page) {
  const decoded = decodeDds(compressed.pages[page].dds);
  const problems = [];
  for (const entry of compressed.entries) {
    if (entry.page !== page) continue;
    // Compression applies only to the bleed-inclusive rectangle that was
    // actually placed (possibly widened to whole blocks).
    const { slot, rect, image, frame } = entry;
    for (let y = slot.y; y < slot.y + entry.h; y++)
      for (let x = slot.x; x < slot.x + entry.w; x++) {
        const sx = rect.x + clampCoordinate(x - frame.x, rect.w);
        const sy = rect.y + clampCoordinate(y - frame.y, rect.h);
        const from = (sy * image.width + sx) * 4, to = (y * decoded.width + x) * 4;
        const sourceAlpha = image.data[from + 3], alpha = decoded.data[to + 3];
        if (sourceAlpha === 0) {
          if (alpha !== 0) problems.push({ key: entry.key, x, y, reason: '透明样本解码后不透明' });
          continue;
        }
        if (alpha !== 255) { problems.push({ key: entry.key, x, y, reason: '不透明样本解码后 Alpha 不为 255' }); continue; }
        for (let c = 0; c < 3; c++) {
          const error = Math.abs(decoded.data[to + c] - image.data[from + c]);
          if (error > TOLERANCE) { problems.push({ key: entry.key, x, y, channel: 'rgb'[c], error }); break; }
        }
      }
  }
  return problems;
}
