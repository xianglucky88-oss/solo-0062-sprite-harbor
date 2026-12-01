// 浏览器内置的验收素材：一个 24×24 不透明灰图标，加上两张 48×40 距离场字形。
// 读数与工具一、验收测试完全一致，方便在界面里直接复现混排与工作台流程。
const W=48,H=40,HOLE={x:22,y:18,w:4,h:4};
function glyphImage(name,insideHigh,alpha) {
  const values=insideHigh?[104,136,160,96]:[118,134,112,144];
  const data=new Uint8ClampedArray(W*H*4);
  for(let y=0;y<H;y++) for(let x=0;x<W;x++) {
    let reading=x===0?values[0]:x===1?values[1]:values[2];
    if(x>=HOLE.x&&x<HOLE.x+HOLE.w&&y>=HOLE.y&&y<HOLE.y+HOLE.h) reading=values[3];
    const index=(y*W+x)*4;
    data.set([reading,insideHigh?60:200,insideHigh?9:40,alpha],index);
  }
  return {name,width:W,height:H,data};
}
export function sdfDemoAssets() {
  const high=glyphImage('glyph-high.png',true,0);
  high.kind='glyph'; high.sdf={contour:128,insideHigh:true,ticksPerPixel:16};
  const low=glyphImage('glyph-low.png',false,255);
  low.kind='glyph'; low.sdf={contour:128,insideHigh:false,ticksPerPixel:8};
  const iconData=new Uint8ClampedArray(24*24*4);
  for(let i=0;i<24*24;i++) iconData.set([128,128,128,255],i*4);
  const icon={name:'gray-icon.png',width:24,height:24,data:iconData};
  return [high,low,icon];
}
