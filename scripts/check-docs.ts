/**
 * AGENTS.md 反引号引用存在性校验：路径、pnpm 命令、符号名三类断链拦截。
 *
 * 文档复述环境可查的内容会随环境过期（见根 AGENTS.md 文档约定的维护
 * 规则），反引号里写下的引用则必须真实存在。本扫描拦三类断链：
 *
 * - 路径：行内反引号中含 ``/`` 的串按仓库根相对路径解析，文件或目录
 *   必须存在；解析失败再按文档所在目录解析一次（包内文档的相对路径
 *   惯例）；`#lib/*`、`#posts/*` 按根 package.json 的 imports、`$lib/*`
 *   按 SvelteKit 默认别名映射后解析。刻意排除：``/`` 开头（站内路由
 *   与 URL）、``./``（模块说明符）、``.`` 开头的环境与约定目录（除
 *   `.github/`）、`node_modules/`、`<` `>` `[` `]`（模板占位
 *   与路由目录名）、`*`（glob）、`{` `}`（brace 展开形态）、
 *   空格、冒号与引号（命令、URL 与常量值形态）、``--`` 开头（flag 与 CSS 变量）、
 *   ``@`` 开头（workspace 包导出，属接口语义）、``#`` 开头的锚点与消
 *   息 key、外部命名空间名（linter 规则、GitHub Actions，见
 *   EXTERNAL_NS）。
 * - pnpm 命令：`pnpm <name>` 的 name 必须是根 package.json 的 script
 *   或 pnpm 内置命令。
 * - 符号：UPPER_SNAKE_CASE（至少含一段下划线，全大写数字）必须在
 *   src/、packages/、scripts/、config/ 中以固定串搜到；纯大写无下划线
 *   的通用缩写（JSON、SSG 等）不是符号名，不检。
 *
 * 围栏代码块内不检。文件列表来自 argv，无参数时按 PATHSPECS 扫 git
 * 跟踪文件（AGENTS.md）。
 */

import { existsSync, readFileSync, readdirSync, statSync, type Dirent } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { isRecord } from "./guards.ts";
import { trackedFiles } from "./tracked.ts";

const PATHSPECS = ["AGENTS.md", "**/AGENTS.md"];

