#!/usr/bin/env node
// 工具二：把普通图标与距离场字形混排进同一张图集页，交付 PNG 与定位 JSON。
// 核心计算直接复用 web/core，浏览器与命令行行为一致。
import { readFile,writeFile,mkdir } from 'node:fs/promises';
import path from 'node:path';
import { decodePng,encodePng } from './lib/png-codec.js';
import { pack } from '../web/core/pack.js';
import { manifest } from '../web/core/manifest.js';
import { paintPage } from '../web/core/paint.js';
import { pageName } from '../web/core/page-name.js';

function parseArgs(argv) {
  const positional=[]; const args={};
  for(let i=0;i<argv.length;i++) {
    const token=argv[i];
    if(token.startsWith('--')) args[token.slice(2)]=argv[++i];
    else positional.push(token);
  }
  return {args,positional};
}
async function loadAsset(base,entry) {
  const file=path.resolve(base,entry.png);
  const image=decodePng(await readFile(file));
  const asset={name:entry.name??path.basename(entry.png),...image};
  if(entry.sdf) {
    asset.kind='glyph';
    asset.sdf=entry.sdf;
  }
  return asset;
}
async function main() {
  const {args,positional}=parseArgs(process.argv.slice(2));
  if(!positional.length) throw new Error('请提供打包说明 JSON。');
  const specPath=path.resolve(positional[0]);
  const spec=JSON.parse(await readFile(specPath,'utf8'));
  const base=path.dirname(specPath);
  const size=Number(args.size??spec.size??128);
  const bleed=Number(args.bleed??spec.bleed??1);
  const assets=[];
  for(const entry of spec.assets) assets.push(await loadAsset(base,entry));
  const result=pack(assets,{size,bleed});
  const outDir=path.resolve(args.out??path.join(base,'atlas'));
  await mkdir(outDir,{recursive:true});
  const written=[];
  for(let page=0;page<result.pages;page++) {
    const surface=paintPage(result,page);
    const file=path.join(outDir,pageName(page));
    await writeFile(file,encodePng(surface));
    written.push(file);
  }
  const jsonPath=path.join(outDir,'sprites.json');
  await writeFile(jsonPath,JSON.stringify(manifest(result),null,2));
  written.push(jsonPath);
  process.stdout.write(`${written.join('\n')}\n`);
}
main().catch(error=>{ console.error(error.message); process.exit(1); });
