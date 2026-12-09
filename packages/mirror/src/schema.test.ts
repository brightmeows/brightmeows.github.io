import { describe, expect, it } from "vitest";

import { field, objectSpec } from "./schema.js";

/** 引擎语义测试：原语、可空与可选的区分、对象形状与失败传播。 */

const valueOf = <T>(
  spec: { parse: (v: unknown) => { ok: boolean; value?: T } },
  input: unknown
): T | "FAIL" => {
  const result = spec.parse(input);
  return result.ok ? (result.value as T) : "FAIL";
};

describe("field 原语", () => {
  it("string：非字符串失败", () => {
    expect(valueOf(field.string(), "x")).toBe("x");
    expect(valueOf(field.string(), 1)).toBe("FAIL");
    expect(valueOf(field.string(), null)).toBe("FAIL");
    expect(valueOf(field.string(), undefined)).toBe("FAIL");
  });

  it("number 与 boolean 同规", () => {
    expect(valueOf(field.number(), 0)).toBe(0);
    expect(valueOf(field.number(), "0")).toBe("FAIL");
    expect(valueOf(field.boolean(), false)).toBe(false);
    expect(valueOf(field.boolean(), 1)).toBe("FAIL");
  });

  it("literal：封闭词表外的值失败", () => {
    const spec = field.literal("done", "failed");
    expect(valueOf(spec, "done")).toBe("done");
    expect(valueOf(spec, "other")).toBe("FAIL");
    expect(valueOf(spec, null)).toBe("FAIL");
  });

  it("nullable：显式 null 合法；optional：键缺失合法、null 不合法", () => {
    expect(valueOf(field.nullable(field.string()), null)).toBeNull();
    expect(valueOf(field.nullable(field.string()), "x")).toBe("x");
    expect(valueOf(field.optional(field.string()), undefined)).toBeUndefined();
    expect(valueOf(field.optional(field.string()), null)).toBe("FAIL");
    expect(valueOf(field.optional(field.string()), "x")).toBe("x");
  });

  it("array：任一元素失败整体失败", () => {
    expect(valueOf(field.array(field.string()), ["a"])).toEqual(["a"]);
    expect(valueOf(field.array(field.string()), ["a", 1])).toBe("FAIL");
    expect(valueOf(field.array(field.string()), "no")).toBe("FAIL");
  });

  it("record：接受对象、拒绝数组与标量", () => {
    expect(valueOf(field.record(), { a: 1 })).toEqual({ a: 1 });
    expect(valueOf(field.record(), [1])).toBe("FAIL");
    expect(valueOf(field.record(), "x")).toBe("FAIL");
  });
});

describe("objectSpec", () => {
  const spec = objectSpec({
    name: field.string(),
    count: field.number(),
    note: field.optional(field.string()),
    message: field.nullable(field.string()),
  });

  it("全字段在场时逐字段取出", () => {
    const parsed = spec.parse({ name: "x", count: 1, note: "n", message: null });
    expect(parsed.ok).toBe(true);
    expect(parsed.ok && parsed.value).toEqual({ name: "x", count: 1, note: "n", message: null });
  });

  it("可选键缺失时不产键", () => {
    const parsed = spec.parse({ name: "x", count: 1, message: null });
    expect(parsed.ok).toBe(true);
    expect(parsed.ok && parsed.value).toEqual({ name: "x", count: 1, message: null });
    expect(parsed.ok && Object.hasOwn(parsed.value, "note")).toBe(false);
  });

  it("任一字段失败整体失败", () => {
    expect(spec.parse({ name: "x", count: "1", message: null }).ok).toBe(false);
    expect(spec.parse({ name: "x", count: 1, note: 9, message: null }).ok).toBe(false);
    expect(spec.parse(null).ok).toBe(false);
    expect(spec.parse("x").ok).toBe(false);
    expect(spec.parse([1]).ok).toBe(false);
  });
});
