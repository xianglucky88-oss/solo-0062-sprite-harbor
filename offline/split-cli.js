// 离线拆页入口：node offline/split-cli.js <输入 PNG> <输出目录>
// 输出固定 128×128 的纹理页 PNG，并在输出目录维护按素材名登记的定位 JSON。
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { basename, isAbsolute, join, resolve } from 'node:path';
import { decodePng } from './png-codec.js';
import { splitTexture } from './split-texture.js';
import { createManifest, MANIFEST_NAME } from './manifest.js';
import { assetKey } from '../web/core/keys.js';

async function readManifest(dir) {
  try {
    const manifest = JSON.parse((await readFile(join(dir, MANIFEST_NAME))).toString('utf8'));
    if (manifest.version !== 1 || manifest.kind !== 'periodic-tiles') throw new Error('定位清单格式不受支持。');
    return manifest;
  } catch (error) {
    if (error.code === 'ENOENT') return createManifest(128);
    throw error;
  }
}

async function main() {
  const [input, output] = process.argv.slice(2);
  if (!input || !output) throw new Error('用法：node offline/split-cli.js <输入 PNG> <输出目录>');
  const inputPath = isAbsolute(input) ? input : resolve(process.cwd(), input);
  const outputDir = isAbsolute(output) ? output : resolve(process.cwd(), output);
  const name = basename(inputPath);
  const key = assetKey(name);
  const image = decodePng(await readFile(inputPath));
  const { entry, files } = splitTexture(image, key);
  await mkdir(outputDir, { recursive: true });
  const manifest = await readManifest(outputDir);
  for (const file of files) await writeFile(join(outputDir, file.name), file.buffer);
  manifest.assets[key] = entry;
  await writeFile(join(outputDir, MANIFEST_NAME), `${JSON.stringify(manifest, null, 2)}\n`);
  process.stdout.write(`${key}: 源图 ${image.width}×${image.height}，拆出 ${files.length} 个页，清单 ${join(outputDir, MANIFEST_NAME)}\n`);
}

main().catch(error => {
  process.stderr.write(`${error.message}\n`);
  process.exitCode = 1;
});
