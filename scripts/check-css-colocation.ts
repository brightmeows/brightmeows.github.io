/**
 * 全局类归位扫描：layout.css 的 @layer components 只收跨消费者类。
 *
 * 组件样式寄存在全局 CSS 时，改组件要跨两个文件找样式。本扫描拦：
 *
 * - @layer components 内选择器位置出现的每个类，在 src 下的消费者文件数
 *   不足 MIN_CONSUMERS：单消费者的样式迁回消费者。纯 @apply 组合直接内联
 *   到 class 或进 ui-classes 令牌；含 rgba 字面量的先升 @theme 变量再迁。
 * - BASELINE 条目过期：类已迁出 layout.css 或消费者已达线时仍留在表里。
 *   条目随迁移删除，表清零后删表。
 *
 * 消费者统计穿透 ui-classes 令牌：令牌串含该类时，令牌的导入方也是该类
 * 的消费者；class 属性与 *Class 结尾的 prop（如 PageShell 的 mainClass）
 * 都算。不计 RUNTIME_CLASSES：由 JS 在运行时加到元素上的类（拖拽态、
 * rehype 产物），没有组件的 scoped 样式能承载。@apply 行与属性选择器不在
 * 选择器位置，无类名。
 *
 * 恒全量扫描（消费者统计需要全部 .svelte），不接 argv 文件清单；prek 的
 * hook 配 pass_filenames = false。
 */

import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

import { trackedFiles } from "./tracked.ts";

const LAYOUT_CSS = "src/routes/layout.css";
const UI_CLASSES = "src/lib/constants/ui-classes.ts";
const PATHSPECS = [LAYOUT_CSS, "src/**/*.svelte", UI_CLASSES];

const MIN_CONSUMERS = 2;

// 运行时由 JS 加到元素上的类：拖拽态挂根元素与行、rehype 包装表格，
// 不在任何组件模板的 class 属性里，scoped 样式够不着
const RUNTIME_CLASSES = new Set(["dnd-grabbing", "dnd-lift", "md-table-wrapper"]);

// 单消费者存量：值是迁移批次。条目随迁移删除，表清零后删表。
// A1 内联：纯 @apply 组合或纯变量设置，工具类串搬到消费者 class。
// A2 scoped：带伪元素、:has()、rgba 或 color-mix，进消费者 <style> 或先升 @theme 变量。
const BASELINE: Record<string, string> = {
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
};

const LAYER_HEAD = /@layer components\s*\{/u;
const APPLY_STMT = /@apply[^;]*;/gu;
const CLASS_IN_SELECTOR = /\.([A-Za-z_][\p{L}\p{N}_-]*)/gu;
const CLASS_COND = /\bclass:([\p{L}\p{N}_-]+)/gu;
const CLASS_PLAIN = /\b(?:class|[a-z][A-Za-z]*Class)\s*=\s*/gu;
const QUOTED = /^(?:"([^"]*)"|'([^']*)'|`([^`]*)`)/u;
const TOKEN_DEF = /export const (\w+)\s*=\s*"([^"]*)"/gu;
const UI_IMPORT = /import\s*\{([^}]*)\}\s*from\s*"#lib\/constants\/ui-classes\.js"/gu;
const WORD_SPLIT = /[^\p{L}\p{N}_-]+/u;

function read(file: string): string {
  return readFileSync(file, "utf8");
}

function layerComponentsBlock(css: string): string {
  const head = LAYER_HEAD.exec(css);
  if (head === null) return "";
  let depth = 0;
  const start = head.index + head[0].length;
  for (let index = start - 1; index < css.length; index += 1) {
    const char = css[index];
    if (char === "{") {
      depth += 1;
    } else if (char === "}") {
      depth -= 1;
      if (depth === 0) return css.slice(start, index);
    }
  }
  return css.slice(start);
}

function selectorClasses(css: string): Set<string> {
  const stripped = css.replace(APPLY_STMT, "");
  const classes = new Set<string>();
  for (const match of stripped.matchAll(CLASS_IN_SELECTOR)) {
    classes.add(match[1] ?? "");
  }
  return classes;
}

function braceBlock(content: string, openIndex: number): string {
  let depth = 0;
  for (let index = openIndex; index < content.length; index += 1) {
    const char = content[index];
    if (char === "{") {
      depth += 1;
    } else if (char === "}") {
      depth -= 1;
      if (depth === 0) return content.slice(openIndex + 1, index);
    }
  }
  return content.slice(openIndex + 1);
}

