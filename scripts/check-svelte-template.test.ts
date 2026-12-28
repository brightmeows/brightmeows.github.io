import { describe, expect, it } from "vitest";

import { checkSvelteSource } from "./check-svelte-template.ts";

const BUTTON_MESSAGE = "<button> 必须显式写 type 属性（button 或 submit）。";
const BLANK_REL_MESSAGE = '<a target="_blank"> 的 rel 必须同时包含 noopener 与 noreferrer。';
const RAW_HTML_MESSAGE =
  "禁止 {@html ...}：原始 HTML 注入会绕过模板转义，结构走组件与 Svelte 模板。";

describe("checkSvelteSource", () => {
  it("button 必须显式写 type", () => {
    expect(checkSvelteSource('<button class="x">ok</button>')).toEqual([
      { line: 1, message: BUTTON_MESSAGE },
    ]);
    expect(checkSvelteSource('<button type="button">ok</button>')).toEqual([]);
    expect(checkSvelteSource("<button type={kind}>ok</button>")).toEqual([]);
    expect(checkSvelteSource("<button type>ok</button>")).toEqual([
      { line: 1, message: BUTTON_MESSAGE },
    ]);
  });

  it("target=_blank 的 a 需要完整 rel", () => {
    expect(
      checkSvelteSource('<a href="/x" target="_blank" rel="noopener noreferrer">x</a>')
    ).toEqual([]);
    expect(
      checkSvelteSource(
        '<a href="/x" target="_blank" rel="external noopener noreferrer nofollow">x</a>'
      )
    ).toEqual([]);
    expect(checkSvelteSource('<a href="/x" target="_blank">x</a>')).toEqual([
      { line: 1, message: BLANK_REL_MESSAGE },
    ]);
    expect(checkSvelteSource('<a href="/x" target="_blank" rel="noopener">x</a>')).toEqual([
      { line: 1, message: BLANK_REL_MESSAGE },
    ]);
  });

  it("动态 target 与非 _blank target 不误报", () => {
    expect(
      checkSvelteSource('<a href="/x" target={target} rel="noopener noreferrer">x</a>')
    ).toEqual([]);
    expect(checkSvelteSource('<a href="/x" target="_self">x</a>')).toEqual([]);
  });

  it("禁止 {@html} 并按行号定位", () => {
    expect(checkSvelteSource("<div>\n  {@html content}\n</div>")).toEqual([
      { line: 2, message: RAW_HTML_MESSAGE },
    ]);
  });

  it("嵌套块里的问题按原始行号报告", () => {
    const source = "<div>\n{#if ok}\n  <button>go</button>\n{/if}\n</div>";
    expect(checkSvelteSource(source)).toEqual([{ line: 3, message: BUTTON_MESSAGE }]);
  });

  it("一次扫描报告多处问题", () => {
    const source = '<button>{@html x}</button>\n<a target="_blank">x</a>';
    expect(checkSvelteSource(source).map((finding) => finding.line)).toEqual([1, 1, 2]);
  });
});
