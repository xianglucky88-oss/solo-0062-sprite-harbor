import { ddsPageName } from '../core/dds-name.js';

export function ddsPicker(target, count) {
  target.replaceChildren(...Array.from({ length: count }, (_, index) => {
    const option = document.createElement('option');
    option.value = index; option.textContent = ddsPageName(index);
    return option;
  }));
  target.disabled = count < 2;
}
