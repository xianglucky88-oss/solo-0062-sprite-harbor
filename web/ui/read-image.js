import { decodePng } from '../core/png-decode.js';
import { pngDimensions } from './png-header.js';

export async function readImage(file) {
  if(file.size>10_000_000) throw new Error(`${file.name} 超过 10 MB。`);
  const [width,height]=await pngDimensions(file);
  if(width<1||height<1||width>1024||height>1024) throw new Error(`${file.name} 的最大边长是 1024。`);
  let image;
  try { image=await decodePng(new Uint8Array(await file.arrayBuffer())); }
  catch(error) { throw new Error(`${file.name} 无法解码：${error.message}`); }
  return { name:file.name,width:image.width,height:image.height,data:image.data };
}
