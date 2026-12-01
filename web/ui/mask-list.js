export function maskList(target,assets,onMode) {
  target.replaceChildren(...assets.map(asset=>{
    const item=document.createElement('li'), label=document.createElement('span'), select=document.createElement('select');
    label.textContent=`${asset.name} · ${asset.width} × ${asset.height}`;
    for(const [value,text] of [['gray','灰度'],['alpha','透明度']]) {
      const option=document.createElement('option'); option.value=value; option.textContent=text; select.append(option);
    }
    select.value=asset.mode??'gray'; select.title='强度来源';
    select.onchange=()=>onMode(asset,select.value);
    item.append(label,select);
    return item;
  }));
}
