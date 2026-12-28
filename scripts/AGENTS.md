# 脚本与数据管线（scripts/）：AGENTS.md

本文件收录 `scripts/` 域：仓库校验脚本、数据管线、抓取工作流与对拍；全局规则见根 `AGENTS.md`。

## 目录

- Commands
- 校验脚本
- 约定与决策
  - 列表变动与部署
  - 旧配置
  - 数据管线
  - 抓取约定
  - rclone
  - 对拍

## Commands

- **本地门槛与 CI 覆盖关系**：prek hooks 已覆盖 CI lint job 的全部检查（lint、check、三包 typecheck、config、i18n、jsdoc、md、docs、icons、ui、colors、css、template），外加 format 与 test，提交时自动全量跑，不要绕过。
  - 本地与 CI 存在环境差异，hooks 全绿不等于 CI 全绿。push 后仍要盯 CI 结果，扫描类检查以 CI 为最终闸。#417 的 check:i18n 曾本地 hook 放行多行注释而 CI 拦截，根因未定论。
  - 扫描类检查脚本经 `scripts/tracked.ts` 自己调 `git ls-files` 取清单：受检范围写在各脚本头注下的 `PATHSPECS`，
    pathspec 作为独立参数直传 git、不经 shell，package.json 里只写 `node scripts/<脚本>.ts`。新增同型检查照此办理。
    `scripts/check-md.sh` 是例外，它做 markdownlint 的 per-glob 分流。
  - 行尾由 `.gitattributes` 统一 LF 检出（oxfmt 的 endOfLine 只认固定值、不支持 auto，默认 lf）：Windows 工作副本
    出现 CRLF 全仓格式假阳性时先重检出再排查，不要改 autocrlf 或配 endOfLine: crlf（会反过来打爆 CI 的 LF 检出）。
- `pnpm build`：多语构建入口（`scripts/build-site.ts`）：en、zh-cn、ja 三个主站 flavor 各跑一遍（各自经 `BUILD_OUT` 落临时目录）后组装。
  - 组装结构、多语 chunk 合并与版本坑见 `scripts/assemble-site.ts` 头注；`node scripts/assemble-site.ts` 单独跑组装（CI verify job 的 matrix 路径：flavor 在独立 runner 单遍 build，artifact 汇合后组装，不经 `pnpm build`）。
  - `pnpm build:flavor` 跑单遍。
- `node scripts/fetch-tables.ts`：本地跑数据管线（基线经 rclone 同步自 R2，用户层经站点 Worker 的内部接口读取，需要 `INTERNAL_API_TOKEN`；写表数据、v2 搜索索引、`health.json` 与 `warnings.log`；产物已 gitignore）
- `node scripts/fetch-table-once.ts --url=<表源> --request-id=<id> --out-dir=./out [--mode=add|recheck]`：单表抓取（复用管线抓取与命名逻辑）：数据目录供 `fetch-table` 工作流上传到 R2，抓取结果与状态经内部接口写进 D1
- `pnpm test:parity`：手动新旧实现对拍（用公开 R2 基线与归档工具 v0.4.2 的二进制，逐对象比对表数据与 tables.json；`PARITY_LIMIT` 可只对拍前 N 张表）
  - v2 索引解码回目录集合，与旧实现的 v1 索引逐 term 比对，锁定紧凑格式不改变语义。
- `pnpm check:quotes`：全量中文引号检查（扩展名与 `static/` 排除规则在脚本的 `PATHSPECS`，prek hook 与 CI 共用）
- `pnpm check:icons`：UI 模板图标纪律检查（src 下 `.svelte` 禁 emoji 与符号图标；范围与禁用集见脚本头注，prek hook 与 CI 共用）
- `pnpm check:ui`：按钮与链接令牌纪律检查（src 下 `.svelte` 的按钮/chip 禁手写皮肤指纹、a 元素禁裸用 text-accent、圆角默认档越出玻璃阶梯；范围与指纹集见脚本头注，prek hook 与 CI 共用）
- `pnpm check:template`：Svelte 模板纪律检查（src 下 `.svelte` 的 button 必须显式写 type、`target="_blank"` 的 a 必须带 rel noopener noreferrer、禁用 `{@html}`；口径见脚本头注，prek hook 与 CI 共用）
- `pnpm check:md`：markdownlint 全量检查（配置在 `.markdownlint.toml`，default 全规则、行宽 200；`content/` 文章因 CJK 软换行渲染约束关闭 MD013/MD025/MD033，
  `src/routes/` 路由级 md 的 h1 由标题卡组件承担故关闭 MD041，分流写法在 `scripts/check-md.sh`；prek hook 与 CI 共用）
