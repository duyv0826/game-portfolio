/**
 * 官方页面变更追踪 · 抓取 → 抽事实 → 比对 → 写时间线
 *
 * 只做一件事：把「带数字的可核对句子」从官方页面里捞出来，
 * 跟上一版比，多了什么、少了什么，写进 tracker/data/changelog.json。
 *
 * 它不判断这句话重不重要，也不改写原文。用途是提醒人「这里变了，去看原文」。
 *
 * 用法：
 *   node tracker/track.mjs              正常抓取（GitHub Actions 每天跑）
 *   node tracker/track.mjs --dry        只抓不写文件，用来调某个源
 *   node tracker/track.mjs --only=deepseek-api
 *
 * 依赖：Node 18+，零第三方包。
 */

import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const STATE_DIR = path.join(HERE, 'state');
const DATA_DIR = path.join(HERE, 'data');
const CHANGELOG = path.join(DATA_DIR, 'changelog.json');

const MAX_FACTS = 1200;      // 单页最多留多少句，防止文档页膨胀
const MAX_EVENTS = 400;      // 时间线最多留多少条事件
const REPORT_LIMIT = 60;     // 单次事件最多列多少句
const RESTRUCTURE_AT = 40;   // 单源新增超过这么多句，视为疑似整页改版
const TIMEOUT_MS = 30000;
const RETRIES = 2;

// 只收「能和钱、额度、期限挂钩」的句子
const INTEREST = /(?:¥|￥|\$|USD|CNY|RMB|元|美元|%|token|Token|tokens|credit|Credit|积分|额度|免费|Free|free|试用|trial|截止|until|before|有效期|订阅|subscription|学生|student|student discount)/;

// 页面骨架与页脚噪音，出现这些就不用留
const NOISE = /(?:cookie|Cookie|COOKIE|隐私政策|隐私权|个人信息|版权所有|©|Copyright|All rights reserved|ICP备|ICP证|公网安备|营业执照|扫码|关注公众号|关注我们|订阅我们的|登录|注册|切换语言|简体中文|English|Skip to|跳转到|Table of contents|Was this helpful|这篇文章有帮助|有帮助|没帮助|反馈|举报|复制链接|下载|返回顶部|上一页|下一页|搜索文档|打开菜单|New|Beta 版|Deprecated|了解详情|立即|点击|前往|咨询|联系我们|客服|www\.|https?:\/\/)/;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function decodeEntities(s) {
  const named = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', mdash: '—', ndash: '–', hellip: '…', middot: '·', times: '×', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”' };
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&([a-z]+);/gi, (m, n) => named[n.toLowerCase()] ?? m);
}

