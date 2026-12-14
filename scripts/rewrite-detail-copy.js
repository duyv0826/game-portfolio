// 用超算互联网 GLM-5.3-Flash 批量重写作品集 detail（详情弹窗长文案），只出预览，不改 index.html
// 用法：node scripts/rewrite-detail-copy.js [--limit N] [--concurrency 3] [--dry]
// 依赖：环境变量 SCNET_API_KEY

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const FILE = path.join(ROOT, 'index.html');
const STAMP = new Date().toISOString().slice(0, 10);
const OUT_MD = path.join(ROOT, `改写预览-detail-${STAMP}.md`);
const OUT_JSON = path.join(ROOT, 'scripts', 'works-detail-rewrite.json');

const API = 'https://api.scnet.cn/api/llm/v1/chat/completions';
const MODEL = 'GLM-5.3-Flash';
const KEY = process.env.SCNET_API_KEY;
if (!KEY) { console.error('缺少环境变量 SCNET_API_KEY'); process.exit(1); }

const args = process.argv.slice(2);
const limitArg = args.indexOf('--limit');
const LIMIT = limitArg > -1 ? parseInt(args[limitArg + 1], 10) : Infinity;
const concArg = args.indexOf('--concurrency');
const CONC = concArg > -1 ? parseInt(args[concArg + 1], 10) : 3;
const DRY = args.includes('--dry');

// ---------- 从 index.html 的 WORKS 数组取出作品 ----------
const html = fs.readFileSync(FILE, 'utf8');
const start = html.indexOf('const WORKS = [');
if (start < 0) { console.error('找不到 WORKS 数组'); process.exit(1); }
const arrStart = html.indexOf('[', start);
let depth = 0, i = arrStart, end = -1, inStr = null, isEsc = false;
for (; i < html.length; i++) {
  const ch = html[i];
  if (inStr) {
    if (isEsc) { isEsc = false; continue; }
    if (ch === '\\') { isEsc = true; continue; }
    if (ch === inStr) inStr = null;
    continue;
  }
  if (ch === '"' || ch === "'" || ch === '`') { inStr = ch; continue; }
  if (ch === '[') depth++;
  else if (ch === ']') { depth--; if (depth === 0) { end = i; break; } }
}
if (end < 0) { console.error('WORKS 数组括号不闭合'); process.exit(1); }
const WORKS = eval('(' + html.slice(arrStart, end + 1) + ')');

const SYSTEM = `你是求职作品集的文案编辑。作者是澳门科技大学互动媒体艺术（游戏设计方向）硕士研究生洪昺森，
目标是技术策划 / 关卡验证 / 游戏 UX 岗。作者明确排斥「AI 味」：不堆形容词、不写空话、不用"赋能/打造/深度融合/极具张力/值得关注"这类词，不写自我评价。

这是作品卡片点开后弹窗里的项目说明长文案（detail 字段），读者是会点进去细看的人。

改写规则：
1. 只改表达，不改事实。原文中出现的所有数字、比例、局数、时长、人数、日期、模型名、引擎与库名（Unity / Unity 6 / FishNet / Vosk / EOS P2P / YOLOv8 / XV6 等）必须一字不改地保留。
2. 保留原文的证据口径：哪些是已完成的实测结果、哪些是尚未采集的目标值，必须照原样区分，不得把"目标"写成"结果"，不得添加原文没有的结论。
3. 保留原文的边界声明（哪部分不是本人做的、哪部分没有做），不得删除或弱化。
4. 结构：先说这是什么、做了什么，再说怎么验证 / 得到什么结论。改写后可删冗余修饰，但不得删事实句。
5. 长度控制在原文的 0.8–1.0 倍，不要变长，不分点、不加小标题。
6. 不出现第一人称"我"，不出现"本项目"。
7. 只输出改写后的正文，不要解释、不要引号、不要前缀。`;

function promptOf(w) {
  return `标题：${w.title}\n类型：${w.type || ''}${w.status ? '｜' + w.status : ''}\n标签：${(w.tags || []).join(' / ')}\n原文：${w.detail}`;
}

async function callModel(w) {
  const body = {
    model: MODEL,
    messages: [
      { role: 'system', content: SYSTEM },
      { role: 'user', content: promptOf(w) },
    ],
    max_tokens: 1200,
    temperature: 0.3,
    chat_template_kwargs: { enable_thinking: false },
  };
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const res = await fetch(API, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${KEY}` },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(150000),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 120)}`);
      const data = await res.json();
      const raw = (data.choices?.[0]?.message?.content || '').trim();
      if (!raw) throw new Error('空返回');
      const cleaned = raw.replace(/^["“]|["”]$/g, '').replace(/\s*\n+\s*/g, ' ').trim();
      return { text: cleaned, usage: data.usage || {} };
    } catch (e) {
      if (attempt === 2) return { error: e.message };
      await new Promise(r => setTimeout(r, 1500 * (attempt + 1)));
    }
  }
}

