# BMS 表内容域（packages/bms/）：AGENTS.md

本文件收录 BMS 表内容域纯逻辑的约束与子路径分工；站点侧见 `src/AGENTS.md`，镜像表内核见 `packages/mirror/AGENTS.md`。

## 约定

- **`packages/bms/`（`@brightmeows/bms`）**：BMS 表内容域的纯逻辑（格式模型、文件解码、图表视图变换、编辑器纯逻辑、段位），自 `src/lib/utils`、`src/lib/types`、`src/lib/constants` 迁出成包。
  - **单消费方**：只有站点导入（scripts 管线与站点经 R2 数据解耦、零代码共享，镜像契约由 `@brightmeows/mirror` 承担）。拆包的好处是把类型边界变成强制约束：域逻辑不得反向触碰站点层（`$lib`），由包 tsconfig 的独立类型上下文机械守住。
  - 约束沿袭 mirror 口径：只依赖 `@brightmeows/mirror`（`editor` 用 `applyEntryFields`）、无 UI / DOM / Node 依赖、可擦除语法、相对导入带 `.ts` 扩展名、以 TS 源直出（`exports` 指向 `src/*.ts`，零构建）。
  - 唯一宿主 API（`TextDecoder`/`TextEncoder`，BMS 文件编码嗅探）在 `src/globals.d.ts` 按最小面声明。
- **子路径与角色**：
  - `format` 表内容格式模型（`ChartData`/`DifficultyGroup`/`HeaderData`，视图交互类型留在站点 `src/lib/types/bms-view.ts`）；
  - `file` BMS 谱面文件解码（编码嗅探、MD5/SHA-256、头部字段提取）；
  - `table` 图表视图变换（分组、统计、等级排序、谱面链接）；
  - `transform` 表内容变换；
  - `history` 编辑会话快照栈（撤销/重做、按 applied 下标跳转、栈目携带操作名与时刻）；
  - `editor` 编辑器纯逻辑与载荷类型（`TableEditPayload`、草稿键）；
  - `header` 头部编辑态拆分（原始 header 与表单字段的映射，独立子模块避免 editor 与 course 循环导入）；
  - `course` 段位（course）逻辑；
  - `shared` 共享表域纯函数（搜索过滤、作者分组、载荷校验消息；校验消息返回 `api.shared_*` 结构化键，翻译由调用方经 translateMessage 完成）；
  - `constants` 域常量。
- **类型检查门槛**：`pnpm check:bms`（本地 `prek` hook 与 CI 的 check job 均跑），包内测试随文件迁移，vitest 的 `packages/**/*.test.ts` include 天然覆盖。
- **挂起项：段位编辑不支持顶层 `header.grade` 形态**：GLAssist 面向的表把段位放 header 顶层 `grade` 字段（条目含 `style` 展示样式，镜像表中目前仅个别表），编辑器只认 `course`，该字段维持未知字段警告与导入导出保真。触发条件：共享表体系出现需要编辑该形态的实际需求。