function classValues(content: string): string[] {
  const values: string[] = [];
  for (const match of content.matchAll(CLASS_COND)) {
    values.push(match[1] ?? "");
  }
  for (const match of content.matchAll(CLASS_PLAIN)) {
    const tailStart = match.index + match[0].length;
    const tail = content.slice(tailStart);
    if (tail.startsWith("{")) {
      values.push(braceBlock(content, tailStart));
      continue;
    }
    const quoted = QUOTED.exec(tail);
    if (quoted !== null) {
      const value = quoted[1] ?? quoted[2] ?? quoted[3];
      if (value !== undefined) values.push(value);
    }
  }
  return values;
}

function words(value: string): Set<string> {
  return new Set(value.split(WORD_SPLIT).filter((token) => token.length > 0));
}

function importNames(specifierList: string): Set<string> {
  const names = new Set<string>();
  for (const raw of specifierList.split(",")) {
    const trimmed = raw.trim();
    const withoutType = trimmed.startsWith("type ") ? trimmed.slice(5) : trimmed;
    const name = (withoutType.split(" as ")[0] ?? "").trim();
    if (name.length > 0) names.add(name);
  }
  return names;
}

function addToMap(map: Map<string, Set<string>>, key: string, value: string): void {
  let set = map.get(key);
  if (set === undefined) {
    set = new Set<string>();
    map.set(key, set);
  }
  set.add(value);
}

function collectConsumers(paths: string[]): Map<string, Set<string>> {
  const tokenClasses = new Map<string, Set<string>>();
  for (const match of read(UI_CLASSES).matchAll(TOKEN_DEF)) {
    tokenClasses.set(match[1] ?? "", words(match[2] ?? ""));
  }

  const direct = new Map<string, Set<string>>();
  const tokenImporters = new Map<string, Set<string>>();
  for (const file of paths) {
    if (!file.endsWith(".svelte")) continue;
    const content = read(file);
    for (const value of classValues(content)) {
      for (const token of words(value)) addToMap(direct, token, file);
    }
    for (const match of content.matchAll(UI_IMPORT)) {
      for (const name of importNames(match[1] ?? "")) addToMap(tokenImporters, name, file);
    }
  }

  const consumers = new Map<string, Set<string>>();
  for (const [token, files] of direct) {
    for (const file of files) addToMap(consumers, token, file);
  }
  for (const [token, classes] of tokenClasses) {
    for (const tokenClass of classes) {
      const importers = tokenImporters.get(token);
      if (importers === undefined) continue;
      for (const file of importers) addToMap(consumers, tokenClass, file);
    }
  }
  return consumers;
}

function main(): number {
  const paths = trackedFiles(...PATHSPECS);
  const block = layerComponentsBlock(read(LAYOUT_CSS));
  if (block === "") {
    console.error(`${LAYOUT_CSS}: 未找到 @layer components 块`);
    return 1;
  }
  const classes = selectorClasses(block);
  const consumers = collectConsumers(paths);

  const failed: string[] = [];
  for (const cls of [...classes].sort()) {
    if (RUNTIME_CLASSES.has(cls) || Object.hasOwn(BASELINE, cls)) continue;
    const files = consumers.get(cls) ?? new Set<string>();
    if (files.size < MIN_CONSUMERS) {
      const names = [...files].sort().join(", ") || "无";
      failed.push(`${LAYOUT_CSS}: .${cls} 只有 ${files.size} 个消费者（${names}），样式迁回消费者`);
    }
  }

  for (const cls of Object.keys(BASELINE).sort()) {
    if (!classes.has(cls)) {
      failed.push(`BASELINE: .${cls} 已不在 @layer components，删除条目`);
    } else if ((consumers.get(cls)?.size ?? 0) >= MIN_CONSUMERS) {
      failed.push(`BASELINE: .${cls} 消费者已达 ${MIN_CONSUMERS}，删除条目`);
    }
  }

  if (failed.length > 0) {
    console.error("@layer components 存在单消费者类或过期 baseline 条目：");
    for (const item of failed) console.error(`  ${item}`);
    return 1;
  }
  return 0;
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  process.exitCode = main();
}
