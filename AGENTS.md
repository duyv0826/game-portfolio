# game-portfolio · 协作规则

洪昺森（duyv0826）的个人作品集。静态站，部署在 GitHub Pages：
https://duyv0826.github.io/game-portfolio/

任何人（或 AI）改这个仓库前，先读完这一页。详细操作手册在 `README-入库与发布清单.md`，本文件只留不能踩的线。

## 结构事实

- `index.html` 单文件自包含：样式、脚本、作品数据全部内联，**没有构建步骤、没有框架、没有 CDN**。双击就能跑。
- 唯一数据源是 `index.html` 里的 `const WORKS = [...]`。新增作品只追加一条记录，不要在别处再维护一份数据。
- 图片在 `assets/`，字体在 `assets/fonts/`，附册是 `开发过程与设计思路.html`，学位作品页在 `thesis/`。
- 脚本都在 `scripts/`：`deploy-portfolio.ps1` 发布、`image-batch.ps1` 图片规格化、`portfolio-healthcheck.ps1` 线上巡检。

## 铁律

1. **改 `index.html` 之前先备份**：复制成 `_backup/index-v<NN>-YYYYMMDD.html`。备份在编辑之前，不是之后。
2. **数字必须全站同步**。顶部作品数、筛选栏计数、`og:description`、README 里的条数，任何一处改了就要一起改。历史上因为硬编码 16 / 实际 19 出过一次自相矛盾。
3. **`no` 只增不改**。附册锚点 `DOC_ANCHORS` 的 `w01–w19` 对应 `NO.02–NO.20`（错开一位）；`NO.20` 同时拥有独立案例页 `voice-brawl.html` 与训练场 `voice-brawl-play.html`。改编号会直接打断跳转。要置顶就调整数组顺序，别重排编号。
4. **封面文件名不是按编号推出来的**。`assets/work-N.jpg` 的 N 是历史累积序号，跟 `no` 错开。要引用哪张，去 `assets/` 数实际文件，别用 `no` 算。
5. **文档会过期**。`README-入库与发布清单.md` 里写的「19 条 / 00–18」是当时的快照；当前为 21 条（00–20）。动手前先数 `WORKS` 实际条数，以文件为准，不以文档为准。新增作品后运行 `node scripts/build-works-static.js` 同步静态卡片。
6. **中文文件名不能动**。`开发过程与设计思路.html`、`星尘捕手.html` 这些名字已经被线上 URL 和外部链接引用，只能原地改内容，不许改名、挪目录。
7. **有未提交改动时先停**。动手前跑 `git status`，看不懂的未提交内容（尤其 `thesis/video/`）不要擅自提交或删除。

## 内容口径

- 封面：1280×720 JPEG，≤200KB，用 `scripts/image-batch.ps1` 处理。不允许平台水印，`_backup/`、`assets/_ai_backup/` 里的图不得上线。
- `desc`（卡片首屏那句）：中文 55–86 字，英文 ≤148 字符（1440 桌面两列时卡片约 481px，行数上限见 `-webkit-line-clamp: 2`，超了就被截断）。结构是**约束 → 取舍 → 证据**。证据要能被追问到出处（测试数量、仿真局数、实测毫秒数）。没有样本量的百分比一律不写。
- `desc` 落在单引号 JS 字符串里，文案里的撇号一律写全角 `’`（`XV6’s`、`commands’`）；写成 ASCII `'` 会截断字符串，整站交互直接失效。
- `story`：至少 3 段 —— ①这是什么 ②为什么这么做 ③凭什么说它成立。
- **AI 协作如实写**。这个项目的代码大量由 AI 辅助完成，文案里写「AI 辅助」「与 AI 协作」，不要包装成硬核手写编程能力。
- **不写未测过的数**。《澳里·光景》真人被试那部分还没做，任何位置都不许用仿真数据替代，也不许代拟结论。
- 隐私：页面上不出现手机号、学号、住址。联系入口只有 GitHub 和 Itch.io，账号都是 `duyv0826`。
- 面向读者的文案里不要出现开发者口吻（如「可在 data 中补充」），空态就写「该分类下暂无作品。」

## 改完怎么验

- 跑 `node check-works.js`（脚本内容见 `README-入库与发布清单.md` 第 7 步），或至少自己核对：条数对、`no` 连续无重复、每张 `cover` 文件真实存在、每张卡片至少有 `link` 或 `github` 之一。
- 改过内联脚本或文案后跑 `node scripts/check-inline-js.js`（发布脚本已内置这一步，语法错会直接拦住发布）。
- 1440 和 390 两个宽度各看一遍：卡片不溢出、`desc` 不超过 5 行、模态框能 Esc 关闭且焦点回到原处。改 `desc` 之后要实际渲染确认没被 `line-clamp` 截断，光数字符数不算验过。
- 发布：`powershell -File .\scripts\deploy-portfolio.ps1 -Message "改动说明"`。不确定就先加 `-DryRun` 看它会做什么。
- 部署后**抓线上主页和附册复验**，本地截图不算证据。
- 换封面后线上可能还是旧图：`assets/` 走 Pages CDN，`max-age=600`，加 `?cb=` 也绕不过。等 10 分钟，或改文件名（`work-18-v2.jpg`）并同步改引用。

## 不要做

- 不提交 `_backup/`、`_shots/`、`assets/_ai_backup/`、`*.backup-*`、单文件超 25MB 的东西。部署脚本会拦，别绕。
- 不「顺手」重排编号、批量重命名、改视觉方向。
- 不引入框架、构建工具、npm 依赖、外部 CDN。
- 不改 `robots.txt`、`sitemap.xml`、`og-cover.png`、`favicon*` 的既有行为（新增页面时按需补 sitemap，是唯一例外）。
