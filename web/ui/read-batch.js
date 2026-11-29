import { readImage } from './read-image.js';
export async function readBatch(files) {
  if(files.length>32) throw new Error('一次最多导入 32 张 PNG。');
  const assets=[];
  for(const file of files) assets.push(await readImage(file));
  return assets;
}
