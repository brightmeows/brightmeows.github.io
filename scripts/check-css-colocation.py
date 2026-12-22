#!/usr/bin/env python3
"""全局类归位扫描：layout.css 的 @layer components 只收跨消费者类。

组件样式寄存在全局 CSS 时，改组件要跨两个文件找样式。本扫描拦：

- @layer components 内选择器位置出现的每个类，在 src 下的消费者文件数
  不足 MIN_CONSUMERS：单消费者的样式迁回消费者。纯 @apply 组合直接内联
  到 class 或进 ui-classes 令牌；含 rgba 字面量的先升 @theme 变量再迁。
- BASELINE 条目过期：类已迁出 layout.css 或消费者已达线时仍留在表里。
  条目随迁移删除，表清零后删表。

消费者统计穿透 ui-classes 令牌：令牌串含该类时，令牌的导入方也是该类
的消费者；class 属性与 *Class 结尾的 prop（如 PageShell 的 mainClass）
都算。不计 RUNTIME_CLASSES：由 JS 在运行时加到元素上的类（拖拽态、
rehype 产物），没有组件的 scoped 样式能承载。@apply 行与属性选择器不在
选择器位置，无类名。

恒全量扫描（消费者统计需要全部 .svelte），不接 argv 文件清单；pre-commit
配 pass_filenames: false。
"""

import re
import sys
from collections import defaultdict

from _tracked import tracked_files

LAYOUT_CSS = "src/routes/layout.css"
UI_CLASSES = "src/lib/constants/ui-classes.ts"
PATHSPECS = (LAYOUT_CSS, "src/**/*.svelte", UI_CLASSES)

MIN_CONSUMERS = 2

# 运行时由 JS 加到元素上的类：拖拽态挂根元素与行、rehype 包装表格，
# 不在任何组件模板的 class 属性里，scoped 样式够不着
RUNTIME_CLASSES = frozenset({"dnd-grabbing", "dnd-lift", "md-table-wrapper"})

# 单消费者存量：值是迁移批次。条目随迁移删除，表清零后删表。
# A1 内联：纯 @apply 组合或纯变量设置，工具类串搬到消费者 class。
# A2 scoped：带伪元素、:has()、rgba 或 color-mix，进消费者 <style> 或先升 @theme 变量。
BASELINE: dict[str, str] = {
  "accent-title": "A1 内联",
  "confirm-dialog": "A2 scoped",
  "dnd-handle": "A2 scoped",
  "dnd-handle-wrap": "A2 scoped",
  "dnd-keyhint": "A2 scoped",
  "editor-cardbar-sticky": "A1 内联",
  "empty-state": "A1 内联",
  "entries-large-table": "A2 scoped",
  "glass-loading-container": "A1 内联",
  "glass-shadow-md": "A2 scoped",
  "glass-shadow-sm": "A2 scoped",
  "header-row": "A1 内联",
  "link-accent": "A1 内联",
  "markdown-content": "A2 scoped",
  "section-divider": "A1 内联",
  "skip-link": "A1 内联",
  "table-glass": "A1 内联",
  "table-td-roomy": "A1 内联",
  "table-th-corner-sticky": "A2 scoped",
  "table-th-roomy": "A1 内联",
  "table-th-sticky": "A2 scoped",
  "tag-accent": "A2 scoped",
  "tag-accent-sm": "A2 scoped",
}

LAYER_HEAD = re.compile(r"@layer components\s*\{")
APPLY_STMT = re.compile(r"@apply[^;]*;")
CLASS_IN_SELECTOR = re.compile(r"\.([A-Za-z_][\w-]*)")
CLASS_COND = re.compile(r"\bclass:([\w-]+)")
CLASS_PLAIN = re.compile(r"\b(?:class|[a-z][A-Za-z]*Class)\s*=\s*")
QUOTED = re.compile(r'"([^"]*)"|\'([^\']*)\'|`([^`]*)`')
TOKEN_DEF = re.compile(r'export const (\w+)\s*=\s*"([^"]*)"')
UI_IMPORT = re.compile(
  r'import\s*\{([^}]*)\}\s*from\s*"#lib/constants/ui-classes\.js"'
)
WORD_SPLIT = re.compile(r"[^\w-]+")


def read(path: str) -> str:
  with open(path, encoding="utf-8") as fh:
    return fh.read()


