# 白喵斯的小屋：AGENTS.md

本文件收录全局规则与文档地图；域内细节见子文档。

## 目录

- 文档地图
- 文档约定
- Commands
- 约定与决策
  - 测试边界
  - auto-merge
  - 分支 ruleset
  - pnpm 行为
  - 站点配置
  - 应用版本
  - 外部状态
  - CI 与 Deploy
  - pnpm 缓存
- Lint 与校验
- 架构边界
- 技术栈
- 浏览器支持口径
- 依赖升级挂起项
- 其他挂起项
- 分支与工作树
- 提交格式

## 文档地图

- `src/AGENTS.md`：站点域：SvelteKit 应用、Markdown 管线（SvelTeX）、内容系统（博客与杂记）、组件与数据层。
- `packages/mirror/AGENTS.md`：镜像表内核：URL 构造、清单变换、用户层类型与镜像数据纪律。
- `packages/bms/AGENTS.md`：BMS 表内容域：格式模型、文件解码、图表视图变换、编辑器纯逻辑与段位。
- `packages/worker/AGENTS.md`：Cloudflare Worker：镜像路由、写接口、D1、部署与 Cloudflare 外部状态。
- `scripts/AGENTS.md`：仓库校验脚本、数据管线、抓取工作流与对拍。

同一事实只在所属子文档维护，本文件只留指针；跨域基础设施约定留在本文件（归属存疑时按此判断）。

## 文档约定

- 六份 AGENTS.md 保持原位；当前用目录与小节化控制体量。单文件超过 40KB，或出现新的明确独立分支且跨任务共读明显变少时，再拆。
- 超过 10KB 的 AGENTS.md 顶部放纯文本目录；长条目升为 `###` 或 `####` 小节。
- Markdown 特性按表达需要；保持 MD033，不用原始 HTML 与折叠块；mermaid 可用，但图不作为唯一来源。
- 命令、常量、配置值写指针或符号名；架构、理由、触发条件内联；历史交给 git。
- **环境可查的内容不进 AGENTS.md**：常量值、尺寸时长、文件与组件清单、依赖版本、命令清单是环境能查到的缓存，写下的那一刻就在过期；文档只留环境查不到的约定、理由、坑与触发条件。
  复述数值用符号名指针（如 `HOVER_OPEN_DELAY`）；文档独有理由与坑的承载位是代码头注，收敛时下沉。
  反引号引用的存在性由 `pnpm check:docs` 机械守住（路径、pnpm 命令、UPPER_SNAKE 符号三类，口径见 `scripts/check-docs.ts` 头注）。

## Commands

### prek（提交时自动执行）

首次 clone 后执行一次 `prek install`（`prek.toml` 的 `default_install_hook_types` 声明了提交前与提交信息两类 Git hook，会同时安装提交信息检查）。

```bash
prek run --all-files    # 手动触发全部 hooks
```

hooks 清单见 `prek.toml`。

### 手动命令

检查命令见 `scripts/AGENTS.md`；部署命令见 `packages/worker/AGENTS.md`。

## 约定与决策

以下条目是刻意选择，改动前先读完理由；域内条目见子文档。

### 测试边界

vitest 覆盖 `src/lib/utils/`、`src/lib/data/` 的纯逻辑、`src/lib/controllers/` 的页面编排决策、生成器脚本、`packages/mirror` 与 `packages/worker` 里的纯函数。

- 纯逻辑指 `search-aggregator` 的身份解析与 `bms-search` 的查询/过滤；页面编排决策是依赖注入收编取数。
- `include` 含 `packages/**/*.test.ts`；`packages/worker/tsconfig.json` 把 `*.test.ts` 排除在 Worker 类型上下文外，那里没有 vitest 与 Node 的类型；`packages/mirror/tsconfig.json` 则连同测试一起检查，vitest 经根 `node_modules` 解析。
- 测试文件为相邻 `*.test.ts`。
- 组件（需 browser mode）与数据层的 fetch 编排（需 fs/fetch fixture）刻意不覆盖，避免依赖与 CI 复杂度膨胀。
- `pnpm test` 与 format/lint/check 同为门槛，本地 `prek` hook 与 CI 都会跑，失败阻断提交与部署。
- 给非纯函数层加测试依赖或测试文件前先确认范围。

### auto-merge

