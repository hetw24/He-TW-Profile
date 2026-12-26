// EdgeOne 专用构建步骤：静态文件优先于函数，所以把 3 个前台数据文件挪到 assets/_d/，
// 让 /assets/*-data.js 走函数（KV 里有后台保存的数据就用 KV 的，没有就用这里的默认文件）。
import { mkdirSync, renameSync, existsSync } from 'node:fs';
const dir = 'sample-v3/assets';
mkdirSync(dir + '/_d', { recursive: true });
for (const k of ['contact', 'works', 'nav']) {
  const f = `${dir}/${k}-data.js`;
  if (existsSync(f)) renameSync(f, `${dir}/_d/${k}-data.js`);
}
console.log('edgeone-prep: data js moved to assets/_d/');
