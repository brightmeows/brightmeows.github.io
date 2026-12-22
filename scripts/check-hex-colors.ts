/**
 * 语义色十六进制字面量扫描：src 下 .svelte/.ts 禁止裸写颜色 hex。
 *
 * 语义色与调色板色一律走令牌工具类、var(--color-*) 或 @theme 令牌；
 * layout.css 是唯一允许出现 hex 的源文件（@theme 变量与主题块集中在那
 * 里），不在受检清单内。本扫描拦字符串与模板中的 #RRGGBB 与 #RRGGBBAA
 * 字面量；三、四位 shorthand 刻意不拦（#feed/#bed 这类全 hex 英文词会撞
 * 锚点串误报，取舍是只守设计常用的六与八位）：
 *
 * - #lib 导入别名、#mirror-admin 锚点这类井号后跟非 hex 字符的串不构成
 *   #RRGGBB 形态，天然不命中。
 * - packages 的画布段位色板（levelSegmentColor）属领域计算色，不在 src
 *   受检范围内（受检范围以 PATHSPECS 为准）。
 *
 * 文件列表来自 argv，无参数时按 PATHSPECS 扫 git 跟踪文件。
 */

import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

import { trackedFiles } from "./tracked.ts";

const PATHSPECS = ["src/**/*.svelte", "src/**/*.ts", ":(exclude)src/routes/layout.css"];

// 六或八位 hex；负向断言排除锚点 slug 连字符（#facade-pattern 不命中）
const HEX = /#[0-9a-fA-F]{6}(?:[0-9a-fA-F]{2})?(?![0-9a-fA-F-])/u;

function checkFile(file: string): string[] {
  const failed: string[] = [];
  const lines = readFileSync(file, "utf8").split(/\r?\n/u);
  for (const [index, line] of lines.entries()) {
    if (HEX.test(line)) {
      failed.push(
        `${file}:${index + 1}: 语义色十六进制字面量，` +
          "请改用令牌工具类、var(--color-*) 或 @theme"
      );
    }
  }
  return failed;
}

function main(): void {
  const argv = process.argv.slice(2);
  const paths = argv.length > 0 ? argv : trackedFiles(...PATHSPECS);
  const failed: string[] = [];
  for (const file of paths) {
    if (!(file.endsWith(".svelte") || file.endsWith(".ts"))) continue;
    failed.push(...checkFile(file));
  }
  if (failed.length > 0) {
    console.error("发现绕过令牌的十六进制色值（唯一豁免源是 layout.css）：");
    for (const item of failed) console.error(`  ${item}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
