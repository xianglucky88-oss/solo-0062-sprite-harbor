// Minimal DOM environment: the app touches getElementById, canvas 2D,
// createElement/appendChild, select options, URL.createObjectURL, Blob.
class FakeCanvas {
  constructor() { this.width = 0; this.height = 0; }
  getContext() {
    return {
      clearRect() {},
      putImageData() {},
      drawImage() {},
      getImageData: (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }),
    };
  }
}

class FakeElement {
  constructor(tag) {
    this.tagName = tag.toUpperCase();
    this.children = [];
    this.value = '';
    this.textContent = '';
    this.disabled = false;
    this.dataset = {};
    this._id = '';
  }
  get id() { return this._id; }
  set id(value) { this._id = value; }
  replaceChildren(...nodes) { this.children = nodes; }
  appendChild(node) { this.children.push(node); }
  addEventListener() {}
  setAttribute() {}
  getContext() { return {}; }
  querySelectorAll() { return []; }
}

export function installDom(html) {
  const elements = new Map();
  const ids = [...html.matchAll(/id="([^"]+)"/g)].map(match => match[1]);
  for (const id of ids) {
    const element = id.includes('atlas') ? new FakeCanvas() : new FakeElement('div');
    element.id = id;
    element.value = id === 'size' ? '128' : id === 'bleed' ? '1' : '0';
    if (id === 'bleed') element.valueAsNumber = 1;
    elements.set(id, element);
  }
  const document = {
    getElementById: id => elements.get(id) ?? null,
    createElement: tag => new FakeElement(tag),
    createElementNS: (_, tag) => new FakeElement(tag),
    body: new FakeElement('body'),
    documentElement: new FakeElement('html'),
  };
  globalThis.document = document;
  globalThis.window = { addEventListener() {} };
  globalThis.URL = { createObjectURL: () => 'blob:x', revokeObjectURL() {} };
  globalThis.Blob = class { constructor(parts, options) { this.parts = parts; this.options = options; } };
  globalThis.ImageData = class { constructor(data, width, height) { Object.assign(this, { data, width, height }); } };
  globalThis.createImageBitmap = async () => ({ close() {} });
  globalThis.setTimeout = globalThis.setTimeout ?? (() => 0);
  return elements;
}
