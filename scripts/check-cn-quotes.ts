/**
 * 检查中文文本的引号规范（GB/T 15834-2011）。
 *
 * 两档策略，按文件类型区分：
 *
 * - Markdown（.md/.svx）：扫描直引号、全角无向引号与直角引号；frontmatter、
 *   围栏代码块、行内代码与 HTML 标签中的引号是语法，跳过。
 *   行内公式（$...$ 与 $$...$$）同样跳过：数学记号里的 ASCII 撇号是导数与
 *   转置记号（如 $d'$、$W^T$），属于“引号即数据”，不是中文引述引号；
 *   跨行的 $$ 块级公式整块跳过。
 * - 代码与配置（其余受检类型）：只扫描直角引号与全角无向引号——它们在代码里
 *   几乎不可能是语法；ASCII 直引号在代码里是字符串与语法引号，不扫。
 *   （注释里的 ASCII 直引号无法与语法机械区分，留给人工约定。）
 *
 * 日语豁免：日语正式引号是 U+300C/U+300D，与简中横排的弯引号规范不同，
 * 故 `messages/ja.json` 与任意 `*.ja.md` 跳过本检查（它们仍受易混淆字符与
 * i18n 覆盖门槛约束）。
 *
 * 豁免：行内含 `cn-quotes-ignore` 的行跳过（用于字符映射表、测试断言等
 * “引号即数据”的场景），豁免与原因就近可见。
 *
 * 用法：
 *     node scripts/check-cn-quotes.ts [文件 ...]
 *
 * 无参数时按 PATHSPECS 扫 git 跟踪文件。
 */

import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

import { trackedFiles } from "./tracked.ts";

const PATHSPECS = [
  "*.md",
  "*.svx",
  "*.ts",
  "*.svelte",
  "*.js",
  "*.yml",
  "*.yaml",
  "*.json",
  "*.jsonc",
  "*.toml",
  "*.css",
  "*.html",
  ":(exclude)static/**",
];

// Markdown 违规字符：直引号 U+0022/U+0027、全角无向引号 U+FF02、直角引号 U+300C-300F
const MD_BAD_QUOTES = /["'\uFF02\u300C\u300D\u300E\u300F]/u;
// 代码与配置违规字符：只收全角无向引号与直角引号（ASCII 直引号是语法）
const CODE_BAD_QUOTES = /[\uFF02\u300C\u300D\u300E\u300F]/u;
const HTML_TAG = /<[^>]*>/gu;
const INLINE_CODE = /`[^`]*`/gu;
const INLINE_MATH = /\$\$[^$]+\$\$|\$[^$]+\$/gu;
const IGNORE_MARKER = "cn-quotes-ignore";
const MARKDOWN_SUFFIXES = [".md", ".svx"];

interface ScanState {
  inCode: boolean;
  inMathBlock: boolean;
  inFrontmatter: boolean;
}

function isJapaneseContent(file: string): boolean {
  const parts = file.replaceAll("\\", "/").split("/");
  const last = parts.at(-1) ?? "";
  if (last.endsWith(".ja.md")) return true;
  return parts.length >= 2 && last === "ja.json" && parts.at(-2) === "messages";
}

function markdownLineText(line: string, lineNumber: number, state: ScanState): string | null {
  if (state.inFrontmatter) {
    if (line === "---") state.inFrontmatter = false;
    return null;
  }
  if (lineNumber === 1 && line === "---") {
    state.inFrontmatter = true;
    return null;
  }
  if (line.startsWith("```") || line.startsWith("~~~")) {
    state.inCode = !state.inCode;
    return null;
  }
  if (state.inCode) return null;
  if (/^\s*\$\$\s*$/u.test(line)) {
    state.inMathBlock = !state.inMathBlock;
    return null;
  }
  if (state.inMathBlock) return null;
  return line.replace(INLINE_CODE, "").replace(INLINE_MATH, "").replace(HTML_TAG, "");
}

function checkFile(file: string): number {
  if (isJapaneseContent(file)) return 0;
  const markdown = MARKDOWN_SUFFIXES.some((suffix) => file.endsWith(suffix));
  const badQuotes = markdown ? MD_BAD_QUOTES : CODE_BAD_QUOTES;
  const state: ScanState = { inCode: false, inMathBlock: false, inFrontmatter: false };
  let violations = 0;
  const lines = readFileSync(file, "utf8").split(/\r?\n/u);
  for (const [index, line] of lines.entries()) {
    if (line.includes(IGNORE_MARKER)) continue;
    const lineNumber = index + 1;
    const text = markdown ? markdownLineText(line, lineNumber, state) : line;
    if (text === null) continue;
    if (badQuotes.test(text)) {
      console.log(`${file}:${lineNumber}: ${line.trimEnd()}`);
      violations += 1;
    }
  }
  return violations;
}

function main(): void {
  const argv = process.argv.slice(2);
  const paths = argv.length > 0 ? argv : trackedFiles(...PATHSPECS);
  const total = paths.reduce((sum, file) => sum + checkFile(file), 0);
  process.exitCode = total > 0 ? 1 : 0;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
