/**
 * UI 模板图标纪律扫描：src 下 .svelte 不得用 emoji 与文本符号当图标。
 *
 * 图标一律走 @lucide/svelte 组件（stroke 线性画法）。禁用字符集为
 * emoji 主区（U+1F300 至 U+1FAFF）与历史上作为图标使用过的符号
 * （⏳ ⚠ ✓ ✕ ✗ ▶ ▼ ○）；文案层的排版箭头（→，U+2192）不在禁用集，
 * 代码注释同样不受约束（本检查只扫 .svelte）。文件列表来自 argv，无参数
 * 时按 PATHSPECS 扫 git 跟踪文件。
 */

import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

import { trackedFiles } from "./tracked.ts";

const PATHSPECS = ["*.svelte"];
const SINGLES = "⏳⚠✓✕✗▶▼○";

function isBanned(ch: string): boolean {
  const codePoint = ch.codePointAt(0) ?? 0;
  if (codePoint >= 0x1f300 && codePoint <= 0x1faff) return true;
  return SINGLES.includes(ch);
}

function checkFile(file: string): string[] {
  const failed: string[] = [];
  const lines = readFileSync(file, "utf8").split(/\r?\n/u);
  for (const [index, line] of lines.entries()) {
    const hits = new Set<string>();
    for (const ch of line) {
      if (isBanned(ch)) hits.add(ch);
    }
    if (hits.size === 0) continue;
    const sorted = [...hits].sort((a, b) => (a.codePointAt(0) ?? 0) - (b.codePointAt(0) ?? 0));
    const shown = sorted
      .map((ch) => {
        const hex = (ch.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0");
        return `${ch}(U+${hex})`;
      })
      .join(" ");
    failed.push(`${file}:${index + 1}: ${shown}`);
  }
  return failed;
}

function main(): void {
  const argv = process.argv.slice(2);
  const paths = argv.length > 0 ? argv : trackedFiles(...PATHSPECS);
  const failed: string[] = [];
  for (const file of paths) {
    if (!file.endsWith(".svelte")) continue;
    failed.push(...checkFile(file));
  }
  if (failed.length > 0) {
    console.error("UI 模板发现 emoji/符号图标，请改用 @lucide/svelte 组件：");
    for (const item of failed) console.error(`  ${item}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
