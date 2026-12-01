import test from 'node:test';
import assert from 'node:assert/strict';
import { readBatch } from '../web/ui/read-batch.js';
import { encodePng } from '../web/core/png-encode.js';
import { meshPairAssets } from '../web/core/mesh-demo.js';
import { packMesh } from '../web/core/mesh-pack.js';
import { manifest } from '../web/core/manifest.js';
import { paintPage } from '../web/core/paint.js';
import { decodePng } from '../web/core/png-decode.js';

async function fileOf(asset) {
  const bytes=new Uint8Array(await (await encodePng(asset)).arrayBuffer());
  return new File([bytes],asset.name,{type:'image/png'});
}

test('imported PNGs keep semi-transparent pixels exactly',async()=>{
  const assets=meshPairAssets();
  const read=await readBatch([await fileOf(assets[0]),await fileOf(assets[1])]);
  for(const [index,asset] of assets.entries()) {
    assert.equal(read[index].name,asset.name);
    assert.equal(read[index].width,asset.width);
    assert.deepEqual([...read[index].data], [...asset.data]);
  }
});

test('import flow reproduces the same atlas as the in-memory demo',async()=>{
  const assets=meshPairAssets();
  const imported=await readBatch([await fileOf(assets[0]),await fileOf(assets[1])]);
  const direct=packMesh(assets,128), viaFiles=packMesh(imported,128);
  assert.deepEqual(manifest(viaFiles),{...manifest(direct)});
  const a=await decodePng(new Uint8Array(await (await encodePng(paintPage(direct,0))).arrayBuffer()));
  assert.equal(a.width,128);
});
