import { demoSprite } from '../core/paint-demo.js';
import { trim } from '../core/trim.js';

const items=[['reef',96,107,[98,215,225],(x,y)=>Math.abs(x)+Math.abs(y)],
  ['pearl',78,69,[251,174,210],Math.hypot],['sail',81,96,[248,194,112],(x,y)=>Math.max(Math.abs(x),Math.abs(y))],
  ['tide',101,51,[116,159,235],(x,y)=>Math.hypot(x,y+.17*Math.sin(x*7))],
  ['beacon',65,106,[241,119,149],(x,y)=>Math.max(Math.abs(x)*(.8+.28*y),Math.abs(y))]];

// 示例同样走“先编码、再走常规导入解码”的路径，保证两条路径行为一致、内存口径一致。
export async function demoAssets() {
  const assets=[];
  for(const [name,w,h,color,shape] of items) {
    const fileName=`${name}.png`;
    const image=demoSprite(fileName,w,h,color,shape);
    const canvas=document.createElement('canvas');
    canvas.width=w; canvas.height=h;
    canvas.getContext('2d').putImageData(new ImageData(image.data,w,h),0,0);
    const source=new File([await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))],fileName,{type:'image/png'});
    const {empty,rect}=trim(image);
    assets.push({ name:fileName, source, width:w, height:h, empty, rect });
  }
  return assets;
}
