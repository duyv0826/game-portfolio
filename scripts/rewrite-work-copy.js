// 用超算互联网 GLM-5.3-Flash 批量重写作品集 desc，输出预览稿（不改 index.html）
// 用法：node scripts/rewrite-work-copy.js [--limit N] [--concurrency 3]
// 依赖：环境变量 SCNET_API_KEY；模型 GLM-5.3-Flash（免费额度，2026-12-14 到期）

const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const FILE = path.join(ROOT, 'index.html');
const OUT_MD = path.join(ROOT, `改写预览-${new Date().toISOString().slice(0, 10)}.md`);
const OUT_JSON = path.join(ROOT, 'scripts', 'works-desc-rewrite.json');

const API = 'https://api.scnet.cn/api/llm/v1/chat/completions';
const MODEL = 'GLM-5.3-Flash';
const KEY = process.env.SCNET_API_KEY;
if (!KEY) { console.error('缺少环境变量 SCNET_API_KEY'); process.exit(1); }

const args = process.argv.slice(2);
const limitArg = args.indexOf('--limit');
const LIMIT = limitArg > -1 ? parseInt(args[limitArg + 1], 10) : Infinity;
const concArg = args.indexOf('--concurrency');
const CONC = concArg > -1 ? parseInt(args[concArg + 1], 10) : 3;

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
目标是技术策划 / 关卡验证 / 游戏 UX 岗。用户明确排斥「AI 味」：不要堆形容词、不要空话、不要"赋能/打造/深度融合/极具张力"这类词。

改写规则：
1. 只改表达，不改事实。原文出现的所有数字、比例、局数、时长、模型名、引擎与库名（Unity 6 / FishNet / Vosk / YOLOv8 等）必须原样保留。
2. 结构：先一句「做了什么」，再一句「怎么验证 / 得到什么结论」，能带数字就带数字。
3. 长度 60–110 个汉字，最多两句半，不要分点、不要小标题。
4. 动词开头，被动改主动；删掉自我评价词（"扎实""深入""丰富"）。
5. 不出现第一人称"我"，不出现"本项目"。
6. 只输出改写后的正文，不要解释、不要引号、不要前缀。`;

function promptOf(w) {
  return `标题：${w.title}\n类型：${w.type || ''}\n标签：${(w.tags || []).join(' / ')}\n原文：${w.desc}`;
}

async function callModel(w) {
  const body = {
    model: MODEL,
    messages: [
      { role: 'system', content: SYSTEM },
      { role: 'user', content: promptOf(w) },
    ],
    max_tokens: 1200,
    temperature: 0.4,
    // 关闭深度思考，避免推理 token 占满预算（GLM-5.3-Flash 支持该开关）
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

(async () => {
  const targets = WORKS.slice(0, Number.isFinite(LIMIT) ? LIMIT : WORKS.length);
  console.log(`作品 ${WORKS.length} 个，本次处理 ${targets.length} 个，并发 ${CONC}`);
  const results = new Array(targets.length);
  let cursor = 0, done = 0;
  const total = { prompt_tokens: 0, completion_tokens: 0, total_tokens: 0 };

  async function worker() {
    while (cursor < targets.length) {
      const idx = cursor++;
      const w = targets[idx];
      const r = await callModel(w);
      results[idx] = { work: w, ...r };
      done++;
      if (r.usage) for (const k of Object.keys(total)) total[k] += r.usage[k] || 0;
      console.log(`[${done}/${targets.length}] ${w.title.slice(0, 24)} ${r.error ? 'FAIL ' + r.error : 'ok ' + r.text.length + '字'}`);
    }
  }
  await Promise.all(Array.from({ length: Math.min(CONC, targets.length) }, worker));

  const ok = results.filter(r => r && !r.error);
  const fail = results.filter(r => r && r.error);
  const lines = [
    `# 作品集文案改写预览（${new Date().toISOString().slice(0, 10)}）`,
    '',
    `- 模型：${MODEL}（超算互联网免费额度）`,
    `- 成功 ${ok.length} / 失败 ${fail.length}；token 消耗 ${JSON.stringify(total)}`,
    '- 本文件只是预览，index.html 未改动；确认后再写入 WORKS 的 desc 并重跑 scripts/build-works-static.js',
    '',
  ];
  for (const r of results) {
    if (!r) continue;
    lines.push(`## ${r.work.title}`, '');
    lines.push('**原**：' + r.work.desc.replace(/\n/g, ' '), '');
    lines.push('**新**：' + (r.error ? `（失败：${r.error}）` : r.text), '');
  }
  fs.writeFileSync(OUT_MD, lines.join('\n'), 'utf8');
  fs.writeFileSync(OUT_JSON, JSON.stringify(
    ok.map(r => ({ href: r.work.href, title: r.work.title, old: r.work.desc, new: r.text })),
    null, 2), 'utf8');
  console.log('OUT_MD:', OUT_MD);
  console.log('OUT_JSON:', OUT_JSON);
})();
