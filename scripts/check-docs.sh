#!/usr/bin/env bash
# 代理文档引用检查的清单与调用（package.json 的 check:docs 调用，pre-commit 与 CI 共用）。
# bash 包装与 pipefail 的理由见 check-quotes.sh 头注。
set -euo pipefail
git ls-files -z -- 'AGENTS.md' '**/AGENTS.md' | xargs -0 -r python3 scripts/check-docs.py
