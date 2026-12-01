// 极简 ZIP（STORE 不压缩）写入器，仅依赖 crc32，用于增量交付包。
import { crc32 } from './png-encode.js';

export function buildZip(files) {
  const enc=new TextEncoder();
  const localParts=[], central=[];
  let offset=0;
  for(const file of files) {
    const name=enc.encode(file.name), data=file.data;
    const local=new Uint8Array(30+name.length+data.length);
    const view=new DataView(local.buffer);
    view.setUint32(0,0x04034b50,true);
    view.setUint16(4,20,true); view.setUint16(6,0,true); view.setUint16(8,0,true);
    view.setUint16(10,0,true); view.setUint16(12,0,true);
    view.setUint32(14,crc32(data),true);
    view.setUint32(18,data.length,true); view.setUint32(22,data.length,true);
    view.setUint16(26,name.length,true); view.setUint16(28,0,true);
    local.set(name,30); local.set(data,30+name.length);
    localParts.push(local);

    const cd=new Uint8Array(46+name.length);
    const cdView=new DataView(cd.buffer);
    cdView.setUint32(0,0x02014b50,true);
    cdView.setUint16(4,20,true); cdView.setUint16(6,20,true);
    cdView.setUint16(8,0,true); cdView.setUint16(10,0,true);
    cdView.setUint16(12,0,true); cdView.setUint16(14,0,true);
    cdView.setUint32(16,crc32(data),true);
    cdView.setUint32(20,data.length,true); cdView.setUint32(24,data.length,true);
    cdView.setUint16(28,name.length,true); cdView.setUint16(30,0,true);
    cdView.setUint16(32,0,true); cdView.setUint16(34,0,true); cdView.setUint16(36,0,true);
    cdView.setUint32(38,0,true); cdView.setUint32(42,offset,true);
    cd.set(name,46);
    central.push(cd);
    offset+=local.length;
  }
  const centralSize=central.reduce((sum,part)=>sum+part.length,0);
  const eocd=new Uint8Array(22);
  const eocdView=new DataView(eocd.buffer);
  eocdView.setUint32(0,0x06054b50,true);
  eocdView.setUint16(8,files.length,true); eocdView.setUint16(10,files.length,true);
  eocdView.setUint32(12,centralSize,true); eocdView.setUint32(16,offset,true);
  const total=offset+centralSize+22;
  const zip=new Uint8Array(total);
  let pos=0;
  for(const part of localParts) { zip.set(part,pos); pos+=part.length; }
  for(const part of central) { zip.set(part,pos); pos+=part.length; }
  zip.set(eocd,pos);
  return zip;
}
