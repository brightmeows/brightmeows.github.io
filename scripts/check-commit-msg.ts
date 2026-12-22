/**
 * 校验提交信息符合 Conventional Commits（约定见 AGENTS.md“提交格式”）。
 *
 * pre-commit 以 commit-msg stage 调用，参数为提交信息文件路径；
 * CI 对 PR 中的每个提交调用同一脚本。
 *
 * 用法：
 *     node scripts/check-commit-msg.ts .git/COMMIT_EDITMSG
 */

import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const TYPES = "build|chore|ci|docs|feat|fix|perf|refactor|revert|style|test";
const PATTERN = new RegExp(`^(${TYPES})(\\([a-z0-9][a-z0-9-]*\\))?!?: .+`, "u");
const SKIP = /^(Merge |Revert |fixup! |squash! )/u;
const USAGE = "用法：node scripts/check-commit-msg.ts <提交信息文件路径>";

function main(): number {
  const args = process.argv.slice(2);
  if (args.length !== 1) {
    console.error(USAGE);
    return 2;
  }
  const file = args[0];
  if (file === undefined) return 2;
  let message: string;
  try {
    message = readFileSync(file, "utf8");
  } catch (error: unknown) {
    console.error(error instanceof Error ? error.message : String(error));
    return 1;
  }

  let subject = "";
  for (const line of message.split(/\r\n|\n|\r/u)) {
    const stripped = line.trim();
    if (stripped.length === 0 || stripped.startsWith("#")) continue;
    subject = stripped;
    break;
  }

  if (subject.length === 0) {
    console.error("提交信息为空");
    return 1;
  }
  if (SKIP.test(subject) || PATTERN.test(subject)) return 0;

  console.error("提交信息不符合 Conventional Commits 格式：");
  console.error(`  ${subject}`);
  console.error("");
  console.error("期望：type(scope)!: subject");
  console.error(`type 取值：${TYPES.replaceAll("|", " ")}`);
  console.error("scope 为小写 kebab-case（可省略），! 表示破坏性变更，subject 用祈使句");
  return 1;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main();
}
