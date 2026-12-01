import { test,before,after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp,rm,readFile,writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { decodePng } from '../tools/lib/png-codec.js';

const run=promisify(execFile);
let dir;
const root=path.resolve(path.dirname(new URL(import.meta.url).pathname),'..');
before(async()=>{
  dir=await mkdtemp(path.join(tmpdir(),'sdf-e2e-'));
  const sources=path.join(dir,'sources');
  await run('node',[path.join(root,'tools/sdf-source.js'),'--name','glyph-high','--insideHigh','true','--ticksPerPixel','16','--transparent','true','--out',sources]);
  await run('node',[path.join(root,'tools/sdf-source.js'),'--name','glyph-low','--insideHigh','false','--ticksPerPixel','8','--transparent','false','--out',sources]);
  await run('node',[path.join(root,'tools/make-icon.js'),'--name','gray-icon.png','--out',sources]);
  await writeFile(path.join(dir,'pack-spec.json'),JSON.stringify({
    size:128,bleed:1,
    assets:[
      {png:'sources/glyph-high.png',sdf:{contour:128,insideHigh:true,ticksPerPixel:16}},
      {png:'sources/glyph-low.png',sdf:{contour:128,insideHigh:false,ticksPerPixel:8}},
      {png:'sources/gray-icon.png'},
    ],
  }));
  await run('node',[path.join(root,'tools/atlas-pack.js'),path.join(dir,'pack-spec.json'),'--out',path.join(dir,'atlas')]);
  await run('node',[path.join(root,'tools/workbench.js'),path.join(dir,'atlas'),'--sources',sources,'--out',path.join(dir,'atlas','workbench')]);
});
after(()=>rm(dir,{recursive:true,force:true}));

test('工具链在独立目录产出单页图集、定位 JSON 与工作台成品',async()=>{
  const manifest=JSON.parse(await readFile(path.join(dir,'atlas/sprites.json'),'utf8'));
  assert.equal(manifest.pages.length,1);
  assert.deepEqual(manifest.sprites.map(s=>s.kind),['glyph','glyph','icon']);
  const page=decodePng(await readFile(path.join(dir,'atlas',manifest.pages[0])));
  assert.equal(page.width,128); assert.equal(page.height,128);
  const highSource=decodePng(await readFile(path.join(dir,'sources/glyph-high.png')));
  assert.equal(highSource.width,48); assert.equal(highSource.height,40);
  assert.equal(highSource.data[3],0); // 全透明稿仍保留整幅原画布
  const lowSource=decodePng(await readFile(path.join(dir,'sources/glyph-low.png')));
  assert.equal(lowSource.data[3],255);
  const report=JSON.parse(await readFile(path.join(dir,'atlas/workbench/probe-report.json'),'utf8'));
  assert.equal(report.length,2);
  for(const item of report) {
    for(const probe of item.probes) assert.ok(Math.abs(probe.distance-probe.referenceDistance)<1e-12);
  }
});
