export function showPreview(canvas,image) {
  if(!image) { canvas.getContext('2d').clearRect(0,0,canvas.width,canvas.height); return; }
  canvas.width=image.width; canvas.height=image.height;
  canvas.getContext('2d').putImageData(new ImageData(image.data,image.width,image.height),0,0);
}
