#!/usr/bin/env node
// 验收辅助：生成不透明灰色普通图标，沿用普通图标的透明裁边流程。
import { writeFile,mkdir } from 'node:fs/promises';
import path from 'node:path';
import { encodePng } from './lib/png-codec.js';

const args={};
const argv=process.argv.slice(2);
for(let i=0;i<argv.length;i++) if(argv[i].startsWith('--')) args[argv[i].slice(2)]=argv[++i];
const size=Number(args.size??24), gray=Number(args.gray??128);
const data=new Uint8ClampedArray(size*size*4);
for(let i=0;i<size*size;i++) data.set([gray,gray,gray,255],i*4);
const outDir=path.resolve(args.out??'out/sources');
await mkdir(outDir,{recursive:true});
const file=path.join(outDir,args.name??'gray-icon.png');
await writeFile(file,encodePng({width:size,height:size,data}));
process.stdout.write(`${file}\n`);
