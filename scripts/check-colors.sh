#!/usr/bin/env bash
# 十六进制颜色守门的清单与调用（package.json 的 check:colors 调用，pre-commit 与 CI 共用）。
# bash 包装与 pipefail 的理由见 check-quotes.sh 头注。
set -euo pipefail
git ls-files -z -- 'src/**/*.svelte' 'src/**/*.ts' ':(exclude)src/routes/layout.css' | xargs -0 -r python3 scripts/check-hex-colors.py
