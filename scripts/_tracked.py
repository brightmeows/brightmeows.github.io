"""取 git 跟踪文件清单的共享入口，供 scripts/ 下的扫描类检查脚本使用。

pathspec 作为独立参数直传 git ls-files，全程不经 shell：没有引号可被
吃掉，也没有管道可吞上游的失败。调用后 cwd 切到仓库根，返回的路径相对
仓库根，调用方直接 open 即可，与启动时的 cwd 无关。仓库根取脚本位置
（scripts/ 的上级），不问 git。
"""

import os
import subprocess

_REPO_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def tracked_files(*pathspecs: str) -> list[str]:
    """切 cwd 到仓库根，返回匹配任一 pathspec 的 git 跟踪文件，保持 git 的输出顺序。"""
    os.chdir(_REPO_ROOT)
    listed = subprocess.run(
        ["git", "ls-files", "-z", "--", *pathspecs], check=True, capture_output=True
    ).stdout
    return [path.decode("utf-8") for path in listed.split(b"\0") if path]
