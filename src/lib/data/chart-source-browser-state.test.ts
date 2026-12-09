import { describe, expect, it } from "vitest";

import type { ChartSource } from "./api/bms-sources.js";
import { filterSources, parseSourceKey, sourceKeyOf } from "./chart-source-browser-state";

const mirror: ChartSource = { kind: "mirror", id: "a-table", label: "Mirror A" };
const shared: ChartSource = { kind: "shared", id: "b-table", label: "Shared B" };
const sources = [mirror, shared];

describe("parseSourceKey", () => {
  it("解析 kind:id；id 内的冒号归回 id", () => {
    expect(parseSourceKey("mirror:a-table")).toEqual({ kind: "mirror", id: "a-table" });
    expect(parseSourceKey("shared:we:ird")).toEqual({ kind: "shared", id: "we:ird" });
  });

  it("空串与残缺键返回 null", () => {
    expect(parseSourceKey("")).toBeNull();
    expect(parseSourceKey("mirror:")).toBeNull();
    expect(parseSourceKey(":id")).toBeNull();
  });
});

describe("sourceKeyOf", () => {
  it("拼出 kind:id", () => {
    expect(sourceKeyOf(mirror)).toBe("mirror:a-table");
  });
});

describe("filterSources", () => {
  it("空查询返回前 limit 个", () => {
    expect(filterSources(sources, "", 1)).toEqual([mirror]);
    expect(filterSources(sources, "  ")).toEqual(sources);
  });

  it("标签 NFKC 归一小写包含匹配", () => {
    expect(filterSources(sources, "shared")).toEqual([shared]);
    expect(filterSources(sources, "ＭＩＲＲＯＲ Ａ")).toEqual([mirror]);
    expect(filterSources(sources, "zzz")).toEqual([]);
  });

  it("命中超过 limit 时截断", () => {
    const many: ChartSource[] = Array.from({ length: 5 }, (_, i) => ({
      kind: "mirror",
      id: `t${i}`,
      label: `Table ${i}`,
    }));
    expect(filterSources(many, "table", 3)).toHaveLength(3);
  });
});