const INLINE_CODE = /`([^`]+)`/gu;
const FENCES = /```[\s\S]*?```/gu;
const SYMBOL = /[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+/gu;

const EXTERNAL_NS = new Set([
  "svelte",
  "unicorn",
  "eslint",
  "typescript",
  "import",
  "security",
  "node",
  "promise",
  "react",
  "oxc",
  "oxlint",
  "pnpm",
  "actions",
  "jsdoc",
]);

const ALIAS_LIB = new Map([
  ["#lib/", "src/lib/"],
  ["#posts/", "content/posts/"],
  ["$lib/", "src/lib/"],
]);

const SYMBOL_DIRS = ["src", "packages", "scripts", "config", ".github"];

const SYMBOL_EXTS = [
  ".ts",
  ".tsx",
  ".js",
  ".mjs",
  ".svelte",
  ".json",
  ".jsonc",
  ".yaml",
  ".yml",
  ".toml",
  ".css",
  ".html",
];

const PNPM_BUILTINS = new Set([
  "add",
  "audit",
  "ci",
  "create",
  "dedupe",
  "dlx",
  "exec",
  "import",
  "init",
  "install",
  "link",
  "list",
  "outdated",
  "pack",
  "patches",
  "prune",
  "publish",
  "rebuild",
  "recursive",
  "remove",
  "restart",
  "root",
  "run",
  "store",
  "test",
  "unlink",
  "update",
  "upgrade",
  "why",
  "workspaces",
]);

const PATH_FORBIDDEN = "<>*{}=?&:[] \t\"'";

function isPathlike(span: string): boolean {
  if (!span.includes("/")) return false;
  if (span.startsWith("/") || span.startsWith("./") || span.startsWith("node_modules/")) {
    return false;
  }
  if (span.startsWith(".") && !span.startsWith(".github/")) return false;
  for (const ch of PATH_FORBIDDEN) {
    if (span.includes(ch)) return false;
  }
  if (span.startsWith("--") || span.startsWith("@") || span.startsWith("#")) return false;
  const first = span.split("/")[0] ?? "";
  return !EXTERNAL_NS.has(first);
}

function resolveSpan(span: string): string | null {
  if (!isPathlike(span)) return null;
  for (const [prefix, base] of ALIAS_LIB) {
    if (span.startsWith(prefix)) return base + span.slice(prefix.length);
  }
  return span;
}

function loadScripts(repoRoot: string): Set<string> {
  const raw: unknown = JSON.parse(readFileSync(path.join(repoRoot, "package.json"), "utf8"));
  const root = isRecord(raw) ? raw : {};
  const scripts = isRecord(root.scripts) ? root.scripts : {};
  return new Set(Object.keys(scripts));
}

function isDirectory(target: string): boolean {
  try {
    return statSync(target).isDirectory();
  } catch {
    return false;
  }
}

function readDirSafe(dir: string): Dirent[] {
  try {
    return readdirSync(dir, { withFileTypes: true });
  } catch {
    return [];
  }
}

function collectDir(dir: string, parts: string[]): void {
  for (const entry of readDirSafe(dir)) {
    if (entry.isDirectory()) {
      if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
      collectDir(path.join(dir, entry.name), parts);
    } else if (entry.isFile() && SYMBOL_EXTS.some((ext) => entry.name.endsWith(ext))) {
      try {
        parts.push(readFileSync(path.join(dir, entry.name), "utf8"));
      } catch {
        // 读不了就跳过，与 os.walk 的 errors="ignore" 口径一致
      }
    }
  }
}

function buildSymbolCorpus(repoRoot: string): string {
  const parts: string[] = [];
  for (const directory of SYMBOL_DIRS) {
    const root = path.join(repoRoot, directory);
    if (!isDirectory(root)) continue;
    collectDir(root, parts);
  }
  return parts.join("\n");
}

function spanIssues(
  file: string,
  lineNumber: number,
  span: string,
  repoRoot: string,
  scripts: ReadonlySet<string>,
  corpus: string
): string[] {
  const resolved = resolveSpan(span);
  if (resolved !== null) {
    const candidates = [
      path.join(repoRoot, resolved),
      path.join(repoRoot, path.dirname(file), resolved),
    ];
    if (candidates.some((candidate) => existsSync(candidate))) return [];
    return [`${file}:${lineNumber} 路径不存在: \`${span}\``];
  }
  if (span.startsWith("pnpm ")) {
    const name = span.split(/\s+/u)[1] ?? "";
    if (scripts.has(name) || PNPM_BUILTINS.has(name)) return [];
    return [`${file}:${lineNumber} 未知 pnpm 命令: \`${span}\``];
  }
  const issues: string[] = [];
  for (const match of span.matchAll(SYMBOL)) {
    const symbol = match[0];
    if (!corpus.includes(symbol)) {
      issues.push(`${file}:${lineNumber} 符号不存在: \`${symbol}\``);
    }
  }
  return issues;
}

function checkFile(
  file: string,
  repoRoot: string,
  scripts: ReadonlySet<string>,
  corpus: string
): string[] {
  const content = readFileSync(file, "utf8").replace(FENCES, "");
  const failed: string[] = [];
  for (const [index, line] of content.split(/\r?\n/u).entries()) {
    for (const match of line.matchAll(INLINE_CODE)) {
      const span = match[1] ?? "";
      failed.push(...spanIssues(file, index + 1, span, repoRoot, scripts, corpus));
    }
  }
  return failed;
}

function main(): void {
  const repoRoot = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
  const scripts = loadScripts(repoRoot);
  const corpus = buildSymbolCorpus(repoRoot);
  const argv = process.argv.slice(2);
  const paths = argv.length > 0 ? argv : trackedFiles(...PATHSPECS);
  const failed: string[] = [];
  for (const file of paths) {
    failed.push(...checkFile(file, repoRoot, scripts, corpus));
  }
  if (failed.length > 0) {
    console.error("AGENTS.md 存在断链引用（路径/pnpm 命令/符号），请修正或下沉：");
    for (const item of failed) console.error(`  ${item}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
