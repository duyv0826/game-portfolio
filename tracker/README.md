# tracker · 官方定价页变更追踪

页面在仓库根目录 `policy-tracker.html`，数据与脚本都在这里。零第三方依赖，Node 18+ 就能跑。

## 它做什么

1. 按 `sources.json` 抓每个官方页面的 HTML。
2. 剥掉脚本、样式与页脚，按行拆句，只留「含数字 + 提到价格／额度／期限」的句子（10–200 字）。
3. 和 `state/<id>.json` 里的上一版逐句比对，键是去掉空白后的小写文本。
4. 有差异就追加一条事件到 `data/changelog.json`；首次抓到只记 `baseline`，不算变更；抓取失败记 `error`，不静默跳过。

## 本地跑

```powershell
node tracker/track.mjs                # 正常抓取，写 state/ 与 data/
node tracker/track.mjs --dry          # 只抓不写，调源时用
node tracker/track.mjs --only=deepseek-api   # 只跑一个源
```

调完看页面：

```powershell
node _tools/serve.js 8932 .           # 再开 http://127.0.0.1:8932/policy-tracker.html
```

`policy-tracker.html` 用 `fetch` 读 `tracker/data/changelog.json`，直接双击文件（`file://`）读不到，必须走本地服务器或线上。

## 加一个源

在 `sources.json` 的数组里追加一条：

```json
{ "id": "unique-id", "name": "页面标题", "vendor": "厂商", "url": "https://…", "note": "这页盯的是什么" }
```

加完先 `--only=unique-id --dry` 看抽出来的句子对不对。抽不到或全是噪音就别加——服务端渲染的文档页最好抓，纯前端渲染的页（内容靠 JS 加载）抓回来只有菜单。

已被验证抓不到、暂时没加的：阿里云百炼（SPA 空壳）、火山方舟（同样，返回的 98 万字符几乎全是菜单）、OpenAI pricing（本机 403）、Gemini API pricing（本机连不通，境外网络应该可以）、智谱 bigmodel（SPA）。

## 已知局限

- 只做句子集合比对，不理解语义；改一个数字就算新句，换行或标点小改也可能算。
- 表格整行保留，但单句脱离原表时会丢上下文（比如只剩「输入 $0.15 输出 $0.66」，没有模型名）。
- 页面轮播广告、A/B 文案会造成假变更，`NOISE` 正则挡了常见的一批，挡不全。
- 单页新增 ≥ 40 句按「疑似整页改版」处理，只报数不逐句列。

## 定时

`.github/workflows/tracker.yml`，每天 01:20 UTC（北京 09:20）跑一次，有 diff 才提交。手动触发走 `workflow_dispatch`。

**仓库要给 Actions 写权限**：Settings → Actions → General → Workflow permissions → Read and write permissions。个人仓库新建时默认是只读，不打开的话任务能抓、但提交会被 403 拒掉；workflow 里已经把这一步的报错指向这个开关。

不想动仓库设置的话，退路是在本机用任务计划程序每天跑一次 `node tracker/track.mjs`，再 `git commit / push`（本机走 SSH 密钥，不依赖 Actions 令牌）。代价是电脑得开着。
