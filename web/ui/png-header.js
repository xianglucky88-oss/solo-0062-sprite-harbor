export async function pngDimensions(file) {
  const bytes=new Uint8Array(await file.slice(0,24).arrayBuffer());
  const signature=[137,80,78,71,13,10,26,10];
  if(bytes.length!==24||signature.some((value,index)=>bytes[index]!==value)||String.fromCharCode(...bytes.slice(12,16))!=='IHDR') throw new Error(`${file.name} 不是有效的 PNG。`);
  const view=new DataView(bytes.buffer);
  return [view.getUint32(16),view.getUint32(20)];
}
