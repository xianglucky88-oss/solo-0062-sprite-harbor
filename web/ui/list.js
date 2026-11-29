export function assetList(target,assets) {
  target.replaceChildren(...assets.map(({name,width,height})=>{
    const item=document.createElement('li'); item.textContent=`${name} · ${width} × ${height}`; return item;
  }));
}
