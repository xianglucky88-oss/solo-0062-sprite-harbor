// 以像素中心为坐标点的二维平方欧氏距离变换（Felzenszwalb & Huttenlocher 的两次一维变换），
// 同时记录每个位置最近的源点下标。源点由 isSource(x,y) 判定。
const INFINITY=Number.POSITIVE_INFINITY;
function transform1d(cost) {
  const n=cost.length;
  const dist=new Float64Array(n);
  const arg=new Int32Array(n).fill(-1);
  const vertices=new Int32Array(n);
  const bounds=new Float64Array(n+1);
  let k=-1;
  for(let q=0;q<n;q++) {
    if(!Number.isFinite(cost[q])) continue;
    let intersection=INFINITY;
    while(k>=0) {
      const p=vertices[k];
      intersection=((cost[q]+q*q)-(cost[p]+p*p))/(2*(q-p));
      if(intersection<=bounds[k]) k--; else break;
    }
    k++; vertices[k]=q; bounds[k]=k===0?-INFINITY:intersection;
  }
  if(k<0) return {dist,arg};
  bounds[k+1]=INFINITY;
  k=0;
  for(let q=0;q<n;q++) {
    while(bounds[k+1]<q) k++;
    const p=vertices[k];
    dist[q]=cost[p]+(q-p)*(q-p);
    arg[q]=p;
  }
  return {dist,arg};
}
export function distanceTransform(width,height,isSource) {
  const total=width*height;
  // 第一次：行方向。middle 为水平平方距离，columnLabel 为最近源点的列号（无源行为 -1）。
  const rowCost=new Float64Array(width);
  const middle=new Float64Array(total);
  const columnLabel=new Int32Array(total).fill(-1);
  for(let y=0;y<height;y++) {
    for(let x=0;x<width;x++) rowCost[x]=isSource(x,y)?0:INFINITY;
    const {dist,arg}=transform1d(rowCost);
    const offset=y*width;
    middle.set(dist,offset);
    columnLabel.set(arg,offset);
  }
  // 第二次：列方向。f(y)=水平平方距离，候选代价 f(y)+(q-y)²；无源行以 INFINITY 排除，
  // 得到完整的平方欧氏距离，并还原最近源点的行列号。
  const dist2=new Float64Array(total);
  const label=new Int32Array(total).fill(-1);
  const columnCost=new Float64Array(height);
  for(let x=0;x<width;x++) {
    for(let y=0;y<height;y++) columnCost[y]=columnLabel[y*width+x]<0?INFINITY:middle[y*width+x];
    const {arg}=transform1d(columnCost);
    for(let y=0;y<height;y++) {
      const index=y*width+x;
      const sourceY=arg[y];
      if(sourceY<0) continue; // 整图无源（全透明精灵）
      const sourceX=columnLabel[sourceY*width+x];
      const dx=x-sourceX,dy=y-sourceY;
      dist2[index]=dx*dx+dy*dy;
      label[index]=sourceY*width+sourceX;
    }
  }
  return {dist2,label};
}
