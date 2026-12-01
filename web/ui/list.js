export function assetList(target,assets,onPermit) {
  target.replaceChildren(...assets.map(asset=>{
    const item=document.createElement('li'), permit=document.createElement('label'), box=document.createElement('input');
    box.type='checkbox'; box.checked=asset.allowRotate===true;
    box.onchange=()=>{ asset.allowRotate=box.checked; if(onPermit) onPermit(); };
    permit.append(box,'可旋转');
    item.append(`${asset.name} · ${asset.width} × ${asset.height} `,permit);
    return item;
  }));
}
