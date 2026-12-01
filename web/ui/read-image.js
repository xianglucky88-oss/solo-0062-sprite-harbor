import { pngDimensions } from './png-header.js';
export async function readImage(file) {
  if(file.size>10_000_000) throw new Error(`${file.name} 超过 10 MB。`);
  const [width,height]=await pngDimensions(file);
  if(width<1||height<1||width>1024||height>1024) throw new Error(`${file.name} 的最大边长是 1024。`);
  const bitmap=await createImageBitmap(file);
  try {
    const canvas=document.createElement('canvas'); canvas.width=width; canvas.height=height;
    const ctx=canvas.getContext('2d',{willReadFrequently:true}); ctx.drawImage(bitmap,0,0);
    return { name:file.name,width,height,data:ctx.getImageData(0,0,width,height).data };
  } finally { bitmap.close(); }
}
