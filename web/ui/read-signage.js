import { decodePng } from '../core/png.js';
import { assetKey } from '../core/keys.js';
import { normalConvention } from '../core/normal-map.js';

const NORMAL_SUFFIX = /(?:[-_.](?:normal|normals|n))$/i;

function stem(name) {
  return name.replace(/\.png$/i, '');
}

// Decodes PNG bytes directly instead of going through a canvas: canvas
// rendering would colour-manage and premultiply, which would corrupt the
// normal readings.
async function decodeFile(file) {
  if (file.size > 20_000_000) throw new Error(`${file.name} 超过 20 MB。`);
  return decodePng(new Uint8Array(await file.arrayBuffer()));
}

// Pairs colour PNGs with normal PNGs by base name. Normal files may carry a
// `-normal`, `_normal`, `-n` or `_n` suffix.
export async function readSignageBatch({ colors, normals, green = 'up', overrides = '' }) {
  const colourFiles = [...(colors || [])];
  const normalFiles = [...(normals || [])];
  if (!colourFiles.length || !normalFiles.length) throw new Error('请同时导入颜色稿和法线稿。');
  if (colourFiles.length > 32 || normalFiles.length > 32) throw new Error('一次最多导入 32 张招牌。');

  const conventions = new Map();
  for (const line of String(overrides || '').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const [rawKey, rawValue] = trimmed.split('=');
    if (!rawKey || !rawValue) throw new Error(`逐素材约定格式应为“素材名=向上”或“素材名=向下”：${line}`);
    conventions.set(assetKey(rawKey), normalConvention(rawValue.trim()));
  }
  const fallback = normalConvention(green);

  const colourByKey = new Map();
  for (const file of colourFiles) {
    const key = assetKey(stem(file.name));
    if (colourByKey.has(key)) throw new Error(`颜色稿素材名重复：${key}`);
    // The PNG decoder expands every 8-bit colour type to RGBA, so palette and
    // RGB colour art also arrive with a usable alpha channel.
    colourByKey.set(key, { name: file.name, image: await decodeFile(file) });
  }

  const normalByKey = new Map();
  for (const file of normalFiles) {
    const key = assetKey(stem(file.name).replace(NORMAL_SUFFIX, ''));
    if (normalByKey.has(key)) throw new Error(`法线稿素材名重复：${key}`);
    normalByKey.set(key, { name: file.name, image: await decodeFile(file) });
  }

  const missing = [...colourByKey.keys()].filter(key => !normalByKey.has(key));
  const extra = [...normalByKey.keys()].filter(key => !colourByKey.has(key));
  if (missing.length) throw new Error(`以下颜色稿没有配对法线稿：${missing.join('、')}`);
  if (extra.length) throw new Error(`以下法线稿没有配对颜色稿：${extra.join('、')}`);

  return [...colourByKey.entries()].map(([key, colour]) => {
    const normal = normalByKey.get(key);
    return {
      name: key,
      color: colour.image,
      normal: normal.image,
      green: conventions.get(key) ?? fallback,
    };
  });
}