- `R2_BUCKET=<桶名> node scripts/check-r2-cors.ts`：与线上桶 CORS policy 比对（需 Cloudflare 凭据；只读）
- `node scripts/check-redirect-rules.ts`：与线上旧主机 zone 的 301 规则比对（需 `CLOUDFLARE_RULES_TOKEN`；只读）
- `pnpm check:cache`：与线上 zone 的 `http_request_cache_settings` entrypoint 比对（需 `RULES_TOKEN`；只读）

## 校验脚本

- `scripts/check-cn-quotes.ts`：中文文本引号规范（GB/T 15834-2011）。两档策略：
  - Markdown（`.md`/`.svx`）扫直引号、全角无向引号与直角引号，跳过 frontmatter、代码块、行内代码与 HTML 标签（这些位置的引号是语法）。
  - 代码与配置类型只扫直角引号与全角无向引号（ASCII 直引号在代码里是字符串与语法，无法与注释引号机械区分，不扫）。
  - `static/` 为数据资产（含日文原文）不扫；行内含 `cn-quotes-ignore` 注释可豁免单行（字符映射表、测试断言等“引号即数据”场景，豁免与原因就近可见）。
  - `pnpm check:quotes` 调用它，prek hook 与 CI 共用同一份扩展名清单。
  - 日语内容豁免（`messages/ja.json` 与 `*.ja.md`）：日语正式引号为 U+300C/U+300D，与简中排版规则不同，不适用本检查；其余门槛（易混淆字符、i18n 覆盖）照常约束这些文件。
- `scripts/check-commit-msg.ts`：Conventional Commits 格式校验（见根 `AGENTS.md` 的“提交格式”节），prek commit-msg stage 与 CI 的 PR job 共用。
- `scripts/check-ui-icons.ts`：UI 模板图标纪律：`src/**/*.svelte` 禁用 emoji 主区（U+1F300 至 U+1FAFF）与历史图标符号（⏳⚠✓✕✗▶▼○），图标一律走 @lucide/svelte 组件。
  - 文案层排版箭头（→，U+2192）不在禁用集。
  - `pnpm check:icons` 调用它，prek hook 与 CI 共用。
- `scripts/check-ui-tokens.ts`：按钮与链接令牌纪律：任意元素的 class 禁圆角默认档 rounded-sm/md/lg/xl/2xl（rounded-full 圆形豁免，玻璃阶梯 rounded-glass-* 兼作全站圆角尺）。
  - button/label 元素的 class 禁 cursor-pointer 配圆角或“描边加底色”的 chip 皮肤指纹；a 元素禁裸用 text-accent（行内主链接走 linkInline、正文强调链走 linkAccent）。
  - 皮肤指纹规则豁免玻璃与图标原语组件（`src/lib/components/ui/`，视觉形态定义本体）；圆角尺规则对 ui/ 同样生效。
  - `pnpm check:ui` 调用它，prek hook 与 CI 共用。
- `scripts/check-hex-colors.ts`：语义色十六进制字面量守门：src 下 `.svelte`/`.ts` 禁 `#RRGGBB`/`#RRGGBBAA` 六与八位字面量（三、四位 shorthand 刻意不拦，全 hex 英文词会撞锚点串误报），一律走令牌工具类、var(--color-*) 或 @theme。
  - `src/routes/layout.css`（@theme 与主题块）是唯一豁免源，不在受检清单。packages 的画布段位色板（levelSegmentColor）属领域计算色，不在范围。
  - `pnpm check:colors` 调用它，prek hook 与 CI 共用。
