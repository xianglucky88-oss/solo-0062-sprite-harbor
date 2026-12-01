import { pageName } from '../core/page-name.js';
export function pagePicker(target, count, label = pageName) {
  target.replaceChildren(...Array.from({ length: count }, (_, index) => {
    const option=document.createElement('option'); option.value=index; option.textContent=label(index); return option;
  }));
  target.disabled=count<2;
}
