// 把 scripts/works-detail-rewrite.json 里的新 detail 写回 index.html 的 WORKS 数组
// 用「原 detail 原文」精确定位，只替换 detail 字符串
// 用法：node scripts/apply-detail-rewrite.js [--dry]

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const FILE = path.join(ROOT, 'index.html');
const PATCH = path.join(__dirname, 'works-detail-rewrite.json');
const DRY = process.argv.includes('--dry');

const patch = JSON.parse(fs.readFileSync(PATCH, 'utf8'));
let html = fs.readFileSync(FILE, 'utf8');

const esc = s => String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");

let applied = 0;
const skipped = [];
for (const item of patch) {
  const needle = `detail: '${esc(item.old)}'`;
  const at = html.indexOf(needle);
  if (at < 0) { skipped.push(item.title); continue; }
  html = html.slice(0, at) + `detail: '${esc(item.new)}'` + html.slice(at + needle.length);
  applied++;
}

if (!DRY) fs.writeFileSync(FILE, html, 'utf8');
console.log(`已写入 ${applied} / ${patch.length} 条${DRY ? '（dry run，未落盘）' : ''}`);
if (skipped.length) console.log('跳过：' + skipped.join('、'));