- `scripts/check-css-colocation.ts`：全局类归位纪律：`src/routes/layout.css` 的 @layer components 内每个类选择器，在 src 下的 `.svelte` 消费者文件数至少为 2（穿透 ui-classes 令牌统计，`*Class` 结尾的 prop 也算消费者）。
  - 运行时由 JS 加到元素上的拖拽态类不计。
  - 恒全量扫描，不接 argv 文件清单。`pnpm check:css` 调用它，prek hook 与 CI 共用。
- `scripts/check-svelte-template.ts`：Svelte 模板纪律（oxlint 只查 script 块，模板层由本脚本补位），三条断言：
  - `<button>` 必须显式写 type 属性，防表单内默认 submit；
  - `target="_blank"` 的 `<a>` 必须带 rel 且同时含 noopener 与 noreferrer；
  - 禁止 `{@html}` 原始 HTML 注入，结构走组件与 Svelte 模板。
  - 用 svelte/compiler 的 modern AST 扫描，判定逻辑拆纯函数由相邻单测锁定；`pnpm check:template` 调用它，prek hook 与 CI 共用。
- `scripts/check-site-config.ts`：离线一致性校验（五条断言：wrangler routes 与 worker hosts 完全一致、工作流无硬编码域名、CORS 覆盖 `origin`、版本来源唯一（devEngines 范围加工作流不传 pnpm 版本）、wrangler vars 与 R2 配置一致）。
  - `pnpm check:config` 调用它，prek hook 与 CI 都跑。
- `scripts/check-i18n-coverage.ts`：i18n 覆盖校验，七条断言：
  - 三语 key 对称、占位符一致；
  - 源码引用与 Worker 错误码常量表（`@brightmeows/mirror/api` 的 `API_ERROR_CODES` 全部值）与共享表强验证消息键表（`@brightmeows/mirror/shared-strict` 的 `STRICT_EDITOR_MESSAGE_KEYS`，动态键的单一来源）存在于 messages；
  - Worker 源码里的 `code:` 字面量视为漂移；
  - 死 key；
  - src 残留中日韩字符（注释/console/测试/AGENTS/领域术语按豁免清单）；
  - en 值漏翻（语言自称键豁免）。
  - 参与域两层命名：editor/shared/admin/bmsdata/topbar/table 的 key 必须 `<域>.<组>.<名>`（`TWO_LEVEL_DOMAINS` 清单；api 协议域与 mirror/common/search/batch 散装域豁免）。
  - `pnpm check:i18n` 调用它，prek hook 与 CI 都跑；豁免口径见脚本头注。
- `scripts/check-jsdoc.ts`：导出函数 JSDoc 覆盖校验：`export function` 与 `export const` 箭头/函数表达式必须有 `/** */` 且去掉 tag 行后有非空描述。
  - 范围 `src/`、`packages/`、`scripts/` 的非测试 `.ts`（`.svelte` 组件脚本与 `*.test.ts` 豁免，`.d.ts` 与 paraglide 生成物不参与）。
  - `pnpm check:jsdoc` 调用它，prek hook 与 CI 都跑；判定逻辑拆纯函数由相邻单测锁定。
  - TS 7 根导出不再提供编译器 API，脚本经 `typescript/sync` 调原生编译器创建 SourceFile，AST 判定用 `typescript/ast` 的类型与守卫。
  - oxlint 原生未实现 `jsdoc/require-jsdoc`，JS 插件机制承载 eslint-plugin-jsdoc 仍为 alpha，故自造；原生实现该规则后退役换规则。
- `scripts/check-r2-cors.ts`：只读比对桶 CORS policy 与配置（需 `CLOUDFLARE_API_TOKEN`/`CLOUDFLARE_ACCOUNT_ID`/`R2_BUCKET`）；不在日常 CI 跑，由 `config-drift.yml` 在配置变更的 PR 与手动触发时调用。
- `scripts/check-redirect-rules.ts`：只读比对 `config/redirects.json` 所列 zone 的 `http_request_dynamic_redirect` entrypoint 与配置。
  - 凭据：需 `CLOUDFLARE_RULES_TOKEN`，权限 `Zone / Dynamic URL Redirects / Read` 加 `Zone / Zone / Read`，scoped 到旧主机 zone。
  - 由 `config-drift.yml` 在配置变更的 PR、每周 schedule 与手动触发时调用，不在 prek hook 跑。
