import { maskUtilization } from '../core/mask-utilization.js';
export function maskMetrics(target,result,page) {
  const usage=result&&maskUtilization(result,page);
  const rows=usage?[
    ['当前页遮罩',usage.items],
    ['R 通道占用',`${(usage.ratio.r*100).toFixed(1)}%`],
    ['G 通道占用',`${(usage.ratio.g*100).toFixed(1)}%`],
    ['B 通道占用',`${(usage.ratio.b*100).toFixed(1)}%`],
    ['页数 / 上限',`${result.pages} / ${result.maxPages}`],
  ]:[];
  target.replaceChildren(...rows.flatMap(([label,value])=>{
    const a=document.createElement('dt'),b=document.createElement('dd'); a.textContent=label;b.textContent=value;return [a,b];
  }));
}