- **auto-merge 合并的 PR 不触发 push 工作流**：GitHub 对 `GITHUB_TOKEN` 触发的事件有反递归机制：`dependabot-auto-merge.yml` 启用 auto-merge 后，服务端完成合并产生的 push 事件不会触发 CI/Deploy（只留下 dependabot 的 dynamic 事件）。
  - 后果是依赖更新合并后不会立即部署与同步：站点部署由 `deploy.yml` 每 6 小时的 schedule 兜底，代码备份镜像由 `mirror.yml` 的每日 schedule 兜底，也可手动 dispatch。
  - 手动 `gh pr merge` 用个人 token，不受影响，正常触发。

### 分支 ruleset

- **分支 ruleset 不放行任何直推**：ruleset `main-branch-protection` 禁止直接 push main 并要求 PR + 必过检查（见“分支与工作树”）。
  - `bypass actors` 应为空；若发现 DeployKey 条目，属于遗留配置，应移除。
  - CI job 增删或改名时，ruleset 的 required_status_checks context 必须同步更新，否则 PR 合并被永久阻塞。
- **ruleset 不得启用 Restrict updates 规则**：实测 ruleset 的 `update` 类型规则会把 PR 合并一起拦死：它只允许 bypass actor 更新 matching refs，而 PR 合并也是 ref 更新，启用后 PR 的 mergeStateStatus 恒为 BLOCKED。
  - GitHub 报 “base branch policy prohibits the merge”；结果是 checks 全绿也无法合并。
  - 禁止直接 push main 由 `pull_request` 规则独立承担（已实测其拦直推），不要重新加回 `update` 规则。
  - 诊断提示：BLOCKED 且 checks 全绿时，先检查 ruleset 是否含 `update` 规则。

### pnpm 行为

- **`pnpm-workspace.yaml` 的 `allowBuilds` 由 pnpm 11 维护**：遇到未决的 build script 时 pnpm 会自动写入占位符（值为字面量 `set this to true or false`），带着占位符提交会让 CI 的 install 直接失败。本地需改成明确的 `true`/`false` 再提交。
- **pnpm 设置只在 `pnpm-workspace.yaml`**：pnpm 11 起 `.npmrc` 只读 registry/auth 设置，`engineStrict: true`（依赖 engines 与当前 Node 不匹配即安装失败）与工作区 `packages` 都在此文件。
  - 旧 `.npmrc` 里的 `engine-strict` 被 pnpm 11 静默忽略，已迁入并启用，`.npmrc` 已删除。
- **本地 install 可能因 npmmirror 同步延迟失败**：全局 registry 指向 `registry.npmmirror.com`，其同步有延迟（曾出现 `@inlang/paraglide-js` 2.25.2 缺失导致 `--frozen-lockfile` 报 404）。
  - 另一类症状是 npmmirror 缺 `@lix-js/sdk-*` 平台包的 manifest（tarball 可下、元数据 404），pnpm 的 lockfile 供应链校验（`minimumReleaseAge`）会因此报 release age 违规错误。
  - 两种都可用 `pnpm install --registry=https://registry.npmjs.org` 绕过；报策略错时包其实已装好，脚本可继续用。
  - CI 使用官方源，不受影响。

### 站点配置

`config/site.json` 是站点与部署配置的单一来源：`origin`（站点规范域）、`targets[]`（部署目标：cloudflare/worker + hosts；旧主机 301 由 Cloudflare Single Redirects 负责，不再进入本配置）、`r2.base`/`r2.manifestObject`/`r2.corsOrigins`。同一事实只允许一个权威点，其余由门槛机械守住。

- 能 import 的消费者直接 import（`src/lib/constants/r2.ts`、`src/lib/constants/site.ts` 导出 `SITE_ORIGIN`）。
- 不能 import 的（Worker 的 `vars`、`wrangler.jsonc` 的 routes、工作流 YAML、`.nvmrc` 与 `devEngines.packageManager`）由 `scripts/check-site-config.ts` 的五条断言守住，见 `scripts/AGENTS.md`。
- 工作流里任何位置（含注释）都不该出现域名；唯一豁免是仓库自身的远程地址（`git@github.com:brightmeows/brightmeows.github.io.git`），其中的 `brightmeows.github.io` 是仓库名。
- 桶名不入该配置：它只出现在 `wrangler.jsonc` 的 R2 binding（部署期配置，无法用 secret 注入）与 Actions secret（管线 S3 凭据）里，凭据本身不入库。

