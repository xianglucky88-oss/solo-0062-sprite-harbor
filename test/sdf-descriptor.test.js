import { test } from 'node:test';
import assert from 'node:assert/strict';
import { makeSdfDescriptor,readingToDistance } from '../web/core/sdf/descriptor.js';
import { covers,referenceDistance } from '../web/core/sdf/sample.js';

test('描述符校验读数边界与刻度范围',()=>{
  assert.throws(()=>makeSdfDescriptor({contour:0}));
  assert.throws(()=>makeSdfDescriptor({contour:255}));
  assert.throws(()=>makeSdfDescriptor({insideHigh:'yes'}));
  assert.throws(()=>makeSdfDescriptor({ticksPerPixel:0}));
  assert.throws(()=>makeSdfDescriptor({ticksPerPixel:129}));
  assert.deepEqual(makeSdfDescriptor(),{contour:128,insideHigh:true,ticksPerPixel:16});
});

test('读数换算区分字内偏高与偏低',()=>{
  const high=makeSdfDescriptor({contour:128,insideHigh:true,ticksPerPixel:16});
  const low=makeSdfDescriptor({contour:128,insideHigh:false,ticksPerPixel:8});
  assert.equal(readingToDistance(144,high),1);
  assert.equal(readingToDistance(112,high),-1);
  assert.equal(readingToDistance(120,low),1);
  assert.equal(readingToDistance(136,low),-1);
  assert.equal(readingToDistance(128,high),0);
  assert.equal(covers(0),true);
  assert.equal(covers(-0.0001),false);
  assert.equal(covers(1,1),true);
});

test('原图双线性在越界半像素处以自身末端样本延续',()=>{
  const width=2,height=2,data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++) for(let x=0;x<width;x++) data.set([x===0?10:20,0,0,255],(y*width+x)*4);
  const image={width,height,data};
  const d=makeSdfDescriptor({contour:15,insideHigh:true,ticksPerPixel:1});
  assert.equal(referenceDistance(image,d,-0.5,0),10-15);
  assert.equal(referenceDistance(image,d,1.5,0),20-15);
});
