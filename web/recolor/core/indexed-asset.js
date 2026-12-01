import { decodeIndexedPng } from './indexed-png-decode.js';
import { indexBounds } from './index-bounds.js';
import { assetKey } from '../../core/keys.js';
export async function readRecolorAsset(file,replaceable) {
  const decoded=await decodeIndexedPng(new Uint8Array(await file.arrayBuffer()));
  const key=assetKey(file.name);
  const indices=[...new Set(replaceable)];
  if(indices.length<1||indices.length>2) throw new Error(`${key} 必须指定 1 到 2 个可替换颜色索引。`);
  for(const index of indices) {
    if(!Number.isInteger(index)||index<0||index>=decoded.palette.length) throw new Error(`${key} 的可替换索引 ${index} 超出调色板范围。`);
  }
  return {name:file.name,key,...decoded,replaceable:indices};
}
export function trimIndexed(asset) {
  const bounds=indexBounds(asset);
  return {asset,empty:!bounds,rect:bounds??{x:0,y:0,w:1,h:1}};
}