### 应用版本

- **应用版本由构建期统一注入三个 flavor**：版本号内嵌进各语言树 HTML 的客户端配置，客户端在未命中路由的 fallback 与跳转前会与 `/_app/version.json` 比对。
  - `scripts/build-site.ts` 每次组装只生成一个值并经 `BUILD_VERSION` 传给各遍构建，`vite.config.ts` 读它填 `kit.version.name`。
  - 版本比对与刷新收敛的坑见 `scripts/build-site.ts` 头注。
  - 不要再让各 flavor 各自取默认时间戳，也不要事后改写产物里的版本比对文件。

### 外部状态

- **外部状态只把会静默退化的项纳入仓库**：桶 CORS 来源、旧主机 301 规则与 R2 缓存规则是三项“改了仓库但线上没跟上就静默退化”的外部状态：漏放 CORS 来源时原生客户端正常、只有浏览器失败；301 规则被删或被改时旧表导入链接会静默断掉；缓存规则失效时表数据与索引退回每次直连 R2。
  - 期望值分别在 `config/site.json` 的 `r2.corsOrigins`、`config/redirects.json` 的 zone 列表与 `config/cache-rules.json` 的缓存规则。
    - 由 `scripts/check-r2-cors.ts`、`scripts/check-redirect-rules.ts`、`scripts/check-cache-rules.ts` 只读比对。
  - `.github/workflows/config-drift.yml` 在相关配置变更的 PR、每周 schedule 与手动触发时跑。
  - 令牌：
    - CORS 复用 `CLOUDFLARE_API_TOKEN`/`CLOUDFLARE_ACCOUNT_ID`/`R2_BUCKET`。
    - 旧主机规则与缓存规则复用 `RULES_TOKEN`。
    - 桶名与令牌权限见 `packages/worker/AGENTS.md`。
  - 其余外部状态（zone 开关、DNS 记录、secrets）维持文档口径：其中 DNS 是发布链路的硬前提（Worker 自定义域的解析）；需要 DNS 编辑权限的凭据（wrangler 的 OAuth scope 不含 DNS，只能控制台或临时令牌）。
- **旧主机 301 的期望规则单独在 `config/redirects.json`**：zone 列表、托管 ref/规则名、是否匹配 apex 与 R2 排除项在这里。
  - 目标来源取 `config/site.json` 的 `origin`，不复制主站域名。规则由 `scripts/check-redirect-rules.ts` 只读比对，实际应用在 Cloudflare 控制台完成（见 `packages/worker/AGENTS.md`）。
- **R2 缓存规则的期望单独在 `config/cache-rules.json`**：zone、ref、描述、表数据文件名、v2 索引文件名与 TTL 在这里。
  - R2 主机取 `config/site.json` 的 `r2.base`，zone 取 `origin`，不复制域名；规则由 `scripts/check-cache-rules.ts` 只读比对，实际应用在控制台或一次性写令牌下完成（见 `packages/worker/AGENTS.md`）。
- **R2 桶与 zone 行为的排障细节在 `packages/worker/AGENTS.md`**：排障时按症状取用。
  - 症状对照：取数 `Failed to fetch` 与“索引加载失败”（桶 CORS policy）、表数据无边缘缓存与 `cf-cache-status: DYNAMIC`（zone Cache Rules）、旧 UA 全线 403 error 1010（Browser Integrity Check）。
  - 机制、期望值与验证命令都在那里。

### CI 与 Deploy

CI 的 lint/test/format 不依赖 build 产物（把构建产物目录移走后全部通过），构建相关分落三处 job。

- build-flavor 按 locale matrix 拆三个 runner 各自单遍 `pnpm build:flavor`：三个 flavor 的 `.svelte-kit` 与 `src/lib/paraglide` 中间输出路径固定，同 runner 并发会互踩出语言互串的产物，runner 隔离是结构性解法。
- verify 经 artifact 汇合各 flavor 后跑 `node scripts/assemble-site.ts` 组装，是 CI 里完整产物组装的唯一验证点；verify 是 `needs: build-flavor` 的串行后段，只放组装。
- svelte-check 与各 `check:*` 不依赖产物，由 lint job 与构建并行承担：塞进 verify 会排在 flavor 之后白拉 wall（实测约 23 秒）。

