// 在独立 HTML 文档里按「唯一匹配」做文本替换（附册 / 说明页用）
// 用法：node scripts/apply-text-batch.js <patch.json> [--dry]
import fs from 'fs';
import path from 'path';

const args = process.argv.slice(2);
const DRY = args.includes('--dry');
const patchPath = args.find(a => !a.startsWith('--'));
if (!patchPath) {
  console.error('用法：node scripts/apply-text-batch.js <patch.json> [--dry]');
  process.exit(1);
}

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const patch = JSON.parse(fs.readFileSync(path.resolve(patchPath), 'utf8'));
const cache = new Map();
const skipped = [];
let applied = 0;

for (const item of patch) {
  const file = path.join(root, item.file);
  if (!cache.has(file)) cache.set(file, fs.readFileSync(file, 'utf8'));
  let html = cache.get(file);
  const first = html.indexOf(item.old);
  if (first < 0) { skipped.push(`${item.file}：未匹配到原句（${item.old.slice(0, 20)}…）`); continue; }
  if (html.indexOf(item.old, first + 1) >= 0) { skipped.push(`${item.file}：原句出现多次，已拒绝`); continue; }
  html = html.slice(0, first) + item.new + html.slice(first + item.old.length);
  cache.set(file, html);
  applied += 1;
}

if (skipped.length) console.log('跳过：\n' + skipped.map(s => '  - ' + s).join('\n'));
console.log(`已写入 ${applied} / ${patch.length} 条${DRY ? '（dry run，未落盘）' : ''}`);
if (!DRY && applied) {
  for (const [file, html] of cache) fs.writeFileSync(file, html, 'utf8');
}