// 数字与专名守卫：原文里出现的数字/英文专名，改写后必须仍存在
function guard(oldText, newText) {
  const nums = (oldText.match(/\d+(?:\.\d+)?%?/g) || []);
  const missNum = [...new Set(nums)].filter(n => !newText.includes(n));
  const tokens = (oldText.match(/[A-Za-z][A-Za-z0-9.+#-]{1,}/g) || []);
  const missTok = [...new Set(tokens)].filter(t => !newText.toLowerCase().includes(t.toLowerCase()));
  const lenRatio = newText.length / oldText.length;
  return {
    ok: missNum.length === 0 && missTok.length === 0 && lenRatio <= 1.15 && lenRatio >= 0.6,
    missNum, missTok, lenRatio: Number(lenRatio.toFixed(2)),
  };
}

(async () => {
  const pool = WORKS.filter(w => w.detail && w.detail.length > 40);
  const targets = pool.slice(0, Number.isFinite(LIMIT) ? LIMIT : pool.length);
  console.log(`detail 可改写 ${pool.length} 条，本次处理 ${targets.length} 条，并发 ${CONC}${DRY ? '（dry: 不出文件）' : ''}`);
  const results = new Array(targets.length);
  let cursor = 0, done = 0;
  const total = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 };

  async function worker() {
    while (cursor < targets.length) {
      const idx = cursor++;
      const w = targets[idx];
      const r = await callModel(w);
      const g = r.error ? null : guard(w.detail, r.text);
      results[idx] = { work: w, ...r, guard: g };
      done++;
      if (r.usage) for (const k of Object.keys(total)) total[k] += r.usage[k] || 0;
      const tag = r.error ? 'FAIL ' + r.error : (g.ok ? 'ok' : `WARN 漏[${[...g.missNum, ...g.missTok].join(',')}] 比例${g.lenRatio}`);
      console.log(`[${done}/${targets.length}] ${w.title.slice(0, 22)} ${r.error ? tag : tag + ' ' + r.text.length + '字'}`);
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONC, targets.length) }, worker));

  const ok = results.filter(r => r && !r.error);
  const warn = ok.filter(r => !r.guard.ok);
  const fail = results.filter(r => r && r.error);
  const lines = [
    `# 作品集 detail 文案改写预览（${STAMP}）`,
    '',
    `- 模型：${MODEL}（超算互联网免费额度）`,
    `- 成功 ${ok.length} / 失败 ${fail.length}；数字或专名对不上的 ${warn.length} 条已标 ⚠`,
    `- token 消耗 ${JSON.stringify(total)}`,
    '- 本文件只是预览，index.html 未改动',
    '',
  ];
  for (const r of results) {
    if (!r) continue;
    lines.push(`## ${r.work.no} ${r.work.title}${r.guard && !r.guard.ok ? ' ⚠' : ''}`, '');
    lines.push('**原**（' + r.work.detail.length + '字）：' + r.work.detail, '');
    if (r.error) lines.push('**新**：（失败：' + r.error + '）', '');
    else {
      lines.push('**新**（' + r.text.length + '字）：' + r.text, '');
      if (!r.guard.ok) lines.push(`> 守卫：漏数字 [${r.guard.missNum.join(', ')}]，漏专名 [${r.guard.missTok.join(', ')}]，长度比 ${r.guard.lenRatio}`, '');
    }
  }

  if (DRY) {
    for (const r of results) {
      if (!r) continue;
      console.log('\n=== ' + r.work.no + ' ' + r.work.title + ' ===');
      console.log('原：' + r.work.detail);
      console.log('新：' + (r.error || r.text));
    }
    console.log('DRY：未写文件。');
  } else {
    fs.writeFileSync(OUT_MD, lines.join('\n'), 'utf8');
    fs.writeFileSync(OUT_JSON, JSON.stringify(
      ok.map(r => ({ no: r.work.no, title: r.work.title, old: r.work.detail, new: r.text, guard: r.guard })),
      null, 2), 'utf8');
    console.log('OUT_MD:', OUT_MD);
    console.log('OUT_JSON:', OUT_JSON);
  }
  console.log('TOKENS:', JSON.stringify(total));
})();