- Deploy 只做 build 与部署，不重复 lint/check/test：main 的每次提交已由 PR 必过门槛与 push 触发的 CI 覆盖，所有变更都经 PR。列表变动只影响运行时读取，不再触发部署。
- 各工作流持有独立 concurrency group：CI 取消被取代的旧运行，Deploy 排队串行（避免旧提交的部署最后完成、覆盖新版本）。
- 各工作流均设作业级超时（数值见各 workflow 的 timeout-minutes），防挂起占满 runner。

### pnpm 缓存

`pnpm/action-setup` 的 `cache: true` 与 `actions/setup-node` 的 `cache: "pnpm"` 缓存的是同一个 pnpm store（实测两份缓存哈希相同、每个 job 各恢复约 312MB）。

- 统一只保留 setup-node 的 `cache: "pnpm"`，不要再给 pnpm/action-setup 加缓存输入。

## Lint 与校验

- **lint 不含 Svelte 模板级 linter**：现 `lint` 仅 oxlint（查 `.svelte` 的 script 块）加 svelte-check（编译期诊断）。模板级 linter 因上游停更与仓库外全局安装不可复现而移除。
  - 曾随模板 linter 失去的 `svelte/button-has-type` 与 `svelte/no-target-blank` 两条护栏由 `pnpm check:template`（`scripts/check-svelte-template.ts` 的 modern AST 扫描）补回，并顺带禁止 `{@html}`。
  - 回归路径（跟踪 oxc issue #15761 “SFC Template Support”）：oxlint 支持自定义文件解析器后接 eslint-plugin-svelte 或原生规则；原生规则覆盖这三条后可退役自造脚本。
  - 模板无 lint 不是重新引入停更工具的理由。
- **oxlint 规则集按“零命中”原则扩展**：`correctness` 类别全开，试跑确认零命中后才保留；其余类别只显式挑选。
  - 以下规则经实测刻意不启用：
    - `unicorn/no-array-sort`（要求 toSorted，超出 browserslist 兼容范围）；
    - `unicorn/require-post-message-target-origin`（官方文档自述在 Worker 场景误报）；
    - `eslint/no-underscore-dangle`（`_nextId` 等刻意私有命名）；
    - `eslint/no-await-in-loop`（batch 搜索有意串行）；
    - `typescript/no-unnecessary-type-conversion`（暴露的是实际数据与声明类型不符，待运行时校验补齐）。
  - 不要“顺手”开 suspicious 全类。`perf` 整类亦不开（唯一实质规则 `no-await-in-loop` 即上条禁用项）。
- **复杂度三闸与 `no-unnecessary-condition` 已启用**：全局线与按域 overrides 棘轮放宽、per-file 兜底的现值与理由注释都在 `.oxlintrc.json`。
  - 触碰重构后收紧回全局线并删除放宽块。
- **`no-unsafe-type-assertion` 已启用**：存量分两批分流（构建期与脚本侧走 guards 与 valibot schema、运行时侧走谓词收窄）后随批启用为 error；测试区目录级忽略（构造数据兜底动机，`**/*.test.ts` override）。
  - 行级豁免与理由注释集中在 `.oxlintrc.json`。
  - 新增豁免先想 guard/schema 分流，豁免须带理由注释。
  - 复测口径：trial 配置须放在仓内（/tmp 会断 JS 插件的相对解析）。
- **插件补全与边界守门**：oxlint 插件含 `oxc`、`vitest`、`promise`，correctness 规则随插件整类启用；其余新增规则只按零命中显式挑选，清单与理由见 `.oxlintrc.json` 注释。
  - 客户端 `fetch` 只允许在 `src/lib/data/api/http.ts` 与 `src/lib/utils/infra/fetch-stream.ts`；脚本、Worker 与测试按 override 放行，新增传输入口须同步改 override。
  - `innerHTML`、`outerHTML`、`insertAdjacentHTML` 与 `document.write` 默认禁止，唯一豁免是 `src/lib/components/content/MarkdownContent.svelte` 的标题锚点；新增 HTML 注入点先补 override 说明。
- **`.svelte.ts` 布尔派生走 `$derived.by`**：tsgolint 对直写 `$derived(条件表达式)` 的宏返回类型视图误收窄（`$state(false)` 的字面量类型经直写宏读取泄漏同理），`no-unnecessary-condition` 误报恒真恒假；回调形态推断正确（上游 issue tsgolint#1344）。
  - 主链 svelte-check 不受影响，类型正确性以主链为准。
