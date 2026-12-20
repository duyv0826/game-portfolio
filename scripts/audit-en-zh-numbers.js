// 核对 README.en.md 里每件作品的英文段落，数字能否在 index.html 的中文材料里找到
// 用途：中文 desc/detail 改过之后，检查英文版有没有夹带中文侧已不存在、或数值对不上的数字
// 用法：node scripts/audit-en-zh-numbers.js
// 说明：只查数字，不查语义；中文用汉字写的数（一万五千、十万、三视图）会被报出来，需人看一眼再判

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');

// 取 WORKS 数组
function readWorks() {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  const s0 = html.indexOf('const WORKS = [');
  if (s0 < 0) throw new Error('找不到 WORKS 数组');
  const a = html.indexOf('[', s0);
  let depth = 0, i = a, end = -1, q = null, esc = false;
  for (; i < html.length; i++) {
    const c = html[i];
    if (q) {
      if (esc) { esc = false; continue; }
      if (c === '\\') { esc = true; continue; }
      if (c === q) q = null;
      continue;
    }
    if (c === '"' || c === "'" || c === '`') { q = c; continue; }
    if (c === '[') depth++;
    else if (c === ']') { depth--; if (depth === 0) { end = i; break; } }
  }
  if (end < 0) throw new Error('WORKS 数组括号不闭合');
  return eval('(' + html.slice(a, end + 1) + ')');
}

// 按 ### NO.xx 切 README.en.md
function readEnBlocks() {
  const lines = fs.readFileSync(path.join(ROOT, 'README.en.md'), 'utf8').split(/\r?\n/);
  const blocks = {};
  let cur = null;
  for (const line of lines) {
    const m = line.match(/^### NO\.(\d\d)/);
    if (m) { cur = m[1]; blocks[cur] = []; continue; }
    if (/^## /.test(line)) { cur = null; continue; }
    if (cur) blocks[cur].push(line);
  }
  return blocks;
}

const works = readWorks();
const byNo = Object.fromEntries(works.map(w => [w.no, w]));
const blocks = readEnBlocks();

let hits = 0;
for (const no of Object.keys(blocks).sort()) {
  const w = byNo[no];
  if (!w) {
    console.log(`NO.${no}：README.en.md 有，index.html 的 WORKS 里没有`);
    hits++;
    continue;
  }

  const en = blocks[no].join(' ')
    .replace(/https?:\/\/\S+/g, ' ')   // 网址里的数字（如 github 账号 duyv0826）不算
    .replace(/,/g, '');
  const zh = [w.desc, w.detail, (w.story || []).join(' ')].join('')
    .toLowerCase().replace(/\s+/g, '').replace(/,/g, '');

  const nums = [...new Set(en.match(/\d+(?:\.\d+)?/g) || [])];
  const miss = nums.filter(n => !zh.includes(n));
  if (miss.length) {
    console.log(`NO.${no} ${w.title.slice(0, 20)} → 英文有、中文没有的数字：${miss.join(', ')}`);
    hits++;
  }
}

console.log(hits ? `\n共 ${hits} 条需要人看一眼（汉字数字、专名里的数字属正常）` : '\n英文段落的数字全部能在中文材料里对上');
