import { readRecolorAsset } from '../core/indexed-asset.js';
export async function readRecolorBatch(files,indexText) {
  if(files.length>32) throw new Error('一次最多导入 32 张换装 PNG。');
  const parsed=parseIndexText(indexText);
  const assets=[];
  for(const file of files) {
    const key=file.name.replace(/\.png$/i,'');
    const replaceable=parsed.get(key)??parsed.get(file.name);
    if(!replaceable) throw new Error(`缺少 ${file.name} 的可替换索引配置（每个素材需要 1 到 2 个索引）。`);
    assets.push(await readRecolorAsset(file,replaceable));
  }
  return assets;
}
function parseIndexText(text) {
  const map=new Map();
  for(const rawLine of text.split(/\r?\n/)) {
    const line=rawLine.trim();
    if(!line||line.startsWith('#')) continue;
    const [name,...rest]=line.split(/[,\s]+/).filter(Boolean);
    const indices=rest.map(value=>Number(value));
    if(!name||indices.some(value=>!Number.isInteger(value)||value<0||value>255)) throw new Error(`配置行无法解析：${rawLine}`);
    map.set(name,indices);
  }
  return map;
}
