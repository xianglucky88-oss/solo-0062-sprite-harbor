#!/usr/bin/env node
// 工作台命令行：读取下载的图集 PNG 与定位 JSON，按素材名在原画布坐标取样，
// 画出距离不小于零的字形以及向内收缩一原像素的结果，并输出探针对照。
import { readFile,writeFile,mkdir } from 'node:fs/promises';
import path from 'node:path';
import { decodePng,encodePng } from './lib/png-codec.js';
import { renderGlyph,probe } from '../web/core/sdf/workbench.js';

function parseArgs(argv) {
  const positional=[]; const args={};
  for(let i=0;i<argv.length;i++) {
    const token=argv[i];
    if(token.startsWith('--')) args[token.slice(2)]=argv[++i];
    else positional.push(token);
  }
  return {args,positional};
}
async function main() {
  const {args,positional}=parseArgs(process.argv.slice(2));
  const atlasDir=path.resolve(positional[0]??'.');
  const manifestPath=path.join(atlasDir,args.manifest??'sprites.json');
  const spec=JSON.parse(await readFile(manifestPath,'utf8'));
  const sourceDir=path.resolve(args.sources??atlasDir);
  const outDir=path.resolve(args.out??path.join(atlasDir,'workbench'));
  await mkdir(outDir,{recursive:true});
  const probes=args.probe?JSON.parse(args.probe):[[-0.25,-0.25],[0.25,0.25],[0.75,5.5],[23.5,19.5],[21.5,20],[25.5,20],[23,17.5],[23,21.5]];
  const report=[];
  for(const sprite of spec.sprites) {
    if(sprite.kind!=='glyph') continue;
    const page=decodePng(await readFile(path.join(atlasDir,spec.pages[sprite.page])));
    const image=decodePng(await readFile(path.join(sourceDir,`${sprite.key}.png`)));
    const full=renderGlyph(page,sprite,{inset:0,scale:Number(args.scale??2)});
    const eroded=renderGlyph(page,sprite,{inset:1,scale:Number(args.scale??2)});
    const fullPath=path.join(outDir,`${sprite.key}-distance.png`);
    const erodedPath=path.join(outDir,`${sprite.key}-eroded.png`);
    await writeFile(fullPath,encodePng(full));
    await writeFile(erodedPath,encodePng(eroded));
    report.push({key:sprite.key,frames:{full:fullPath,eroded:erodedPath},
      probes:probes.map(([x,y])=>probe(page,sprite,image,x,y))});
  }
  const reportPath=path.join(outDir,'probe-report.json');
  await writeFile(reportPath,JSON.stringify(report,null,2));
  process.stdout.write(`${reportPath}\n`);
}
main().catch(error=>{ console.error(error.message); process.exit(1); });
