import { surface,clearSurface } from '../core/surface.js';
import { paintPageStreaming } from '../core/paint.js';

// 页任务协调器：
// - 所有绘制经同一队列串行执行，任一时刻最多一块解码源缓冲；
// - 视图任务带代际令牌，快速切页时过期任务在每个 await 边界复查并中止，晚到画面不盖最终选页；
// - 下载任务在发起时捕获页码，绘制到独立快照页，之后无论怎么切页都交付发起时那页。
export class PageCoordinator {
  constructor({size,decode,encodePng}) {
    this.size=size;
    this.decode=decode;
    this.encodePng=encodePng;
    this.viewGeneration=0;
    this.queue=Promise.resolve();
    this.workSurface=null;
  }

  enqueue(job) {
    const run=this.queue.then(()=>job());
    // 单个任务失败不阻塞后续任务。
    this.queue=run.catch(()=>{});
    return run;
  }

  // 取工作页缓冲；只在需要时创建，长期复用且同一时刻最多一块。
  obtainSurface() {
    if(!this.workSurface) this.workSurface=surface(this.size);
    return this.workSurface;
  }

  // 请求展示某一页。返回的 Promise 在被更新请求取代或资产重生成时以 {stale:true} 结束。
  requestView(page,{onPaint}) {
    const generation=++this.viewGeneration;
    const snapshot=this.result;
    return this.enqueue(async()=>{
      const isCurrent=()=>generation===this.viewGeneration;
      if(!isCurrent()) return {stale:true};
      const target=this.obtainSurface();
      clearSurface(target);
      const finished=await paintPageStreaming(snapshot,page,{
        decode:this.decode, target,
        onYield:isCurrent,
      });
      if(!finished||!isCurrent()) return {stale:true};
      onPaint({data:target.data,width:target.width,height:target.height});
      return {stale:false,page};
    });
  }

  // 从“当前页”发起下载：页码在入队前捕获，任务不受后续切页影响。
  requestDownload(page,{saveBlob,pageName}) {
    const captured=page;
    const snapshot=this.result;
    return this.enqueue(async()=>{
      const target=surface(this.size);
      try {
        const finished=await paintPageStreaming(snapshot,captured,{
          decode:this.decode, target,
          onYield:()=>true,
        });
        if(!finished) throw new Error('页面绘制被中断。');
        const blob=await this.encodePng(target);
        saveBlob(blob,pageName(captured));
        return {page:captured};
      } finally { target.dispose(); }
    });
  }

  // 资产或装箱设置变化时作废所有在途视图任务。
  reset(result) {
    this.viewGeneration++;
    this.result=result;
  }

  dispose() {
    if(this.workSurface) { this.workSurface.dispose(); this.workSurface=null; }
  }
}
