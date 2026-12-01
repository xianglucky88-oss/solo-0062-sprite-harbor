const signatures=[137,80,78,71,13,10,26,10];
const adam7=[
  [0,0,8,8],[4,0,8,8],[0,4,4,8],[2,0,4,4],[0,2,2,4],[1,0,2,2],[0,1,1,2],
];

function readU32(bytes,offset) {
  return ((bytes[offset]<<24)|(bytes[offset+1]<<16)|(bytes[offset+2]<<8)|bytes[offset+3])>>>0;
}

async function inflate(bytes) {
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function paeth(a,b,c) {
  const p=a+b-c, pa=Math.abs(p-a), pb=Math.abs(p-b), pc=Math.abs(p-c);
  return pa<=pb&&pa<=pc ? a : pb<=pc ? b : c;
}

function unfilter(raw,stride,height,bpp) {
  const out=new Uint8Array(stride*height);
  for(let y=0;y<height;y++) {
    const filter=raw[y*(stride+1)], from=y*(stride+1)+1, to=y*stride;
    for(let i=0;i<stride;i++) {
      const x=raw[from+i],
        left=i>=bpp?out[to+i-bpp]:0,
        up=y>0?out[to+i-stride]:0,
        upLeft=y>0&&i>=bpp?out[to+i-stride-bpp]:0;
      let value;
      if(filter===0) value=x;
      else if(filter===1) value=x+left;
      else if(filter===2) value=x+up;
      else if(filter===3) value=x+((left+up)>>1);
      else if(filter===4) value=x+paeth(left,up,upLeft);
      else throw new Error(`不支持的 PNG 行过滤类型 ${filter}。`);
      out[to+i]=value&0xff;
    }
  }
  return out;
}

function channelsOf(colorType) {
  if(colorType===0) return 1;
  if(colorType===2) return 3;
  if(colorType===3) return 1;
  if(colorType===4) return 2;
  if(colorType===6) return 4;
  throw new Error(`不支持的 PNG 颜色类型 ${colorType}。`);
}

/** 行内按位深取样，得到原始精度通道值（不归一化，调色板索引保持原值）。 */
function sampleRow(row,width,bitDepth,channels) {
  const out=new Uint16Array(width*channels);
  if(bitDepth===8) {
    for(let i=0;i<width*channels;i++) out[i]=row[i];
    return out;
  }
  if(bitDepth===16) {
    for(let i=0;i<width*channels;i++) out[i]=(row[i*2]<<8)|row[i*2+1];
    return out;
  }
  const max=(1<<bitDepth)-1, perByte=8/bitDepth;
  for(let i=0;i<width*channels;i++) {
    const slot=Math.floor(i/perByte), shift=8-bitDepth*(i%perByte+1);
    out[i]=(row[slot]>>shift)&max;
  }
  return out;
}

/** 解出整幅图的原始样本；隔行图按 Adam7 逐通道扫掠后填回整幅画布。 */
function decodeSamples(raw,width,height,channels,bitDepth,interlace) {
  const samples=new Uint16Array(width*height*channels);
  const bitsPerPixel=channels*bitDepth, bpp=Math.max(1,Math.ceil(bitsPerPixel/8));
  const passes=interlace===1?adam7:[[0,0,1,1]];
  let offset=0;
  for(const [xStart,yStart,xStep,yStep] of passes) {
    const passWidth=Math.ceil((width-xStart)/xStep);
    const passHeight=Math.ceil((height-yStart)/yStep);
    if(passWidth<=0||passHeight<=0) continue;
    const stride=Math.ceil(passWidth*bitsPerPixel/8), length=(stride+1)*passHeight;
    if(offset+length>raw.length) throw new Error('PNG 图像数据长度不足。');
    const scan=unfilter(raw.subarray(offset,offset+length),stride,passHeight,bpp);
    offset+=length;
    for(let y=0;y<passHeight;y++) {
      const row=sampleRow(scan.subarray(y*stride,(y+1)*stride),passWidth,bitDepth,channels);
      const targetY=yStart+y*yStep;
      for(let x=0;x<passWidth;x++) {
        const targetX=xStart+x*xStep;
        samples.set(row.subarray(x*channels,(x+1)*channels),(targetY*width+targetX)*channels);
      }
    }
  }
  return samples;
}

/** 把原始精度样本转成 8 位 RGBA；透明键在原始精度上比较，避免舍入失配。 */
function expandToRgba(samples,width,height,colorType,bitDepth,palette,transparency) {
  const channels=channelsOf(colorType), out=new Uint8ClampedArray(width*height*4);
  const toByte=bitDepth===8?value=>value
    :bitDepth===16?value=>Math.round(value*255/65535)
    :value=>Math.round(value*255/((1<<bitDepth)-1));
  for(let pixel=0;pixel<width*height;pixel++) {
    const from=pixel*channels, to=pixel*4;
    if(colorType===6) {
      out[to]=toByte(samples[from]); out[to+1]=toByte(samples[from+1]);
      out[to+2]=toByte(samples[from+2]); out[to+3]=toByte(samples[from+3]);
    } else if(colorType===2||colorType===0) {
      const raw=samples[from], rawG=colorType===2?samples[from+1]:raw, rawB=colorType===2?samples[from+2]:raw;
      let alpha=255;
      if(transparency&&colorType===0&&raw===transparency.gray) alpha=transparency.alpha;
      if(transparency&&colorType===2&&raw===transparency.r&&rawG===transparency.g&&rawB===transparency.b) alpha=transparency.alpha;
      out[to]=toByte(raw); out[to+1]=toByte(rawG); out[to+2]=toByte(rawB); out[to+3]=alpha;
    } else if(colorType===4) {
      const gray=toByte(samples[from]);
      out[to]=out[to+1]=out[to+2]=gray; out[to+3]=toByte(samples[from+1]);
    } else {
      const index=samples[from];
      if(!palette||index*3+2>=palette.length) throw new Error('PNG 调色板索引越界。');
      out[to]=palette[index*3]; out[to+1]=palette[index*3+1]; out[to+2]=palette[index*3+2];
      out[to+3]=transparency&&index<transparency.length?transparency[index]:255;
    }
  }
  return out;
}

function transparencyOf(bytes,colorType,bitDepth) {
  if(!bytes) return null;
  if(colorType===3) return bytes;
  // tRNS 的颜色键在 0/2 类型中一律按 16 位大端存储，即使图像位深小于 16。
  const wide=index=>(bytes[index*2]<<8)|bytes[index*2+1];
  const toByte=bitDepth===16?value=>Math.round(value*255/65535)
    :bitDepth===8?value=>value:value=>Math.round(value*255/((1<<bitDepth)-1));
  const alpha=toByte(wide(colorType===0?1:3));
  if(!bytes.length) return null;
  return colorType===0?{gray:wide(0),alpha}:{r:wide(0),g:wide(1),b:wide(2),alpha};
}

/** 直接解码 PNG，保留半透明像素的原始 RGBA 值，不经过画布预乘。 */
export async function decodePng(input) {
  const bytes=input instanceof Uint8Array?input:new Uint8Array(input);
  if(bytes.length<33||signatures.some((value,index)=>bytes[index]!==value)) throw new Error('不是有效的 PNG 文件。');
  let offset=8, header=null, palette=null, transparency=null;
  const idat=[];
  while(offset+12<=bytes.length) {
    const length=readU32(bytes,offset), type=String.fromCharCode(...bytes.subarray(offset+4,offset+8));
    const body=bytes.subarray(offset+8,offset+8+length);
    if(body.length<length) throw new Error('PNG 数据块被截断。');
    if(type==='IHDR') header={ width:readU32(body,0), height:readU32(body,4), bitDepth:body[8], colorType:body[9], compression:body[10], filter:body[11], interlace:body[12] };
    else if(type==='PLTE') palette=body;
    else if(type==='tRNS') transparency=body;
    else if(type==='IDAT') idat.push(body);
    else if(type==='IEND') break;
    offset+=12+length;
  }
  if(!header) throw new Error('PNG 缺少 IHDR。');
  if(header.compression!==0||header.filter!==0) throw new Error('PNG 使用了不支持的压缩或过滤方式。');
  if(header.interlace!==0&&header.interlace!==1) throw new Error('PNG 隔行方式无效。');
  if(!idat.length) throw new Error('PNG 缺少图像数据。');
  const channels=channelsOf(header.colorType);
  const packed=new Uint8Array(idat.reduce((sum,part)=>sum+part.length,0));
  let cursor=0;
  for(const part of idat) { packed.set(part,cursor); cursor+=part.length; }
  const raw=await inflate(packed);
  const samples=decodeSamples(raw,header.width,header.height,channels,header.bitDepth,header.interlace);
  return {
    width:header.width,height:header.height,
    data:expandToRgba(samples,header.width,header.height,header.colorType,header.bitDepth,palette,
      transparencyOf(transparency,header.colorType,header.bitDepth)),
  };
}
