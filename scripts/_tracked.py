"""取 git 跟踪文件清单的共享入口，供 scripts/ 下的扫描类检查脚本使用。

pathspec 作为独立参数直传 git ls-files，全程不经 shell：没有引号可被
吃掉，也没有管道可吞上游的失败。仓库根由 git 认定：在脚本所在目录问
rev-parse，不依赖启动时的 cwd，也不依赖脚本的目录深度。调用后 cwd 切到
仓库根，返回的路径相对仓库根，调用方直接 open 即可。git 失败时 stderr
直通终端，退出码原样带出，不叠一层 traceback；清单为空直接失败，空集
只会让检查静默通过。
"""

import os
import subprocess

_SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))


def _git(*args: str, cwd: str | None = None, env: dict[str, str] | None = None) -> bytes:
    """跑一条 git 子命令返回 stdout；失败时 stderr 已直通终端，带 git 的退出码退出。"""
    try:
        return subprocess.run(
            ["git", *args], check=True, stdout=subprocess.PIPE, cwd=cwd, env=env
        ).stdout
    except subprocess.CalledProcessError as error:
        raise SystemExit(error.returncode) from None


def tracked_files(*pathspecs: str) -> list[str]:
    """切 cwd 到仓库根，返回匹配任一 pathspec 的 git 跟踪文件，保持 git 的输出顺序。"""
    # git 在链接 worktree 里跑 hook 时导出绝对 GIT_DIR 且不设 GIT_WORK_TREE，此时
    # git 把 cwd 当工作树根，show-toplevel 会把 cwd 原样回出来。问根时剥掉
    # GIT_DIR，让它从脚本目录向上发现仓库；取清单仍用原环境，hook 注入的
    # GIT_INDEX_FILE 指向正在提交的索引。
    discovery_env = {key: value for key, value in os.environ.items() if key != "GIT_DIR"}
    root = _git("rev-parse", "--show-toplevel", cwd=_SCRIPT_DIR, env=discovery_env)
    os.chdir(root.decode("utf-8").rstrip("\r\n"))
    listed = _git("ls-files", "-z", "--", *pathspecs)
    if not listed:
        raise SystemExit(f"git ls-files 对 {pathspecs} 返回空清单，拒绝以空集通过")
    return [path.decode("utf-8") for path in listed.split(b"\0") if path]
