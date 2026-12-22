/**
 * 按钮与链接令牌纪律扫描：src 下 .svelte 的交互控件不得写裸样式指纹，
 * 圆角不得越出玻璃圆角尺。
 *
 * 按钮、筛选 chip 一律用 ui-classes 令牌（src/lib/constants/ui-classes.ts），
 * 行内主链接用 linkInline、正文强调链用 layout.css 的 link-accent；全站圆角
 * 尺是玻璃阶梯 rounded-glass-*（10/14/18/20px，2026-11 全站映射完成后
 * Tailwind 默认圆角档退役）。本扫描拦：
 *
 * - 任意元素的 class 出现圆角默认档 rounded-sm/md/lg/xl/2xl（rounded-full
 *   圆形豁免）——玻璃阶梯兼作全站圆角尺。
 * - 任意元素的 class 同时出现 rounded-glass-sm、border-white-15、
 *   bg-black-20、p-3，或 rounded-glass-sm、border-white-10、bg-black-10、
 *   p-2。编辑器内嵌面板请用 panel-inset / panel-inset-tight。
 * - button/label 元素：class 串里 cursor-pointer 配圆角（rounded-glass-* 等
 *   玻璃档或任意值形态；rounded-full 圆形豁免），或同时出现 border-white-*
 *   与 bg-white-* 及 bg-black-*（chip 皮）。
 * - a 元素：class 串裸用 text-accent（含 hover: 前缀）——accent 链接只有
 *   linkInline 令牌与 link-accent 全局类两个入口。
 *
 * 豁免：皮肤指纹规则不检 src/lib/components/ui/ 下的原语组件（视觉形态
 * 定义本体），圆角尺规则对 ui/ 同样生效。文件列表来自 argv，无参数时按
 * PATHSPECS 扫 git 跟踪文件（仅 .svelte）。
 */

import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

import { trackedFiles } from "./tracked.ts";

const PATHSPECS = ["*.svelte"];

const OPENERS = /<(button|label|a)\b/gu;
const CLASS_ATTRS = /class="([^"]*)"/gu;

const RADIUS_FRAGMENTS = [
  "rounded-md",
  "rounded-lg",
  "rounded-xl",
  "rounded-2xl",
  "rounded-glass-",
];

const RADIUS_DEFAULT = /rounded-(?:sm|md|lg|xl|2xl)\b/u;

const PANEL_FINGERPRINTS: readonly (readonly string[])[] = [
  ["rounded-glass-sm", "border-white-15", "bg-black-20", "p-3"],
  ["rounded-glass-sm", "border-white-10", "bg-black-10", "p-2"],
];

function lineNumberAt(content: string, offset: number): number {
  let line = 1;
  for (let i = 0; i < offset; i += 1) {
    if (content.charCodeAt(i) === 10) line += 1;
  }
  return line;
}

function classWords(cls: string): Set<string> {
  const trimmed = cls.trim();
  return new Set(trimmed.length === 0 ? [] : trimmed.split(/\s+/u));
}

function enclosingElement(content: string, position: number): string | null {
  let best: string | null = null;
  for (const match of content.slice(0, position).matchAll(OPENERS)) {
    const end = match.index + match[0].length;
    const between = content.slice(end, position);
    if (between.includes(">") || between.includes("<")) continue;
    best = match[1] ?? null;
  }
  return best;
}

function skinIssue(file: string, lineNumber: number, element: string, cls: string): string | null {
  if (element === "a" && cls.includes("text-accent")) {
    return (
      `${file}:${lineNumber}: a 元素裸用 text-accent，` +
      "行内主链接用 linkInline、正文强调链用 link-accent"
    );
  }
  if (!(element === "button" || element === "label") || !cls.includes("cursor-pointer")) {
    return null;
  }
  const radius = RADIUS_FRAGMENTS.some((fragment) => cls.includes(fragment));
  const surface =
    cls.includes("border-white-") && (cls.includes("bg-white-") || cls.includes("bg-black-"));
  if (!radius && !surface) return null;
  return `${file}:${lineNumber}: button/label 手写皮肤指纹，请改用 ui-classes 令牌`;
}

function checkFile(file: string, isUi: boolean): string[] {
  const content = readFileSync(file, "utf8");
  const failed: string[] = [];
  for (const match of content.matchAll(CLASS_ATTRS)) {
    const cls = match[1] ?? "";
    const lineNumber = lineNumberAt(content, match.index);
    if (RADIUS_DEFAULT.test(cls)) {
      failed.push(
        `${file}:${lineNumber}: 圆角默认档越出玻璃圆角尺，` +
          "请改用 rounded-glass-*（rounded-full 圆形豁免）"
      );
    }
    const words = classWords(cls);
    if (PANEL_FINGERPRINTS.some((fingerprint) => fingerprint.every((word) => words.has(word)))) {
      failed.push(
        `${file}:${lineNumber}: 编辑器内嵌面板类串，请改用 panel-inset 或 panel-inset-tight`
      );
    }
    if (isUi) continue;
    const element = enclosingElement(content, match.index);
    if (element === null) continue;
    const issue = skinIssue(file, lineNumber, element, cls);
    if (issue !== null) failed.push(issue);
  }
  return failed;
}

function main(): void {
  const argv = process.argv.slice(2);
  const paths = argv.length > 0 ? argv : trackedFiles(...PATHSPECS);
  const failed: string[] = [];
  for (const file of paths) {
    if (!file.endsWith(".svelte")) continue;
    const normalized = file.replaceAll("\\", "/");
    failed.push(...checkFile(file, normalized.includes("/components/ui/")));
  }
  if (failed.length > 0) {
    console.error("UI 模板发现绕过令牌的样式，请改用 ui-classes 或 layout.css 令牌：");
    for (const item of failed) console.error(`  ${item}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
