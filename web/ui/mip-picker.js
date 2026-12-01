export function minLevelPicker(target,size) {
  const previous=Number(target.value);
  const options=[];
  for(let side=1;side<size;side*=2) options.push(side);
  target.replaceChildren(...options.map(side=>{
    const option=document.createElement('option'); option.value=side; option.textContent=`${side} × ${side}`; return option;
  }));
  target.value=options.includes(previous)?String(previous):'2';
}
export function levelPicker(target,levels) {
  target.replaceChildren(...levels.map(({k,size})=>{
    const option=document.createElement('option'); option.value=k; option.textContent=`第 ${k} 级 · ${size} × ${size}`; return option;
  }));
  target.disabled=levels.length<2;
}
