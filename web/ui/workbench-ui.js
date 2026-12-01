// 浏览器工作台：用下载得到的图集 PNG 与定位 JSON 渲染距离场字形。
// 游戏端只依赖这两个交付物，按素材名与原画布坐标做一次双线性读取。
import { decodePng } from './png-decode.js';
import { renderGlyph,probe } from '../core/sdf/workbench.js';

function surfaceFrom(image) {
  const canvas=document.createElement('canvas');
  canvas.width=image.width; canvas.height=image.height;
  canvas.getContext('2d').putImageData(new ImageData(image.data,image.width,image.height),0,0);
  return canvas;
}
function attachProbe(canvas,page,sprite,output) {
  canvas.addEventListener('pointermove',event=>{
    const rect=canvas.getBoundingClientRect();
    const x=(event.clientX-rect.left)/rect.width*sprite.source.w;
    const y=(event.clientY-rect.top)/rect.height*sprite.source.h;
    if(x<0||y<0||x>=sprite.source.w||y>=sprite.source.h) return;
    const result=probe(page,sprite,null,Math.round(x*4)/4,Math.round(y*4)/4);
    output.textContent=`(${result.x}, ${result.y}) 读数 ${result.pageReading.toFixed(2)} · 距离 ${result.distance.toFixed(3)} px · ${result.inside?'字内':'字外'}`;
  });
}
export async function mountWorkbench(root,{atlasFile,jsonFile,onStatus}) {
  root.replaceChildren();
  if(!atlasFile||!jsonFile) { onStatus('请先选择图集 PNG 与定位 JSON。'); return; }
  const manifest=JSON.parse(await jsonFile.text());
  const page=await decodePng(atlasFile);
  const glyphs=manifest.sprites.filter(sprite=>sprite.kind==='glyph');
  if(!glyphs.length) { onStatus('定位 JSON 中没有距离场字形。'); return; }
  for(const sprite of glyphs) {
    const section=document.createElement('fieldset');
    const legend=document.createElement('legend');
    legend.textContent=`${sprite.key} · 刻度 ${sprite.sdf.ticksPerPixel} · ${sprite.sdf.insideHigh?'字内偏高':'字内偏低'}`;
    section.append(legend);
    const row=document.createElement('div');
    row.style.display='grid'; row.style.gridTemplateColumns='1fr 1fr'; row.style.gap='.5rem';
    const output=document.createElement('output');
    for(const [label,inset] of [['距离 ≥ 0',0],['内缩 1 原像素',1]]) {
      const image=renderGlyph(page,sprite,{inset,scale:2});
      const canvas=surfaceFrom(image);
      attachProbe(canvas,page,sprite,output);
      const figure=document.createElement('figure');
      const caption=document.createElement('figcaption'); caption.textContent=label;
      figure.append(caption,canvas); row.append(figure);
    }
    section.append(row,output);
    root.append(section);
  }
  onStatus(`工作台已渲染 ${glyphs.length} 张字形，孔与外边均按图集自身末端样本取样。`);
}
