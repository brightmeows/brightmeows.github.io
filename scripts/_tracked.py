"""取 git 跟踪文件清单的共享入口，供 scripts/ 下的扫描类检查脚本使用。

pathspec 作为独立参数直传 git ls-files，全程不经 shell：没有引号可被
吃掉，也没有管道可吞上游的失败。调用后 cwd 切到仓库根，返回的路径相对
仓库根，调用方直接 open 即可，与启动时的 cwd 无关。仓库根取脚本位置
（scripts/ 的上级），不问 git。git 失败时 stderr 直通终端，退出码原样
带出，不叠一层 traceback。
"""

import os
import subprocess

_REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def _git(*args: str) -> bytes:
    """跑一条 git 子命令返回 stdout；失败时 stderr 已直通终端，带 git 的退出码退出。"""
    try:
        return subprocess.run(["git", *args], check=True, stdout=subprocess.PIPE).stdout
    except subprocess.CalledProcessError as error:
        raise SystemExit(error.returncode) from None


def tracked_files(*pathspecs: str) -> list[str]:
    """切 cwd 到仓库根，返回匹配任一 pathspec 的 git 跟踪文件，保持 git 的输出顺序。"""
    os.chdir(_REPO_ROOT)
    listed = _git("ls-files", "-z", "--", *pathspecs)
    return [path.decode("utf-8") for path in listed.split(b"\0") if path]
