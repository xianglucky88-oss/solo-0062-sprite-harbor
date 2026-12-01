// 离线纹理页仓库：从空缓存开始，按取样点惰性加载所需 PNG。
// 缓存命中不产生新的文件读取；仓库内永远只保留单页 128×128 纹理，不拼整图。
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { decodePng } from './png-codec.js';
import { MANIFEST_NAME } from './manifest.js';
import { PAGE_SIZE } from './surface.js';

export class TileStore {
  #dir;
  #manifest;
  #cache = new Map();
  #readCount = 0;

  constructor(dir, manifest) {
    if (manifest.pageSize !== PAGE_SIZE) throw new Error(`清单页边长不是 ${PAGE_SIZE} 像素。`);
    this.#dir = dir;
    this.#manifest = manifest;
  }

  static async open(dir) {
    const buffer = await readFile(join(dir, MANIFEST_NAME));
    const manifest = JSON.parse(buffer.toString('utf8'));
    if (manifest.version !== 1 || manifest.kind !== 'periodic-tiles') throw new Error('定位清单格式不受支持。');
    return new TileStore(dir, manifest);
  }

  get pageSize() { return this.#manifest.pageSize; }
  get readCount() { return this.#readCount; }
  resetReadCount() { this.#readCount = 0; }
  clearCache() { this.#cache.clear(); }

  entry(key) {
    const entry = this.#manifest.assets[key];
    if (!entry) throw new Error(`定位清单中找不到素材：${key}`);
    return entry;
  }

  async #load(key, index) {
    const cacheKey = `${key}\u0000${index}`;
    const cached = this.#cache.get(cacheKey);
    if (cached) return cached;
    const entry = this.entry(key);
    const info = entry.pages.find(page => page.index === index);
    if (!info) throw new Error(`素材 ${key} 缺少第 ${index} 页。`);
    this.#readCount++;
    const image = decodePng(await readFile(join(this.#dir, info.file)));
    if (image.width !== this.#manifest.pageSize || image.height !== this.#manifest.pageSize) {
      throw new Error(`页文件 ${info.file} 边长不是 ${this.#manifest.pageSize}。`);
    }
    this.#cache.set(cacheKey, image);
    return image;
  }

  // 取样器入口：一次取样只加载去重后真正涉及的页（最多四个）。
  async loadPages(key, indices) {
    const unique = [...new Set(indices)];
    if (unique.length > 4) throw new Error('单个取样点涉及的页数不可能超过四个。');
    return Promise.all(unique.map(index => this.#load(key, index)));
  }
}
