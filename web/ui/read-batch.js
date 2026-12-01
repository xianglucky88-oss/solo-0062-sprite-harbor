import { decodeImage } from './decode.js';
import { trim } from '../core/trim.js';

// 串行导入：编码句柄保留，未压缩像素缓冲一次只存在一张，裁完边立即释放。
export async function readBatch(files) {
  if(!files.length) throw new Error('请选择至少一张 PNG。');
  if(files.length>32) throw new Error('一次最多导入 32 张 PNG。');
  const assets=[];
  for(const file of files) {
    if(file.size>10_000_000) throw new Error(`${file.name} 超过 10 MB。`);
    const image=await decodeImage(file);
    try {
      const {empty,rect}=trim(image);
      assets.push({ name:file.name, source:file, width:image.width, height:image.height, empty, rect });
    } finally { image.dispose(); }
  }
  return assets;
}
