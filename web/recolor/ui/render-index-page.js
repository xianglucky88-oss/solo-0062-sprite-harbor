export function renderIndexPage(canvas,image,palette) {
  canvas.width=image.width; canvas.height=image.height;
  const ctx=canvas.getContext('2d');
  const output=ctx.createImageData(image.width,image.height);
  for(let offset=0;offset<image.indices.length;offset++) output.data.set(palette[image.indices[offset]],offset*4);
  ctx.putImageData(output,0,0);
}
