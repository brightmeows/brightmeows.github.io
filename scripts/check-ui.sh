#!/usr/bin/env bash
# 按钮与链接令牌检查的清单与调用（package.json 的 check:ui 调用，pre-commit 与 CI 共用）。
# bash 包装与 pipefail 的理由见 check-quotes.sh 头注。
set -euo pipefail
git ls-files -z -- '*.svelte' | xargs -0 -r python3 scripts/check-ui-tokens.py
