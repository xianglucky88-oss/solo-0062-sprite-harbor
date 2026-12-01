import { manifest } from '../core/manifest.js';
import { pageName } from '../core/page-name.js';
import { saveBlob } from './download.js';

export function exportManifest(result) {
  saveBlob(new Blob([JSON.stringify(manifest(result),null,2)],{type:'application/json'}),'sprites.json');
}

// 用离屏画布编码一页成品；编码输出属于成品，不计入像素缓冲预算。
export function encodePagePng(image) {
  const canvas=typeof OffscreenCanvas==='function'
    ? new OffscreenCanvas(image.width,image.height)
    : Object.assign(document.createElement('canvas'),{width:image.width,height:image.height});
  canvas.getContext('2d').putImageData(new ImageData(image.data,image.width,image.height),0,0);
  if(canvas.convertToBlob) return canvas.convertToBlob({type:'image/png'});
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('PNG 编码失败。')),'image/png'));
}

export function exportPage(coordinator,page) {
  return coordinator.requestDownload(page,{saveBlob,pageName});
}
