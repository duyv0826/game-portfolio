// 检查所有 HTML 引用的本地资源是否存在（只读）
import fs from 'fs';
import path from 'path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');

const htmlFiles = fs.readdirSync(ROOT).filter(f => f.toLowerCase().endsWith('.html'));

const ATTR = /(?:src|href|poster|data-src)\s*=\s*["']([^"']+)["']/gi;
const CSSURL = /url\(\s*["']?([^"')]+)["']?\s*\)/gi;

const skip = v =>
  !v ||
  v.includes('${') ||                                  // 模板字符串占位
  /location\.|window\.|document\./.test(v) ||          // JS 表达式
  v.startsWith('%23') ||                               // 编码后的锚点
  (/^\//.test(v) && /\/$/.test(v)) ||                  // 站点根目录，本地不存在属正常
  /^(https?:|\/\/|#|mailto:|tel:|javascript:|data:|blob:)/i.test(v) ||
  v.startsWith('{{');

let missing = 0;
let checked = 0;
const report = [];

for (const f of htmlFiles) {
  const abs = path.join(ROOT, f);
  const text = fs.readFileSync(abs, 'utf8');
  const refs = new Set();
  for (const m of text.matchAll(ATTR)) refs.add(m[1]);
  for (const m of text.matchAll(CSSURL)) refs.add(m[1]);

  for (const raw of refs) {
    if (skip(raw)) continue;
    let v = raw.split('?')[0].split('#')[0].trim();
    if (!v) continue;
    if (/%[0-9A-Fa-f]{2}/.test(v)) { try { v = decodeURIComponent(v); } catch (e) {} }
    const target = v.startsWith('/') ? path.join(ROOT, v.slice(1)) : path.join(ROOT, v);
    checked++;
    if (!fs.existsSync(target)) {
      missing++;
      report.push(`  ${f}  ->  ${raw}`);
    }
  }
}

console.log(`扫描 ${htmlFiles.length} 个 HTML，${checked} 条本地引用，缺失 ${missing} 条`);
if (missing) {
  for (const r of report) console.log(r);
  process.exit(1);
}
