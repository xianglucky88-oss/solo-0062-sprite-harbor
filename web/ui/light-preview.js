import { unitLight } from '../core/normal-map.js';

// Vector icon of the current light direction, drawn from the sign's point of
// view so the preview and the relit canvas stay in the same screen basis.
export function lightGizmo(canvas, light) {
  const direction = unitLight(light);
  const context = canvas.getContext('2d');
  const { width, height } = canvas;
  context.clearRect(0, 0, width, height);
  context.fillStyle = '#111820';
  context.fillRect(0, 0, width, height);

  const cx = width / 2, cy = height / 2, radius = Math.min(width, height) * 0.34;
  context.strokeStyle = '#364353';
  context.lineWidth = 1;
  context.beginPath(); context.arc(cx, cy, radius, 0, Math.PI * 2); context.stroke();

  // Screen y grows downward; the light basis grows upward.
  const tipX = cx + direction.x * radius;
  const tipY = cy - direction.y * radius;
  context.strokeStyle = '#edabdf';
  context.lineWidth = 2.5;
  context.beginPath(); context.moveTo(cx, cy); context.lineTo(tipX, tipY); context.stroke();
  context.fillStyle = '#edabdf';
  context.beginPath(); context.arc(tipX, tipY, 4, 0, Math.PI * 2); context.fill();
  context.fillStyle = '#b5c2ce';
  context.font = '11px system-ui, sans-serif';
  context.fillText('灯向', 6, height - 6);
}

// The renderer already flips positions about the canvas centre and flips the
// left-right normal when mirroring, so the previewed image is the final image.
export function showRender(canvas, image) {
  if (!image) { canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height); return; }
  canvas.width = image.width;
  canvas.height = image.height;
  canvas.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(image.data), image.width, image.height), 0, 0);
}
