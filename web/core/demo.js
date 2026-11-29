import { demoSprite } from './paint-demo.js';
const items=[['reef',96,107,[98,215,225],(x,y)=>Math.abs(x)+Math.abs(y)],
  ['pearl',78,69,[251,174,210],Math.hypot],['sail',81,96,[248,194,112],(x,y)=>Math.max(Math.abs(x),Math.abs(y))],
  ['tide',101,51,[116,159,235],(x,y)=>Math.hypot(x,y+.17*Math.sin(x*7))],
  ['beacon',65,106,[241,119,149],(x,y)=>Math.max(Math.abs(x)*(.8+.28*y),Math.abs(y))]];
export function demoAssets() { return items.map(([name,w,h,color,shape])=>demoSprite(`${name}.png`,w,h,color,shape)); }
