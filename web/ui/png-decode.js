// 浏览器端把 PNG 文件解码为与核心模块一致的 {width,height,data} 结构。
export async function decodePng(file) {
  const bitmap=await createImageBitmap(file);
  try {
    const canvas=document.createElement('canvas');
    canvas.width=bitmap.width; canvas.height=bitmap.height;
    const ctx=canvas.getContext('2d');
    ctx.drawImage(bitmap,0,0);
    const image=ctx.getImageData(0,0,bitmap.width,bitmap.height);
    return {width:bitmap.width,height:bitmap.height,data:image.data};
  } finally { bitmap.close(); }
}
