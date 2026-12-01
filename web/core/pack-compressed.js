import { atlasItems } from './items.js';
import { packingOrder } from './order.js';
import { stackBlocks, blockKey, blockPixels } from './stack-bc1.js';
import { semiTransparentAssets } from './alpha-opaque.js';
import { encodeBlock } from './bc1.js';
import { encodeDds } from './dds.js';
import { verifyPage } from './verify-bc1.js';

export function packCompressed(assets, settings) {
  const bad = semiTransparentAssets(assets);
  if (bad.length) throw new Error(`以下素材含半透明样本，BC1 只接受 Alpha 为 0 或 255：${bad.join('、')}`);

  const result = stackBlocks(packingOrder(atlasItems(assets, settings)), settings);
  let pageCount = 0;
  for (const entry of result.entries) pageCount = Math.max(pageCount, entry.page + 1);
  result.pages = Array.from({ length: pageCount }, () => ({ blocks: new Map() }));

  const failures = [];
  for (const entry of result.entries) {
    for (let by = entry.slot.y; by < entry.slot.y + entry.slot.h; by += 4)
      for (let bx = entry.slot.x; bx < entry.slot.x + entry.slot.w; bx += 4) {
        const block = encodeBlock(blockPixels(entry, bx, by));
        if (block) result.pages[entry.page].blocks.set(blockKey(bx >> 2, by >> 2), block);
        else failures.push({ key: entry.key, x: bx, y: by });
      }
  }

  if (failures.length)
    throw new Error(`BC1 无解：${failures.map(f => `${f.key} 的块 (${f.x},${f.y})`).join('；')}。整批未交付。`);

  result.failures = [];
  for (const index of result.pages.keys())
    result.pages[index].dds = encodeDds(result.size, result.pages[index].blocks);

  const problems = [];
  for (let index = 0; index < result.pages.length; index++) problems.push(...verifyPage(result, index));
  if (problems.length) {
    const unique = problems.slice(0, 8).map(p => `${p.key}@(${p.x},${p.y})${p.reason ? ' ' + p.reason : ` Δ${p.channel}=${p.error}`}`);
    throw new Error(`解码核对未通过：${unique.join('；')}${problems.length > 8 ? ' 等' : ''}。整批未交付。`);
  }
  return result;
}
