import test from 'node:test';
import assert from 'node:assert/strict';
import { decodePng } from '../web/core/png-decode.js';
import { encodePng } from '../web/core/png-encode.js';
import { meshPairAssets } from '../web/core/mesh-demo.js';

async function bytesOf(image) {
  return new Uint8Array(await (await encodePng(image)).arrayBuffer());
}

test('decoder round-trips the encoder bit-for-bit',async()=>{
  for(const asset of meshPairAssets()) {
    const back=await decodePng(await bytesOf(asset));
    assert.equal(back.width,asset.width);
    assert.equal(back.height,asset.height);
    for(let i=0;i<asset.data.length;i++) assert.equal(back.data[i],asset.data[i],`${asset.name} byte ${i}`);
  }
});

test('decoder rejects a truncated file',async()=>{
  const bytes=await bytesOf(meshPairAssets()[1]);
  await assert.rejects(decodePng(bytes.slice(0,bytes.length-20),{}) ,/截断|数据|IHDR|PNG/);
});

test('decoder rejects a non-PNG payload',async()=>{
  await assert.rejects(decodePng(new Uint8Array([1,2,3,4,5,6,7,8,9,10,11,12]),{}),/不是有效的 PNG/);
});
