#!/usr/bin/env bash
# 中文引号检查的清单与调用（package.json 的 check:quotes 调用，pre-commit 与 CI 共用）。
# pnpm 在 Windows 默认经 cmd 执行 script：单引号被字面传递，':(exclude)' 解析成
# 非法路径 fatal、其余模式静默空匹配，检查脚本收到空清单而假绿（2026-12-15 实证，
# 推翻 2026-12-10 的 MSYS 路径转换归因）。bash 包装恢复引号与 pathspec 语义，
# pipefail 保证上游死亡让整条命令真红，不再被管道吞成假绿。
set -euo pipefail
git ls-files -z -- '*.md' '*.svx' '*.ts' '*.svelte' '*.js' '*.py' '*.yml' '*.yaml' '*.json' '*.jsonc' '*.toml' '*.css' '*.html' ':(exclude)static/**' | xargs -0 -r python3 scripts/check-cn-quotes.py

# xxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx
