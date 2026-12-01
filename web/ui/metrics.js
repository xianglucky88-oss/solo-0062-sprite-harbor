import { utilization } from '../core/utilization.js';
export function metrics(target,result,page,level=0) {
  const usage=result&&utilization(result,page,level);
  const mip=result&&result.mode==='mip';
  const rows=usage?[['当前页素材',usage.items],[mip?'本级装箱面积':'含外扩装箱面积',`${(usage.ratio*100).toFixed(1)}%`],['总页数',result.pages]]:[];
  if(mip) rows.unshift(['当前级别',`第 ${level} 级 · ${result.levels[level].size} × ${result.levels[level].size}`]),rows.push(['级数',result.levels.length]);
  target.replaceChildren(...rows.flatMap(([label,value])=>{
    const a=document.createElement('dt'),b=document.createElement('dd'); a.textContent=label;b.textContent=value;return [a,b];
  }));
}
