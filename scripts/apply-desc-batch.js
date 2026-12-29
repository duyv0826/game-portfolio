// 与 apply-desc-rewrite.js 同逻辑，但 patch 文件可指定，用于小批量候选写回
// 用法：node scripts/apply-desc-batch.js scripts/works-desc-batch-1228.json [--dry]
// 只替换 desc 字符串，不动其它字段与格式；按「原 desc 原文」精确定位

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const FILE = path.join(ROOT, 'index.html');
const patchArg = process.argv.slice(2).find(a => !a.startsWith('--'));
if (!patchArg) { console.error('缺少 patch 文件路径'); process.exit(1); }
const PATCH = path.resolve(ROOT, patchArg);
const DRY = process.argv.includes('--dry');

const patch = JSON.parse(fs.readFileSync(PATCH, 'utf8'));
let html = fs.readFileSync(FILE, 'utf8');

const MIN_LEN = 55;
const MAX_LEN = 86;
const aposErrors = [];
const lenWarnings = [];

for (const item of patch) {
  const text = String(item.new == null ? '' : item.new);
  if (text.includes("'")) {
    aposErrors.push(`${item.title}：new 文案含 ASCII 撇号 '，请改用全角 ’`);
  }
  const len = [...text].length;
  if (len < MIN_LEN || len > MAX_LEN) {
    lenWarnings.push(`${item.title}：当前 ${len} 字（建议区间 ${MIN_LEN}–${MAX_LEN} 字）`);
  }
}

if (lenWarnings.length) {
  console.warn('字数警告：\n' + lenWarnings.map(w => '  - ' + w).join('\n'));
}
if (aposErrors.length) {
  console.error('拦截写回：\n' + aposErrors.map(e => '  - ' + e).join('\n'));
  process.exit(1);
}

const esc = s => String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");

let applied = 0, skipped = [];
for (const item of patch) {
  const needle = `desc: '${esc(item.old)}'`;
  const at = html.indexOf(needle);
  if (at < 0) { skipped.push(`${item.title}（原文未精确匹配）`); continue; }
  html = html.slice(0, at) + `desc: '${esc(item.new)}'` + html.slice(at + needle.length);
  applied++;
}

if (!DRY) fs.writeFileSync(FILE, html, 'utf8');
console.log(`已写入 ${applied} / ${patch.length} 条${DRY ? '（dry run，未落盘）' : ''}`);
if (skipped.length) console.log('跳过：\n' + skipped.join('\n'));
