import { utilization } from '../core/utilization.js';
import { COLOR_LABELS } from '../core/color.js';
export function metrics(target,result,page,colorMode=false) {
  const usage=result&&utilization(result,page);
  const rows=usage?[['当前页素材',usage.items],['含外扩装箱面积',`${(usage.ratio*100).toFixed(1)}%`],['总页数',colorMode?result.pages.length:result.pages]]:[];
  if(colorMode&&result){
    const sheet=result.pages[page];
    if(sheet) rows.push(['当前页色彩空间',COLOR_LABELS[sheet.colorSpace]]);
    if(result.p3Limit!==undefined) rows.push(['上限（总页 / P3 页）',`${result.pageLimit} / ${result.p3Limit}`]);
  }
  target.replaceChildren(...rows.flatMap(([label,value])=>{
    const a=document.createElement('dt'),b=document.createElement('dd'); a.textContent=label;b.textContent=value;return [a,b];
  }));
}
