// 校验 index.html 内联脚本的语法，防止字符串里的撇号/引号把整段 JS 弄崩
// 用法：node scripts/check-inline-js.js [文件路径]   （0 通过 / 1 有错）
const fs = require('fs');
const vm = require('vm');

const P = process.argv[2] || 'D:\\projects\\game-portfolio\\index.html';
const html = fs.readFileSync(P, 'utf8');

const blocks = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)];
let bad = 0, checked = 0;

for (const b of blocks) {
  const attrs = b[1] || '';
  if (/\bsrc\s*=/.test(attrs)) continue;          // 外链脚本跳过
  if (/type\s*=\s*["'](application\/(ld\+)?json|text\/template)/i.test(attrs)) continue;

  const code = b[2];
  if (!code.trim()) continue;
  checked++;

  const offset = html.slice(0, b.index).split('\n').length;
  try {
    new vm.Script(code, { filename: 'index.html' });
  } catch (e) {
    bad++;
    const line = offset + (e.lineNumber || 0) - 1;
    console.log('✗ 第 ' + line + ' 行附近：' + e.message);
    if (e.lineNumber) {
      const src = code.split('\n')[e.lineNumber - 1] || '';
      console.log('    ' + src.trim().slice(0, 120));
    }
  }
}

// WORKS / WORKS_EN 能否 eval（数据层单独兜一层）
for (const name of ['WORKS = [', 'WORKS_EN = {']) {
  const i = html.indexOf(name);
  if (i < 0) { console.log('✗ 找不到 ' + name); bad++; continue; }
  const open = html[i + name.length - 1];
  const close = open === '[' ? ']' : '}';
  let depth = 0, q = null, esc = false, j = i + name.length - 1;
  for (; j < html.length; j++) {
    const c = html[j];
    if (q) {
      if (esc) esc = false;
      else if (c === '\\') esc = true;
      else if (c === q) q = null;
      continue;
    }
    if (c === "'" || c === '"' || c === '`') { q = c; continue; }
    if (c === open) depth++;
    else if (c === close) { depth--; if (depth === 0) break; }
  }
  try {
    const v = eval('(' + html.slice(i + name.length - 1, j + 1) + ')');
    console.log('✓ ' + name.replace(' = ', '') + ' 可求值，' + (Array.isArray(v) ? v.length + ' 条' : Object.keys(v).length + ' 条'));
  } catch (e) {
    bad++;
    console.log('✗ ' + name.replace(' = ', '') + ' 求值失败：' + e.message);
  }
}

console.log(bad ? '\n' + bad + ' 处问题' : '\n内联脚本语法正常（检查 ' + checked + ' 段）');
process.exit(bad ? 1 : 0);
