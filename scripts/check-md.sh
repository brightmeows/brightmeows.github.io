#!/usr/bin/env bash
# markdownlint 三段分流的清单与调用（package.json 的 check:md 调用）。
# bash 包装与 pipefail 的理由见 check-quotes.sh 头注。
set -euo pipefail
git ls-files -z -- '*.md' ':(exclude)content/**' ':(exclude)static/**' ':(exclude)src/routes/**/*.md' | xargs -0 -r markdownlint --config .markdownlint.toml
git ls-files -z -- 'src/routes/**/*.md' | xargs -0 -r markdownlint --config .markdownlint.toml --disable MD041 --
git ls-files -z -- 'content/**/*.md' | xargs -0 -r markdownlint --config .markdownlint.toml --disable MD013 MD025 MD033 --
