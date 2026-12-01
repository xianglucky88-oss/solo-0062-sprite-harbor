import { demoSprite } from './paint-demo.js';
const items=[['reef',96,107,[98,215,225],(x,y)=>Math.abs(x)+Math.abs(y),false],
  ['pearl',78,69,[251,174,210],Math.hypot,false],['sail',81,96,[248,194,112],(x,y)=>Math.max(Math.abs(x),Math.abs(y)),false],
  ['tide',101,51,[116,159,235],(x,y)=>Math.hypot(x,y+.17*Math.sin(x*7)),true],
  ['beacon',65,106,[241,119,149],(x,y)=>Math.max(Math.abs(x)*(.8+.28*y),Math.abs(y)),true]];
export function demoAssets() { return items.map(([name,w,h,color,shape,allowRotate])=>demoSprite(`${name}.png`,w,h,color,shape,allowRotate)); }
