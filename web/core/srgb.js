// sRGB transfer functions. Imported colour artwork is interpreted as sRGB;
// normals never pass through these helpers (their channels are raw readings).

const TO_LINEAR = new Float64Array(256);
for (let value = 0; value < 256; value++) {
  const channel = value / 255;
  TO_LINEAR[value] = channel <= 0.04045
    ? channel / 12.92
    : Math.pow((channel + 0.055) / 1.055, 2.4);
}

export function srgbToLinear(value) {
  return TO_LINEAR[Math.max(0, Math.min(255, Math.round(value)))];
}

export function linearToSrgbByte(value) {
  const channel = Math.max(0, Math.min(1, value));
  const encoded = channel <= 0.0031308
    ? 12.92 * channel
    : 1.055 * Math.pow(channel, 1 / 2.4) - 0.055;
  return Math.max(0, Math.min(255, Math.round(encoded * 255)));
}

// Multiplies an sRGB colour by a linear-light intensity and converts back.
export function shadeSrgb(r, g, b, intensity) {
  return [
    linearToSrgbByte(srgbToLinear(r) * intensity),
    linearToSrgbByte(srgbToLinear(g) * intensity),
    linearToSrgbByte(srgbToLinear(b) * intensity),
  ];
}
