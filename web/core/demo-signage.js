// Demo signage that mirrors the acceptance pair: two 104×104 canvases with
// 96×96 visible rectangles offset at (1,2) and (5,3).
function canvas(width, height) {
  return { width, height, data: new Uint8ClampedArray(width * height * 4) };
}

function setPixel(image, x, y, [r, g, b, a]) {
  const index = (y * image.width + x) * 4;
  image.data[index] = r;
  image.data[index + 1] = g;
  image.data[index + 2] = b;
  image.data[index + 3] = a;
}

export function demoTwinSigns() {
  const first = { color: canvas(104, 104), normal: canvas(104, 104) };
  const second = { color: canvas(104, 104), normal: canvas(104, 104) };
  for (let y = 0; y < 96; y++) for (let x = 0; x < 96; x++) {
    setPixel(first.color, 1 + x, 2 + y, [160, 128, 96, 128]);
    setPixel(first.normal, 1 + x, 2 + y, [64 + x, 80 + y, 224, 0]);
    setPixel(second.color, 5 + x, 3 + y, [112, 168, 200, 128]);
    // Down convention: green descends as the pixel rises.
    setPixel(second.normal, 5 + x, 3 + y, [96 + x, 175 - y, 224, 0]);
  }
  return [
    { name: 'harbor-first', color: first.color, normal: first.normal, green: 'up' },
    { name: 'harbor-second', color: second.color, normal: second.normal, green: 'down' },
  ];
}
