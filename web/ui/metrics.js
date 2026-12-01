import { utilization } from '../core/utilization.js';
export function metrics(target,result,page) {
  const usage=result&&utilization(result,page);
  const rows=usage?[['当前页素材',usage.items],
    ...(result.mode==='mesh'?[['网格三角形',usage.triangles]]:[]),
    ['装箱面积占比',`${(usage.ratio*100).toFixed(1)}%`],
    ['总页数',result.pages]]:[];
  target.replaceChildren(...rows.flatMap(([label,value])=>{
    const a=document.createElement('dt'),b=document.createElement('dd'); a.textContent=label;b.textContent=value;return [a,b];
  }));
}
