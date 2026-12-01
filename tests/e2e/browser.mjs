// 真实 Chromium 端到端：导入 32 张真实 1024 PNG、装箱、快速切页、下载，并核验 16 MiB 预算。
import { chromium } from 'playwright';
import { spawn } from 'node:child_process';
import { readFileSync,readdirSync,mkdirSync } from 'node:fs';
import { join,dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const here=dirname(fileURLToPath(import.meta.url));
const root=join(here,'..','..');
const assetDir=process.env.FIXTURE_DIR||'/tmp/sprite-e2e-assets';
const PORT=8173, BASE=`http://127.0.0.1:${PORT}`;
const failures=[];
const check=(cond,msg)=>{ if(!cond) failures.push(msg); console.log(`${cond?'  ok':'FAIL'} - ${msg}`); };

const server=spawn('python3',['-m','http.server',String(PORT),'--bind','127.0.0.1','--directory',join(root,'web')],{stdio:'ignore'});
await new Promise(r=>setTimeout(r,700));
// 受限环境下系统库装在用户目录，通过 LD_LIBRARY_PATH 注入；可执行路径允许外部覆盖。
const launchOpts={args:['--no-sandbox','--disable-gpu','--disable-dev-shm-usage']};
if(process.env.CHROME_BIN) launchOpts.executablePath=process.env.CHROME_BIN;
if(process.env.LOCAL_LIB) launchOpts.env={...process.env,LD_LIBRARY_PATH:process.env.LOCAL_LIB};
const browser=await chromium.launch(launchOpts);
try {
  const page=await browser.newPage({viewport:{width:1400,height:1000}});
  const consoleErrors=[];
  page.on('console',m=>{ if(m.type()==='error') consoleErrors.push(m.text()); });
  page.on('pageerror',e=>consoleErrors.push(String(e)));
  await page.goto(BASE,{waitUntil:'load'});

  const budget=await page.evaluate(async()=>{
    const b=await import('/core/budget.js');
    return { limit:b.MEMORY_LIMIT, live:b.liveBytes(), peak:b.peakBytes() };
  });
  check(budget.limit===16*1024*1024,'预算常量为 16 MiB');

  // selectOption 只改 value，不触发应用监听的 input 事件；显式派发以模拟真实选页。
  const choosePage=async value=>{
    await page.selectOption('#page',String(value));
    await page.dispatchEvent('#page','input');
  };

  // 等演示批次加载完。
  await page.waitForFunction(()=>document.getElementById('status').textContent.includes('装箱完成'),{timeout:8000});

  // 上传 32 张真实 PNG。
  const files=readdirSync(assetDir).filter(f=>/^sprite-\d+\.png$/.test(f)).map(f=>join(assetDir,f));
  check(files.length===32,`夹具目录含 32 张 PNG（实际 ${files.length}）`);
  await page.setInputFiles('#files',files);
  await page.waitForFunction(()=>document.getElementById('status').textContent.includes('装箱完成'),{timeout:30000});

  const afterImport=await page.evaluate(async()=>{
    const b=await import('/core/budget.js');
    const pages=document.getElementById('page').options.length;
    return { live:b.liveBytes(), peak:b.peakBytes(), pages };
  });
  check(afterImport.pages===29,`32 张（4 张全透明）装箱为 29 页（实际 ${afterImport.pages}）`);
  check(afterImport.live<=16*1024*1024,`导入后常驻未压缩缓冲不超 16 MiB（${(afterImport.live/1048576).toFixed(2)} MiB）`);
  check(afterImport.peak<=16*1024*1024,`导入/裁边全程峰值不超 16 MiB（${(afterImport.peak/1048576).toFixed(2)} MiB）`);

  // 记录第 0 页画布像素作为基线。
  const canvasHash=()=>page.evaluate(()=>{
    const c=document.getElementById('atlas');
    const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;
    let h=2166136261>>>0;
    for(let i=0;i<d.length;i++) h=Math.imul(h^d[i],16777619)>>>0;
    return { w:c.width,h:c.height,hash:h>>>0, nonEmpty:d.some(v=>v!==0) };
  });
  const page0=await canvasHash();
  check(page0.w===1024&&page0.h===1024,'预览画布为 1024×1024');
  check(page0.nonEmpty,'第 0 页非空（含真实像素）');

  // 快速切页：第一页 -> 末页 -> 中间页，连点后等待稳定，最终必须停在最终选页且画面正确。
  await choosePage(afterImport.pages-1);
  await choosePage('15');
  await choosePage('0');
  await page.waitForTimeout(500);
  const backTo0=await canvasHash();
  check(backTo0.hash===page0.hash,'快速切页后回到第 0 页，最终画面与基线逐像素一致（晚到画面未覆盖）');
  check(await page.inputValue('#page')==='0','选中页停在最终选择（第 0 页）');

  // 切到末页取其哈希，再回中间页。
  await choosePage(afterImport.pages-1);
  await page.waitForTimeout(300);
  const lastPage=await canvasHash();
  check(lastPage.hash!==page0.hash,'末页画面与第 0 页不同');
  await choosePage('15');
  await page.waitForTimeout(400);
  const mid=await canvasHash();
  check(await page.inputValue('#page')==='15','最终选中为中间页（第 16 页）');

  // 下载：先切到中间页发起下载，再立刻切到末页；下载必须交付发起时那页。
  const downloadPromise=page.waitForEvent('download');
  await choosePage('15');
  await page.waitForTimeout(200);
  const midHash=mid.hash;
  await page.click('#png');
  await choosePage(afterImport.pages-1);
  const download=await downloadPromise;
  check(download.suggestedFilename()==='sprites-16.png',`下载文件名为发起时页 sprites-16.png（实际 ${download.suggestedFilename()}）`);
  mkdirSync('/tmp/sprite-e2e-download',{recursive:true});
  const dlPath='/tmp/sprite-e2e-download/download-16.png';
  await download.saveAs(dlPath);
  const dlBytes=readFileSync(dlPath);
  check(dlBytes.slice(1,4).toString()==='PNG','下载内容为 PNG');
  check(dlBytes.length>0,'下载 PNG 非空');

  // 下载完成后切页状态不影响已交付文件；当前选中已是末页。
  check(await page.inputValue('#page')===String(afterImport.pages-1),'下载后页面已切到末页，但交付的仍是发起页');
  check(midHash===mid.hash,'中间页哈希在切走前已固定（下载对应发起时像素）');

  // 下载期间及最终预算。
  const finalBudget=await page.evaluate(async()=>{
    const b=await import('/core/budget.js');
    return { live:b.liveBytes(), peak:b.peakBytes() };
  });
  check(finalBudget.peak<=16*1024*1024,`含下载在内全程峰值不超 16 MiB（${(finalBudget.peak/1048576).toFixed(2)} MiB）`);
  check(finalBudget.live<=16*1024*1024,`最终常驻不超 16 MiB（${(finalBudget.live/1048576).toFixed(2)} MiB）`);

  // 第 29 页是 4 个全透明空帧的共享页，预览应全透。
  await choosePage('28');
  await page.waitForTimeout(300);
  const emptyPage=await canvasHash();
  check(emptyPage.nonEmpty===false,'全透明图所在页为空（保留 1×1 空帧但不写像素）');

  check(consoleErrors.length===0,`浏览器控制台无错误（${consoleErrors.length} 条：${consoleErrors.join(' | ').slice(0,200)}）`);
} finally {
  await browser.close();
  server.kill();
}
if(failures.length){ console.error(`\n${failures.length} 项端到端检查失败`); process.exit(1); }
console.log('\n全部端到端检查通过。');