- **`lint` 带 `--deny-warnings` 与 `--report-unused-disable-directives`**：warn 同样导致失败；失效的 disable 指令会被检出。
- **`check` 带 `--fail-on-warnings`**：Svelte 编译器与 a11y 警告按错误处理。
- **SvelteKit 路由 `.ts` 导出必须显式标注类型**：TS 7 下 svelte-check 走 content mapper，只转换 `.svelte` 文件。
  - 根 `tsconfig.json` 的 `contentMappers` 只覆盖 `src/**/*`，依赖包走发布的声明文件。
  - 路由导出的 `load`、`actions`、`entries` 与 `hooks.ts` 的 `transport` 等不再有自动类型注解，新增或改动时一律显式标注 `./$types` 或 `@sveltejs/kit/hooks` 类型。
- **架构边界由 `no-restricted-imports` 强制**：`$lib/loaders`（构建期 Node 层）只能从 `*.server.ts` 导入，客户端代码引用会在 lint 阶段失败。
  - `src/lib/controllers/**`（页面编排层）禁导入组件、`.svelte` 与 Svelte 运行时（overrides 按目录限定，探针实测生效）。
  - `src/routes/**/*.svelte` 禁值导入 `#lib/data/api/*`：取数编排走 controllers，端点经相邻的 `*.deps.ts` 装配注入（见 `src/AGENTS.md` 的 controllers 条）。类型导入与三个纯逻辑名放行。
  - 新增构建时数据入口或编排模块时走这两条边界。
- **内容 frontmatter 在构建期校验**：`validateFrontmatter` 的字段集以实现为准，非法值直接让 `pnpm build` 失败。不要降级为警告或静默回退，坏数据会在页面上悄悄变形。

## 架构边界

- **纯 SSG（含一处边缘例外）**：`@sveltejs/adapter-static` + 全局 `prerender = true`，不加 server routes / API endpoints。
  - 例外是 Cloudflare Worker（`packages/worker/index.ts`）：`assets.run_worker_first` 为全量 `true`，每个请求先过 Worker：镜像表动态路由与写接口之外，还承担边缘语言分发（分发机制见 `packages/worker/AGENTS.md`），其余请求回落静态资源。
  - 多语产物由 `pnpm build`（构建机制见 `scripts/AGENTS.md`）三遍 flavor 构建组装。
  - 静态跳转宿主已全部退役，旧域由 Cloudflare Single Redirects 301，Worker 只服务主站 apex（见 `packages/worker/AGENTS.md`）。

### 数据流总图

谁在什么时机从哪里取什么（只列来源与时机，域内细节见各域子文档）：

```text
构建期（pnpm build，三遍 flavor 组装多语产物）
  git：content/posts/<分类>/*.md ──loaders──> SSG 首页内容区与 /posts、/blog、/notes、/reading 列表页
  git：static/bms/table/<自托管>/   ──> 自托管表页与 header/data


运行时（浏览器挂载后，src/lib/data）
  R2（客户端直连，依赖桶 CORS）：表内容 header.json + data.json、搜索索引
  同站路由：/bms/table/mirror/tables.json 与 /bms/table/mirror/tables_ori.json
            （Worker 把 R2 管线清单叠加 D1 用户层合成；后者仅把 url 换回原链接）
            /bms/table/shared/tables.json（纯 D1 合成）
  主站 /api/*（同源）：登录、增删、治理、共享写操作
  远端原始源：data_url 指向的谱面文件（JSONP / 跨域 fetch）

管线（Actions，每 6 小时；仓库不落任何派生数据）
  R2 基线 × D1 用户层（经 /api/internal/*）──fetch-tables──> R2 tables/、indexes/v2/
  列表变动只影响运行时读取，不再触发部署；单表抓取由 Worker 派发 fetch-table
```

权威源：R2（表数据与清单）、D1（用户层与共享表元数据）、git（内容与自托管表）、
`config/site.json`（部署配置）；仓库里没有派生数据。

## 技术栈

