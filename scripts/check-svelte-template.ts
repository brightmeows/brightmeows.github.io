/**
 * Svelte 模板纪律扫描：src 下 .svelte 的模板层规则（oxlint 只查 script 块）。
 *
 * 三条断言：
 * 1. <button> 必须显式写 type 属性，避免表单内默认 submit；
 * 2. target="_blank" 的 <a> 必须带 rel 且同时含 noopener 与 noreferrer；
 * 3. 禁止 {@html ...} 原始 HTML 注入，结构走组件与 Svelte 模板。
 *
 * 用 svelte/compiler 的 modern AST 扫描，文件列表来自 argv，无参数时按
 * PATHSPECS 扫 git 跟踪文件。纯判定函数导出供相邻单测锁定。
 */

import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

import { parse } from "svelte/compiler";

import { isRecord } from "./guards.ts";
import { trackedFiles } from "./tracked.ts";

const PATHSPECS = ["src/**/*.svelte"];
const BLANK_TARGET = "_blank";
const REQUIRED_REL_TOKENS = ["noopener", "noreferrer"];
const BUTTON_TYPE_MESSAGE = "<button> 必须显式写 type 属性（button 或 submit）。";
const BLANK_REL_MESSAGE = '<a target="_blank"> 的 rel 必须同时包含 noopener 与 noreferrer。';
const RAW_HTML_MESSAGE =
  "禁止 {@html ...}：原始 HTML 注入会绕过模板转义，结构走组件与 Svelte 模板。";

export interface TemplateFinding {
  line: number;
  message: string;
}

function isUnknownArray(value: unknown): value is unknown[] {
  return Array.isArray(value);
}

function lineNumberAt(source: string, offset: number): number {
  let line = 1;
  for (let index = 0; index < offset; index += 1) {
    if (source.charCodeAt(index) === 10) line += 1;
  }
  return line;
}

function nodeLine(source: string, node: Record<string, unknown>): number {
  return typeof node.start === "number" ? lineNumberAt(source, node.start) : 1;
}

function attributeNamed(
  element: Record<string, unknown>,
  name: string
): Record<string, unknown> | undefined {
  const attributes = element.attributes;
  if (!isUnknownArray(attributes)) return undefined;
  for (const attribute of attributes) {
    if (!isRecord(attribute)) continue;
    if (attribute.type === "Attribute" && attribute.name === name) return attribute;
  }
  return undefined;
}

function staticAttributeValue(attribute: Record<string, unknown>): string | null {
  const value = attribute.value;
  if (!isUnknownArray(value)) return null;
  let text = "";
  for (const part of value) {
    if (!isRecord(part) || part.type !== "Text" || typeof part.data !== "string") return null;
    text += part.data;
  }
  return text;
}

function hasExplicitType(attribute: Record<string, unknown>): boolean {
  return attribute.value !== true;
}

function checkElement(
  element: Record<string, unknown>,
  source: string,
  findings: TemplateFinding[]
): void {
  const name = element.name;
  if (typeof name !== "string") return;

  if (name === "button") {
    const typeAttribute = attributeNamed(element, "type");
    if (typeAttribute === undefined || !hasExplicitType(typeAttribute)) {
      findings.push({ line: nodeLine(source, element), message: BUTTON_TYPE_MESSAGE });
    }
    return;
  }

  if (name !== "a") return;
  const targetAttribute = attributeNamed(element, "target");
  if (targetAttribute === undefined) return;
  if (staticAttributeValue(targetAttribute) !== BLANK_TARGET) return;

  const relAttribute = attributeNamed(element, "rel");
  const rel = relAttribute === undefined ? null : staticAttributeValue(relAttribute);
  const tokens = rel === null ? [] : rel.split(/\s+/u).filter((token) => token.length > 0);
  if (!REQUIRED_REL_TOKENS.every((token) => tokens.includes(token))) {
    findings.push({ line: nodeLine(source, element), message: BLANK_REL_MESSAGE });
  }
}

function walk(node: unknown, visit: (node: Record<string, unknown>) => void): void {
  if (isUnknownArray(node)) {
    for (const item of node) walk(item, visit);
    return;
  }
  if (!isRecord(node)) return;
  visit(node);
  for (const value of Object.values(node)) {
    if (typeof value === "object" && value !== null) walk(value, visit);
  }
}

/** 扫描单个 Svelte 源码的模板纪律，返回按出现顺序排列的问题清单。 */
export function checkSvelteSource(source: string): TemplateFinding[] {
  let ast: unknown;
  try {
    ast = parse(source, { modern: true });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return [{ line: 1, message: `模板解析失败：${detail}` }];
  }

  const findings: TemplateFinding[] = [];
  walk(ast, (node) => {
    if (node.type === "HtmlTag") {
      findings.push({ line: nodeLine(source, node), message: RAW_HTML_MESSAGE });
      return;
    }
    if (node.type === "RegularElement") checkElement(node, source, findings);
  });
  return findings;
}

function main(): void {
  const argv = process.argv.slice(2);
  const paths = argv.length > 0 ? argv : trackedFiles(...PATHSPECS);
  const failed: string[] = [];
  for (const file of paths) {
    if (!file.endsWith(".svelte")) continue;
    const source = readFileSync(file, "utf8");
    for (const finding of checkSvelteSource(source)) {
      failed.push(`${file}:${finding.line}: ${finding.message}`);
    }
  }
  if (failed.length > 0) {
    console.error("Svelte 模板纪律校验失败：");
    for (const item of failed) console.error(`  ${item}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}
