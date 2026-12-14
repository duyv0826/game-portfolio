// 把 scripts/works-desc-rewrite.json 里的新 desc 写回 index.html 的 WORKS 数组
// 用「原 desc 原文」定位，只替换 desc 字符串，不动其它字段与格式
// 用法：node scripts/apply-desc-rewrite.js [--dry]

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const FILE = path.join(ROOT, 'index.html');
const PATCH = path.join(__dirname, 'works-desc-rewrite.json');
const DRY = process.argv.includes('--dry');

const patch = JSON.parse(fs.readFileSync(PATCH, 'utf8'));
let html = fs.readFileSync(FILE, 'utf8');

const esc = s => String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");

let applied = 0, skipped = [];
for (const item of patch) {
  const needle = `desc: '${esc(item.old)}'`;
  const at = html.indexOf(needle);
  if (at < 0) { skipped.push(`${item.title}（原文未精确匹配）`); continue; }
  const repl = `desc: '${esc(item.new)}'`;
  html = html.slice(0, at) + repl + html.slice(at + needle.length);
  applied++;
}

if (!DRY) fs.writeFileSync(FILE, html, 'utf8');
console.log(`已写入 ${applied} / ${patch.length} 条${DRY ? '（dry run，未落盘）' : ''}`);
if (skipped.length) console.log('跳过：\n' + skipped.join('\n'));