def layer_components_block(css: str) -> str:
  """返回 @layer components 块的花括号内文本（括号计数，含嵌套块）。"""
  head = LAYER_HEAD.search(css)
  if head is None:
    return ""
  depth = 0
  for index in range(head.end() - 1, len(css)):
    char = css[index]
    if char == "{":
      depth += 1
    elif char == "}":
      depth -= 1
      if depth == 0:
        return css[head.end() : index]
  return css[head.end() :]


def selector_classes(css: str) -> set[str]:
  """块内选择器位置的类名；@apply 行剥掉后再提。"""
  stripped = APPLY_STMT.sub("", css)
  return set(CLASS_IN_SELECTOR.findall(stripped))


def brace_block(content: str, open_index: int) -> str:
  """从 open_index 处的 { 起返回匹配的花括号块内文本。"""
  depth = 0
  for index in range(open_index, len(content)):
    char = content[index]
    if char == "{":
      depth += 1
    elif char == "}":
      depth -= 1
      if depth == 0:
        return content[open_index + 1 : index]
  return content[open_index + 1 :]


def class_values(content: str):
  """产出模板里每个 class 属性的文本片段：class:NAME、class="..."、
  class={...}，以及 mainClass 等 *Class prop 的同三种形态。"""
  for match in CLASS_COND.finditer(content):
    yield match.group(1)
  for match in CLASS_PLAIN.finditer(content):
    tail = content[match.end() :]
    if tail.startswith("{"):
      yield brace_block(content, match.end())
    else:
      quoted = QUOTED.match(tail)
      if quoted:
        yield next(group for group in quoted.groups() if group is not None)


def words(value: str) -> set[str]:
  return {token for token in WORD_SPLIT.split(value) if token}


def import_names(specifier_list: str) -> set[str]:
  names: set[str] = set()
  for raw in specifier_list.split(","):
    name = raw.strip().removeprefix("type ").split(" as ")[0].strip()
    if name:
      names.add(name)
  return names


def collect_consumers(paths: list[str]) -> dict[str, set[str]]:
  """类名到消费者文件集；ui-classes 令牌串里的类把令牌导入方也算进来。"""
  token_classes: dict[str, set[str]] = {}
  for match in TOKEN_DEF.finditer(read(UI_CLASSES)):
    token_classes[match.group(1)] = words(match.group(2))

  direct: dict[str, set[str]] = defaultdict(set)
  token_importers: dict[str, set[str]] = defaultdict(set)
  for path in paths:
    if not path.endswith(".svelte"):
      continue
    content = read(path)
    for value in class_values(content):
      for token in words(value):
        direct[token].add(path)
    for match in UI_IMPORT.finditer(content):
      for name in import_names(match.group(1)):
        token_importers[name].add(path)

  consumers: dict[str, set[str]] = defaultdict(set)
  for token, files in direct.items():
    consumers[token] |= files
  for token, classes in token_classes.items():
    for token_class in classes:
      consumers[token_class] |= token_importers.get(token, set())
  return consumers


def main() -> int:
  paths = tracked_files(*PATHSPECS)
  block = layer_components_block(read(LAYOUT_CSS))
  if not block:
    print(f"{LAYOUT_CSS}: 未找到 @layer components 块", file=sys.stderr)
    return 1
  classes = selector_classes(block)
  consumers = collect_consumers(paths)

  failed: list[str] = []
  for cls in sorted(classes):
    files = consumers.get(cls, set())
    if cls in RUNTIME_CLASSES or cls in BASELINE:
      continue
    if len(files) < MIN_CONSUMERS:
      failed.append(
        f"{LAYOUT_CSS}: .{cls} 只有 {len(files)} 个消费者"
        f"（{', '.join(sorted(files)) or '无'}），样式迁回消费者"
      )

  for cls in sorted(BASELINE):
    if cls not in classes:
      failed.append(f"BASELINE: .{cls} 已不在 @layer components，删除条目")
    elif len(consumers.get(cls, set())) >= MIN_CONSUMERS:
      failed.append(f"BASELINE: .{cls} 消费者已达 {MIN_CONSUMERS}，删除条目")

  if failed:
    print(
      "@layer components 存在单消费者类或过期 baseline 条目：",
      file=sys.stderr,
    )
    for item in failed:
      print(f"  {item}", file=sys.stderr)
    return 1
  return 0


if __name__ == "__main__":
  sys.exit(main())
