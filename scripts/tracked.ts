/**
 * 取 git 跟踪文件清单的共享入口，供 `scripts/` 下的扫描类检查脚本使用。
 *
 * pathspec 作为独立参数直传 git ls-files，全程不经 shell：没有引号可被
 * 吃掉，也没有管道可吞上游的失败。仓库根由 git 认定：在脚本所在目录问
 * rev-parse，不依赖启动时的 cwd，也不依赖脚本的目录深度。调用后 cwd 切到
 * 仓库根，返回的路径相对仓库根，调用方直接 open 即可。git 失败时 stderr
 * 直通终端，退出码原样带出；清单为空直接失败，空集只会让检查静默通过。
 */

import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = fileURLToPath(new URL(".", import.meta.url));

function git(args: readonly string[], cwd: string, env: NodeJS.ProcessEnv): Buffer {
  const result = spawnSync("git", args, {
    cwd,
    env,
    stdio: ["ignore", "pipe", "inherit"],
  });
  if (result.error !== undefined) {
    console.error(result.error.message);
    process.exit(1);
  }
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
  return result.stdout;
}

/**
 * 切 cwd 到仓库根，返回匹配任一 pathspec 的 git 跟踪文件，保持 git 的输出顺序。
 */
export function trackedFiles(...pathspecs: string[]): string[] {
  // git 在链接 worktree 里跑 hook 时导出绝对 GIT_DIR 且不设 GIT_WORK_TREE，此时
  // git 把 cwd 当工作树根，show-toplevel 会把 cwd 原样回出来。问根时剥掉
  // GIT_DIR，让它从脚本目录向上发现仓库；取清单仍用原环境，hook 注入的
  // GIT_INDEX_FILE 指向正在提交的索引。
  const discoveryEnv: NodeJS.ProcessEnv = { ...process.env };
  delete discoveryEnv.GIT_DIR;
  const root = git(["rev-parse", "--show-toplevel"], SCRIPT_DIR, discoveryEnv)
    .toString("utf8")
    .replace(/[\r\n]+$/u, "");
  process.chdir(root);
  const listed = git(["ls-files", "-z", "--", ...pathspecs], process.cwd(), process.env);
  if (listed.length === 0) {
    console.error(`git ls-files 对 ${pathspecs.join(" ")} 返回空清单，拒绝以空集通过`);
    process.exit(1);
  }
  return listed
    .toString("utf8")
    .split("\0")
    .filter((path) => path.length > 0);
}