- `scripts/check-cache-rules.ts`：只读比对 zone 的 `http_request_cache_settings` entrypoint 与 `config/cache-rules.json`。
  - 凭据：复用 `RULES_TOKEN`；它已有 `Zone / Zone / Read`，补 `Cache Settings Read`（或 `Cache Rules Read`），scoped 到旧主机 zone。
  - 由 `config-drift.yml` 在配置变更的 PR、每周 schedule 与手动触发时调用，不在 prek hook 跑。
- `scripts/redirect-rules.ts`：旧主机 301 的配置解析、表达式与规则构造、线上规则归一化与比对纯函数；`scripts/redirect-rules.test.ts` 锁定这些逻辑。
- `scripts/cache-rules.ts`：R2 缓存规则的配置解析、表达式与规则构造、线上规则归一化与比对纯函数；`scripts/cache-rules.test.ts` 锁定这些逻辑。
  - R2 主机取 `config/site.json` 的 `r2.base`，zone 取 `origin`；`config/cache-rules.json` 只存文件名、ref、描述与 TTL。
  - 表达式使用 `starts_with`、`ends_with` 与固定集合；`matches` 需要 Business 或 WAF Advanced，Free 上会被 Cloudflare 拒绝。
- `scripts/site-config.ts`：读取并校验 `config/site.json`（站点与部署配置的单一来源，脚本与校验共用；targets 只支持 worker）。

## 约定与决策

以下条目是刻意选择，改动前先读完理由。

### 列表变动与部署

主站运行时读 R2 清单与 D1 用户层，静态跳转宿主已退役；`update-tables` 抓取并双向同步 R2 后即可结束，不再比对基线、不推通知状态对象、不用 App token 触发 `deploy`。单表抓取仍由 Worker 派发 `fetch-table.yml`；抓取完成后也不需要部署。

- **单表抓取是独立工作流（`fetch-table`）**：用户提交添加后由 Worker 触发，也可手动 dispatch 演练：复用管线的 `fetchTable` 与命名逻辑（`scripts/fetch-table-once.ts`）。
  - 表数据写到本地输出目录（out，gitignored）后经 rclone 上传，抓取结果与状态则经 `POST /api/internal/fetch-result` 写进 D1。
  - **失败只写 failed 状态、不产出数据目录**（半成品目录会被管线当作基线）。
  - 抓取脚本退出码恒为 0（除参数错误），结果由输出目录里的结果 JSON 表达，前端轮询 `/api/tables/status/<id>` 据此结束。
  - `mode=recheck` 用于管理端手动重抓：成功只上传 R2，不写 added/fetched；健康状态在下一轮 `update-tables` 更新。
  - 主站运行时读取 R2/D1，抓取完成后不再触发部署。输入经 env 传入、不直接插值进 shell 命令。

### 旧配置

- **旧配置只作对拍输入**：`scripts/pipeline/fixtures/legacy-table.toml` 与 `legacy-config.ts` 保留，供 `parity` 驱动旧二进制（它固定找仓库根的 toml 配置路径，`prepareBaseline` 会拷过去）；运行时列表源已不读 toml。

### 数据管线

`.github/workflows/update-tables.yml` 每 6 小时（或 `scripts/fetch-tables.ts`、`scripts/pipeline/**` 变更时，以及手动 dispatch）跑 `scripts/fetch-tables.ts`。

- 实现位于 `scripts/pipeline/`，与站点同仓演进。
- 经 rclone 与 Cloudflare R2 双向同步：先拉取 R2 基线保留增量，跑完抓取再推回。输出表数据、v2 搜索索引、`health.json` 与 `warnings.log`（均 gitignored，仅存在于 CI 工作区与 R2）。
- **搜索索引 v2**：`writeCompactSearchIndexes` 写 v2 目录与 manifest；`IndexBuildResult` 只构建一次，不重复解析表数据。
  - 注册表、manifest version 与 SHA-256 细节见 `scripts/pipeline/compact-index.ts` 头注。根下 v1 文件已停写，管线在同步前删除基线残留，rclone 随之下线。