- 版本以 `package.json`（dependencies 与 devEngines）为准，此处只留环境查不到的约定。
- Svelte 5 runes 模式（`$state`、`$derived`、`$effect`），`.svelte.ts` 同规；Tailwind CSS v4 无 config 文件；Markdown 预处理器（unified 后端 + remark-gfm + katex + shiki）与内容文章管线见 `src/AGENTS.md` 的 SvelTeX 节。
- tsconfig 已开启 `noUncheckedIndexedAccess` 与 `exactOptionalPropertyTypes`。批量修法：
  - `exactOptionalPropertyTypes` 要求给类型定义的可选属性显式写 `| undefined`（项目里确实存在“显式传 undefined”的语义，如调用方把 `string | undefined` 直接放进字面量）；
  - `noUncheckedIndexedAccess` 优先真修（用 `entries()` 遍历消除索引访问、用解构加逐项检查替代 `some` 加 `as` 断言），确证安全处（循环内已保证边界、测试里已有前置断言）用 `!`。
  - 开启后 oxlint 的 `prefer-nullish-coalescing` 会多报几处，属预期。
- tsconfig 另开启 `erasableSyntaxOnly`、`noUncheckedSideEffectImports`、`allowUnreachableCode` 与 `allowUnusedLabels`：
  - `erasableSyntaxOnly` 保持 scripts 与 src 的 TS 可由 Node 直接剥类型执行；根配置与 `packages/bms`、`packages/mirror` 同口径，Worker 因 `packages/worker/store/quota.ts` 的参数属性不加。
  - 其余三条拦缺失的副作用导入、不可达代码与无用标签，根配置与三个包都启用。
- Node 版本以 `.nvmrc` 为准（工作流用 `node-version-file: .nvmrc`）；pnpm 版本以 `package.json` 的 `devEngines.packageManager` 范围为准（工作流不传 `version`，解析结果记入 lockfile）。两者都由 `pnpm check:config` 断言
- Paraglide JS（i18n，全站三语，边缘分发机制见 `packages/worker/AGENTS.md`）

## 浏览器支持口径

- **Baseline Widely available 为默认目标**：不设 browserslist，构建目标走 Vite 默认档；特性取舍以本口径为统一判据。
  - 达标特性直接用，不为旧浏览器写回退；未达标特性按指南给回退（如 dialog `closedby` 的外点关闭回退）或任其优雅降级（如 content-visibility 不支持即忽略、popoverLayer 无 Popover API 即跳过 top-layer）。
  - JS 硬依赖型 API 在口径内视为不可用（toSorted 禁令维持）；CSS 渐进增强型允许提前引入。
  - 特性支持数据以 modern-web-guidance 指南的 Baseline 数据为准，不凭记忆判断。

## 依赖升级挂起项

以下升级经评估后刻意挂起，勿随批升级，各等触发条件；有 dependabot 击穿风险的条目在 `.github/dependabot.yml` 用 ignore 机械挡住。

- **katex 0.18.2 到 0.19**：0.19 已发布，SvelTeX 0.5.1 的 peer range 仍为 `^0.16 || ^0.17`。
  - 0.18.2 已由 dependabot 升入，事后实测风险未发生：katex.min.css 与渲染输出同版本，0.18 的内部 class 前缀化（`.strut` 改 `.katex-strut`）两侧一致，站点也无硬编码旧内部 class，数学页正常。
  - 0.19 还被 `pnpm-workspace.yaml` 的 overrides `katex: ^0.18.2` 钉住（dependabot 告警清理遗留），升级时需与 dependabot.yml 的 ignore 一并解除。
  - 触发条件：SvelTeX 放开 peer range 后升 0.19 并目检内容数学页（dependabot.yml 的 ignore 挡 0.19+，届时解除）。
- **oxlint 1.98+ 与 oxlint-tsgolint 7.1+**：TS 7 的根 `tsconfig.json` 注册了 `contentMappers`，新 type-aware 后端要求传 `--runExternalCode`，Oxlint 尚无向后端传该参数的通道（oxc#30721）。
  - 升级后 `pnpm lint` 直接报 `tsconfig.json` 的 `contentMappers` 为 Invalid tsconfig，后续 unused-disable 警告是 type-aware 规则未运行导致的次生噪声。
  - 触发条件：Oxlint 支持向 type-aware 后端传 `--runExternalCode` 后，解除 dependabot.yml 的 ignore 并升级。
- **oxfmt 0.84+**：0.84 切到原生 `.svelte` 格式化，相对 0.83 还会额外改动约 19 个存量组件文件，属于纯格式差异。
  - 触发条件：安排独立的 `.svelte` 原生格式化批次时升到 0.84 并跑全量格式化与检查；不要混进其他依赖更新。

