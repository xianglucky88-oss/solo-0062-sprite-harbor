// 直通（非预乘）Alpha 双线性取样：四个角的 RGBA 各自独立线性插值，
// 复现消费界面直接用透明 PNG 做 bilinear 时的黑色边缘问题及修复效果。
export function sampleBilinear(image,px,py) {
  const {width,height,data}=image;
  const x=Math.max(0,Math.min(width-1,px)), y=Math.max(0,Math.min(height-1,py));
  const x0=Math.floor(x),y0=Math.floor(y);
  const x1=Math.min(width-1,x0+1),y1=Math.min(height-1,y0+1);
  const tx=x-x0,ty=y-y0;
  const at=(xx,yy)=>{const i=(yy*width+xx)*4;return [data[i],data[i+1],data[i+2],data[i+3]];};
  const p00=at(x0,y0),p10=at(x1,y0),p01=at(x0,y1),p11=at(x1,y1);
  const out=[0,0,0,0];
  for(let c=0;c<4;c++) {
    const top=p00[c]*(1-tx)+p10[c]*tx;
    const bottom=p01[c]*(1-tx)+p11[c]*tx;
    out[c]=top*(1-ty)+bottom*ty;
  }
  return out;
}
