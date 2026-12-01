export function renderSprite(canvas,image) {
  canvas.width=image.width; canvas.height=image.height;
  canvas.getContext('2d').putImageData(new ImageData(image.data,image.width,image.height),0,0);
}