- 活跃表集合 = R2 基线（`info.json`）叠加**用户层**：站长与访客的添加、删除、禁用、替换、授权记录存于 D1（Worker 与单表抓取工作流经内部接口维护，管线经同一接口读取，需要 `INTERNAL_API_TOKEN`）。
- `health.json`（位于表数据目录）记录每张活跃表的健康状态：公开 `status`、`last_success`、`reason`，内部另有 `last_attempt`、`consecutive_failures`、`first_failure_at`。
  - 终态错误连续两轮、瞬时错误连续七天进入 stale；stale 表每月复查一次，未到期直接跳过。
  - `last_success` 是数据最后更新时间，不是每轮抓取时间；成功抓取时取新 `state.toml` 的 `last_change`，数据没变就保持旧值。
  - 首次生成时按 `SEED_STALE` 标记已确认的终态死表；`health.json` 只由管线写入，不要手工改 R2 对象。
- 运行时依赖 `parse5` 与 `smol-toml`（devDependencies，因此工作流有 pnpm install 步骤）。R2 凭据以 Actions secrets 注入（`R2_ACCESS_KEY_ID`/`R2_SECRET_ACCESS_KEY`/`R2_ENDPOINT`/`R2_BUCKET`）。

### 抓取约定

有界并发 24、单请求 60 秒超时、不重试，失败表保留 R2 基线数据等下一轮自愈。

- 重定向手动跟随（上限 5 跳）且每跳校验目标地址，拒绝私网/保留段与非 http(s)（表源 URL 来自用户提交，校验实现在 `scripts/pipeline/net-guard.ts`，HTTP/2 与 HTTP/1.1 两条路径共用）。
- https 默认走 HTTP/2（数据中心 IP 下 Cloudflare 只挑战 HTTP/1.1，实测有站点受影响），h2 非 2xx 时用 HTTP/1.1 复核并采用其结果（部分老站点经 h2 网关返回 404 错误页）。
- `warnings.log` 每轮重写（时间戳加运行汇总，长哈希噪声按表折叠）而不是追加；`state.toml` 与 `_orphaned` 保持旧格式与同步。
- 目录命名规则（`[domain]` 加全角化 sanitize）与对外对象字段顺序是对外约定，改动会打断已分发的 beatoraja 导入链接。
- header/data 的提取顺序（先 JSON 后 HTML，HTML 侧含 link/a/script/meta/全文扫描的启发式回退链）与旧实现一致，`upl.konjiki.jp` 这类站点依赖该链。

### rclone

安装步骤抽为 composite action `.github/actions/install-rclone`（`update-tables` 与 `fetch-table` 共用，版本号只写在 action 里）：从 downloads.rclone.org 下载固定版本并校验 SHA256SUMS 后再解压。

- `rclone sync` 会删除目标端多余文件，工具行为漂移是本管线破坏性最高的一环，升级必须是显式动作（改 action 里的版本号）。
- 两个经本地演练实测的坑：下载时必须保留归档原名（`SHA256SUMS` 按文件名校验，存成 `rclone.zip` 会直接找不到文件）；版本号用 shell 局部变量而非 `RCLONE_*` 环境变量（rclone 把该前缀全部当 CLI 标志解析，`RCLONE_VERSION` 与其 `--version` 冲突会让命令直接失败）。

### 对拍

`pnpm test:parity`（独立配置 `vitest.parity.config.ts`，include 只有 `scripts/pipeline/parity.manual.ts`）用公开 R2 基线跑新实现与归档工具 v0.4.2 的二进制（对拍时自动下载到临时工作区），逐对象比对对外产物，不写 R2。

- `pnpm test` 只收 `src/**`、`scripts/**` 与 `packages/**` 下的 `*.test.ts`，不会带上它（对拍需要网络与旧二进制，不满足离线确定门槛）。
- 也可在 Actions 手动 dispatch `update-tables` 并选 parity=true，只跑对拍、不提交快照。