## 其他挂起项

- **镜像编辑的暂存与批量治理**：镜像列表页的勾选清单强化与治理动作批量化（禁用/授权/恢复/删除/改标签多选）暂缓。
  - 编辑页条目暂存浮条已落地（见 `EntriesPanel` 头注），交互模式先在那里验证：勾选即暂存、随草稿持久、落位动作收编单一入口。
  - 触发条件：编辑页模式验证后单独立项。批量化前需对齐审计语义（一次操作写 N 条审计记录）与部署 10 分钟节流的联动。
- **knip 与 rumdl**：分别扫描未使用文件/依赖/导出与 markdown lint。
  - 评估结论：knip 需为刻意保留项配置豁免、rumdl 对当前 4 个源 md 收益有限，暂不引入。
  - 代理文档与站内路由 md 的结构规则与行宽已由 markdownlint-cli 守住（`pnpm check:md`，content 只关 MD013、MD025、MD033），rumdl 继续挂起。
  - knip 复跑仍以 SvelteKit 特殊文件与动态 import 误报为主；唯一真实发现（barrel 冗余导出）已修，维持不引入。
  - 触发条件：代码库规模或 md 数量显著增长。

## 分支与工作树

- **新分支在 `.worktrees/` 隔离开发**：`.worktrees/` 已 gitignore，用 `git worktree add .worktrees/<分支名> -b <分支>` 创建，不在主工作树上直接切分支。
- **合并闸门：PR + CI + 用户授权**。main 不接受直接 push，一切变更经 PR 合并，代理会话不在 main 上直接提交。
  - ruleset `main-branch-protection` 机械强制：禁直推、禁删除、禁 force push，PR 合并方式仅限 merge commit，CI 的 lint、build-flavor (en/zh-cn/ja)、verify、test、format、commit-msg 八个 context 必过。
  - 用户授权是流程约定，GitHub 侧没有机械闸：单人仓库里作者不能批准自己的 PR，`required_approving_review_count` 保持 0。代理开 PR 后、执行 `gh pr merge` 前，把 PR 链接、变更摘要与检查结果交给用户，等明确授权再合并。
  - 代理开 PR 的描述必须自带行为变更清单：逐条列出行为变更点（哪些分支的响应与此前不同、语义变更与理由），纯重构也要写明“无行为变更”，review 以这份清单为核对单。动机：全库减量批次的 #418/#419 两处真回归都是变更点未在描述明示、review 靠肉眼比对代码才发现。
  - dependabot 的 patch/minor 与安全更新由 `dependabot-auto-merge.yml` 自动合并，major 更新留用户手动审阅合并。
- **叠着的 PR 用 `gh stack link` 连成栈**：按自底向上的顺序传分支名或 PR 号，它不依赖本地跟踪状态，各分支照旧在各自的 worktree 里开发。栈里的每个 PR 都按栈底评估 ruleset，`pull_request` 触发的 CI 也对每个 PR 跑，`.github/workflows/ci.yml` 与 ruleset 都不必为叠 PR 改动。
  - 栈内 PR 的合并走 `gh stack merge <栈号> --merge --yes`：GitHub 的原子栈合并把整个栈一次进 base，ruleset 照常评估。`gh pr merge` 的 GraphQL 路径与 REST `POST /pulls/{n}/merge` 对栈内 PR 都拒绝（前者报 “part of a stack”，后者 404）。
  - 手工把 base 改到另一个 PR 的分支上，GitHub 不认作栈成员：PR 的 `stack` 字段为空，CI 不跑，ruleset 也不约束，合并框的 CLEAN 是假象（#436 实测）。合并上层 PR 前先查它属于栈，补救用 `gh stack link`，或者等下层合并后关闭再重开，靠 `reopened` 事件触发 CI。
- **分支合并即清理**：分支经 PR 合并后立即清理现场，不留挂起引用。
  - `git worktree remove .worktrees/<分支名>` 拆工作树，`git branch -d <分支>` 删本地分支，`git fetch --prune` 收掉失效的 remote-tracking ref。
  - 远端分支由 delete_branch_on_merge 随合并自动删除；PR 关闭未合并时手动 `git push origin --delete <分支>`。
  - 本地不留存档分支：已合并与已关闭分支的 commit 由远端 PR 引用保留，不以“未合并”为由拖延清理。

## 提交格式

Conventional Commits。body 中文（可选）。
