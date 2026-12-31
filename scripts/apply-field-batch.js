// 通用字段改写器：按 {title, field, old, new} 精确匹配 detail / story 等长字段
// 用法：node scripts/apply-field-batch.js <patch.json> [--dry]
import fs from 'fs';
import path from 'path';

const args = process.argv.slice(2);
const DRY = args.includes('--dry');
const patchPath = args.find(a => !a.startsWith('--'));
if (!patchPath) {
  console.error('用法：node scripts/apply-field-batch.js <patch.json> [--dry]');
  process.exit(1);
}

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const htmlPath = path.join(root, 'index.html');
let html = fs.readFileSync(htmlPath, 'utf8');
const patch = JSON.parse(fs.readFileSync(path.resolve(patchPath), 'utf8'));

const titleMarks = [...html.matchAll(/title:\s*'/g)].map(m => m.index);
const entryRange = (title) => {
  // 每轮都从当前 html 重算，避免前一轮替换后位移导致范围错位
  const needle = `title: '${title}'`;
  const at = html.indexOf(needle);
  if (at < 0) return null;
  const next = html.indexOf("title: '", at + needle.length);
  return { at, end: next < 0 ? html.length : next };
};

let applied = 0;
const skipped = [];
for (const item of patch) {
  const range = entryRange(item.title);
  if (!range) { skipped.push(`未找到作品：${item.title}`); continue; }
  const marker = `${item.field}: '`;
  const mAt = html.indexOf(marker, range.at);
  if (mAt < 0 || mAt > range.end) {
    // 数组字段（story: [ ... ]）或非字符串字段：在条目范围内唯一匹配原句
    const scope = html.slice(range.at, range.end);
    const first = scope.indexOf(item.old);
    if (first < 0) { skipped.push(`${item.title} 的 ${item.field} 未精确匹配到原句`); continue; }
    if (scope.indexOf(item.old, first + 1) >= 0) { skipped.push(`${item.title} 的原句在条目内出现多次，已拒绝`); continue; }
    if (item.new.includes("'")) { skipped.push(`${item.title} 的新句含 ASCII 撇号，已拒绝`); continue; }
    const at = range.at + first;
    html = html.slice(0, at) + item.new + html.slice(at + item.old.length);
    applied += 1;
    continue;
  }
  const valStart = mAt + marker.length;
  let i = valStart, valEnd = -1;
  while (i < html.length) {
    if (html[i] === '\\') { i += 2; continue; }
    if (html[i] === "'") { valEnd = i; break; }
    i += 1;
  }
  if (valEnd < 0) { skipped.push(`${item.title} 的 ${item.field} 字符串未闭合`); continue; }
  const value = html.slice(valStart, valEnd);
  const first = value.indexOf(item.old);
  if (first < 0) { skipped.push(`${item.title} 的 ${item.field} 未精确匹配到原句`); continue; }
  if (value.indexOf(item.old, first + 1) >= 0) { skipped.push(`${item.title} 的原句在字段内出现多次，已拒绝`); continue; }
  if (item.new.includes("'")) { skipped.push(`${item.title} 的新句含 ASCII 撇号，已拒绝`); continue; }
  const at = valStart + first;
  html = html.slice(0, at) + item.new + html.slice(at + item.old.length);
  applied += 1;
}

if (skipped.length) console.log('跳过：\n' + skipped.map(s => '  - ' + s).join('\n'));
console.log(`已写入 ${applied} / ${patch.length} 条${DRY ? '（dry run，未落盘）' : ''}`);
if (!DRY && applied) fs.writeFileSync(htmlPath, html, 'utf8');
