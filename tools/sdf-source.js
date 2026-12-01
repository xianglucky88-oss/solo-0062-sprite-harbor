#!/usr/bin/env node
// 工具一：生成距离场字形原 PNG 与登记 JSON。
// 登记内容：字内读数偏高/偏低、每原像素对应的读数刻度，以及红通道轮廓读数。
// 色彩描述与 Alpha 不参与读数；--transparent 时 Alpha 全零，但画布与距离样本完整保留。
import { writeFile,mkdir } from 'node:fs/promises';
import path from 'node:path';
import { encodePng } from './lib/png-codec.js';

function parseArgs(argv) {
  const args={};
  for(let i=0;i<argv.length;i++) {
    const token=argv[i];
    if(token.startsWith('--')) args[token.slice(2)]=argv[++i];
  }
  return args;
}
function integer(name,value,min,max) {
  const n=Number(value);
  if(!Number.isInteger(n)||n<min||n>max) throw new Error(`${name} 必须是 ${min} 到 ${max} 的整数。`);
  return n;
}
// 验收用的 48×40 分段距离场：按列给出基础读数，再挖一个 4×4 的孔。
function acceptanceReadings(width,height,hole) {
  const readings=new Uint8Array(width*height);
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) {
    let reading;
    if(x===0) reading=104;
    else if(x===1) reading=136;
    else reading=160;
    if(x>=hole.x&&x<hole.x+hole.w&&y>=hole.y&&y<hole.y+hole.h) reading=96;
    readings[y*width+x]=reading;
  }
  return readings;
}
function buildImage({width,height,readings,fill,transparent}) {
  const data=new Uint8ClampedArray(width*height*4);
  for(let i=0;i<width*height;i++) {
    data[i*4]=readings[i];
    data[i*4+1]=fill[1];
    data[i*4+2]=fill[2];
    data[i*4+3]=transparent?0:255;
  }
  return {width,height,data};
}
async function main() {
  const args=parseArgs(process.argv.slice(2));
  const width=integer('width',args.width??48,1,1024);
  const height=integer('height',args.height??40,1,1024);
  const contour=integer('contour',args.contour??128,1,254);
  const ticksPerPixel=integer('ticks',args.ticksPerPixel??16,1,128);
  const insideHigh=args.insideHigh!=='false';
  const hole=args.hole?JSON.parse(args.hole):{x:22,y:18,w:4,h:4};
  const pattern=args.pattern??'acceptance';
  if(pattern!=='acceptance') throw new Error('未知素材模式。');
  const readings=acceptanceReadings(width,height,hole);
  // 第二张字形（insideHigh=false）使用验收规定的另一组读数。
  if(!insideHigh) for(let i=0;i<readings.length;i++) {
    readings[i]=readings[i]===104?118:readings[i]===136?134:readings[i]===160?112:144;
  }
  const image=buildImage({width,height,readings,fill:[0,fillGreen(insideHigh),0],transparent:args.transparent==='true'});
  const outDir=path.resolve(args.out??'out/sources');
  await mkdir(outDir,{recursive:true});
  const name=args.name??(insideHigh?'glyph-high':'glyph-low');
  const pngName=`${name}.png`, jsonName=`${name}.json`;
  await writeFile(path.join(outDir,pngName),encodePng(image));
  await writeFile(path.join(outDir,jsonName),JSON.stringify({
    name:pngName,width,height,
    sdf:{contour,insideHigh,ticksPerPixel},
    hole,
  },null,2));
  process.stdout.write(`${path.join(outDir,pngName)}\n${path.join(outDir,jsonName)}\n`);
}
function fillGreen(insideHigh) { return insideHigh?60:200; }
main().catch(error=>{ console.error(error.message); process.exit(1); });