function htmlToLines(html) {
  const stripped = html
    .replace(/<!--[\s\S]*?-->/g, '\n')
    .replace(/<(script|style|noscript|svg|template|iframe)\b[\s\S]*?<\/\1>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    // 表格保留整行：同行的价格、单位、模型名必须待在一起，拆成单元格就全成碎片了
    .replace(/<\/(td|th)>/gi, ' ')
    .replace(/<\/(tr|p|div|li|h[1-6]|section|article|dd|dt|pre|table|thead|tbody|figcaption|summary)>/gi, '\n')
    .replace(/<[^>]+>/g, ' ');
  return decodeEntities(stripped)
    .split('\n')
    .map((l) => l.replace(/[\s\u00a0\u3000]+/g, ' ').trim())
    .filter(Boolean);
}

function normalize(s) {
  return decodeEntities(s)
    .normalize('NFKC')
    .replace(/[\s\u00a0\u3000]+/g, ' ')
    .replace(/^[·•\-–—\s]+/, '')
    .replace(/[\s:：,，、]+$/, '')
    .trim();
}

const keyOf = (s) => normalize(s).toLowerCase().replace(/[\s\u00a0]/g, '');

/** 一段文本 → 候选事实句（只保留带数字 + 挂钱/额度/期限词的） */
function extractFacts(lines) {
  const out = [];
  const seen = new Set();
  for (const line of lines) {
    // 表格一行按竖线拆，正文按句读拆，剩下的长句按逗号兜底
    for (let seg of line.split(/[。；;|｜]+/)) {
      seg = normalize(seg);
      if (!seg) continue;
      if (seg.length < 10 || seg.length > 200) continue;
      if (!/\d/.test(seg)) continue;
      if (!INTEREST.test(seg)) continue;
      if (NOISE.test(seg)) continue;
      // 纯导航/纯数字/纯符号串不要
      if (!/[\u4e00-\u9fa5a-zA-Z]/.test(seg)) continue;
      const k = keyOf(seg);
      if (seen.has(k)) continue;
      seen.add(k);
      out.push(seg);
      if (out.length >= MAX_FACTS) return out;
    }
  }
  return out;
}

async function fetchPage(url) {
  let lastErr;
  for (let attempt = 0; attempt <= RETRIES; attempt++) {
    try {
      const res = await fetch(url, {
        headers: {
          'user-agent': 'Mozilla/5.0 (compatible; portfolio-price-tracker/1.0; +https://duyv0826.github.io/game-portfolio/)',
          'accept': 'text/html,application/xhtml+xml',
          'accept-language': 'zh-CN,zh;q=0.9,en;q=0.8',
        },
        redirect: 'follow',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const html = await res.text();
      if (html.length < 500) throw new Error(`响应过短（${html.length} 字节）`);
      return html;
    } catch (err) {
      lastErr = err;
      if (attempt < RETRIES) await sleep(1500 * (attempt + 1));
    }
  }
  throw lastErr;
}

function shanghaiDate(d = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return fallback;
  }
}

async function main() {
  const args = process.argv.slice(2);
  const dry = args.includes('--dry');
  const only = args.find((a) => a.startsWith('--only='))?.slice('--only='.length);

  const cfg = await readJson(path.join(HERE, 'sources.json'), null);
  if (!cfg?.sources?.length) throw new Error('tracker/sources.json 读不到或为空');

  const list = only ? cfg.sources.filter((s) => s.id === only) : cfg.sources;
  if (!list.length) throw new Error(`没有匹配 --only=${only} 的源`);

  await mkdir(STATE_DIR, { recursive: true });
  await mkdir(DATA_DIR, { recursive: true });

  const today = shanghaiDate();
  const nowIso = new Date().toISOString();
  const prevLog = await readJson(CHANGELOG, { events: [] });
  const prevEvents = Array.isArray(prevLog.events) ? prevLog.events : [];

  const sourcesOut = [];
  const newEvents = [];

  for (const src of list) {
    const stateFile = path.join(STATE_DIR, `${src.id}.json`);
    const prev = await readJson(stateFile, null);
    const prevFacts = Array.isArray(prev?.facts) ? prev.facts : [];

    let status = 'ok';
    let error = null;
    let facts = [];
    let html = '';

    try {
      html = await fetchPage(src.url);
      facts = extractFacts(htmlToLines(html));
      if (facts.length < 5) throw new Error(`只抽到 ${facts.length} 句，页面结构可能变了`);
    } catch (err) {
      status = 'fail';
      error = String(err.message || err);
    }

    const row = {
      id: src.id,
      name: src.name,
      vendor: src.vendor,
      url: src.url,
      note: src.note,
      status,
      error,
      capturedAt: status === 'ok' ? nowIso : (prev?.capturedAt ?? null),
      triedAt: nowIso,
      factCount: status === 'ok' ? facts.length : prevFacts.length,
    };

    if (status === 'ok') {
      const prevKeys = new Set(prevFacts.map(keyOf));
      const nowKeys = new Set(facts.map(keyOf));
      const added = prevFacts.length ? facts.filter((f) => !prevKeys.has(keyOf(f))) : [];
      const removed = prevFacts.length ? prevFacts.filter((f) => !nowKeys.has(keyOf(f))) : [];

      row.added = added.length;
      row.removed = removed.length;

      if (!prevFacts.length) {
        newEvents.push({
          date: today,
          kind: 'baseline',
          sourceId: src.id,
          sourceName: src.name,
          sourceUrl: src.url,
          capturedAt: nowIso,
          counts: { added: 0, removed: 0 },
          factCount: facts.length,
          added: [],
          removed: [],
        });
      } else if (added.length || removed.length) {
        newEvents.push({
          date: today,
          kind: 'change',
          sourceId: src.id,
          sourceName: src.name,
          sourceUrl: src.url,
          capturedAt: nowIso,
          counts: { added: added.length, removed: removed.length },
          factCount: facts.length,
          restructure: added.length >= RESTRUCTURE_AT,
          added: added.slice(0, REPORT_LIMIT),
          removed: removed.slice(0, REPORT_LIMIT),
          truncated: added.length > REPORT_LIMIT || removed.length > REPORT_LIMIT,
        });
      }

      if (!dry) {
        await writeFile(
          stateFile,
          JSON.stringify({ sourceId: src.id, url: src.url, capturedAt: nowIso, status: 'ok', facts }, null, 1),
          'utf8',
        );
      }
    } else {
      row.added = null;
      row.removed = null;
      newEvents.push({
        date: today,
        kind: 'error',
        sourceId: src.id,
        sourceName: src.name,
        sourceUrl: src.url,
        capturedAt: nowIso,
        counts: { added: 0, removed: 0 },
        error,
        added: [],
        removed: [],
      });
    }

    sourcesOut.push(row);
    const mark = { ok: '  ok ', fail: ' FAIL' }[status];
    console.log(`[${mark}] ${src.id.padEnd(22)} facts=${String(row.factCount).padStart(4)}  +${row.added ?? '-'} -${row.removed ?? '-'}${error ? '  ' + error : ''}`);
  }

  // 只跑单个源时，其余源的现状沿用上一次 changelog，别把它们抹掉
  const keep = only ? (prevLog.sources || []).filter((s) => !sourcesOut.some((o) => o.id === s.id)) : [];
  const mergedSources = [...sourcesOut, ...keep];

  const events = [...newEvents, ...prevEvents].slice(0, MAX_EVENTS);
  const latest = sourcesOut.find((s) => s.capturedAt)?.capturedAt ?? prevLog.updatedAt ?? null;

  const payload = {
    updatedAt: nowIso,
    date: today,
    generatedBy: 'tracker/track.mjs · GitHub Actions',
    policy: 'presentational-only：只记录差异，不改写原文，不判断优先级',
    sources: mergedSources,
    events,
  };

  if (dry) {
    console.log('\n--dry：不写文件。本批事件 ' + newEvents.length + ' 条');
    for (const e of newEvents) {
      console.log(`\n· ${e.sourceName} [${e.kind}] +${e.counts.added} -${e.counts.removed}`);
      for (const a of e.added.slice(0, 6)) console.log(`   + ${a}`);
      for (const r of e.removed.slice(0, 6)) console.log(`   - ${r}`);
    }
    return;
  }

  await writeFile(CHANGELOG, JSON.stringify(payload, null, 1), 'utf8');
  const changed = newEvents.filter((e) => e.kind === 'change').length;
  console.log(`\n写入 ${path.relative(process.cwd(), CHANGELOG)}：${events.length} 条事件（本次新增 ${newEvents.length}，其中变更 ${changed}）`);
}

main().catch((err) => {
  console.error('追踪失败：', err);
  process.exit(1);
});
