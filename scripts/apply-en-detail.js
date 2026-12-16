// 把 scripts/works-en-detail-rewrite.json 里的英文 detail 补丁写回 index.html 的 WORKS_EN。
// 用法：node scripts/apply-en-detail.js [--dry]
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const HTML = path.join(ROOT, 'index.html');
const PATCH = path.join(ROOT, 'scripts', 'works-en-detail-rewrite.json');

const dry = process.argv.includes('--dry');
const patch = JSON.parse(fs.readFileSync(PATCH, 'utf8'));
let html = fs.readFileSync(HTML, 'utf8');

const enStart = html.indexOf('const WORKS_EN = {');
if (enStart < 0) throw new Error('找不到 WORKS_EN 块');
const enEnd = html.indexOf('\n};', enStart);

let applied = 0;
const report = [];

for (const [key, next] of Object.entries(patch)) {
  const head = `\n  '${key}': {`;
  const at = html.indexOf(head, enStart);
  if (at < 0 || at > enEnd) { report.push(`${key}: 未找到条目头`); continue; }
  const nextHead = html.indexOf(`\n  '`, at + head.length);
  const regionEnd = nextHead > 0 && nextHead < enEnd ? nextHead : enEnd;

  const detailAt = html.indexOf('detail: \'', at);
  if (detailAt < 0 || detailAt > regionEnd) { report.push(`${key}: 未找到 detail`); continue; }
  const start = detailAt + 'detail: \''.length;
  const close = html.indexOf('\'', start);
  if (close < 0 || close > regionEnd) { report.push(`${key}: detail 未闭合`); continue; }

  const old = html.slice(start, close);
  if (old === next) { report.push(`${key}: 内容一致，跳过`); continue; }
  if (next.includes('\'')) { report.push(`${key}: 新文案含直引号，拒绝写入`); continue; }

  report.push(`${key}: ${old.length}B → ${next.length}B`);
  html = html.slice(0, start) + next + html.slice(close);
  applied++;
}

console.log(report.join('\n'));
console.log(`applied=${applied}/${Object.keys(patch).length}`);

if (!dry && applied) {
  fs.writeFileSync(HTML, html, 'utf8');
  console.log('已写入 index.html');
} else {
  console.log(dry ? 'dry-run，未写入' : '无改动');
}
