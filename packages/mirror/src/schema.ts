/**
 * 契约规格引擎：字段规格携带产出类型，wire 类型从规格派生（Output），
 * 运行时校验即规格的 parse。形状不符整体失败——响应由 Worker 与站点
 * 原子同发（部署含静态资产），字段级兜底没有存在理由；调用方按非法
 * 响应走错误路径。零依赖、可擦除语法，与镜像内核同规。
 *
 * 键级可选性由规格推导：`field.optional` 产出 `T | undefined`，object 的
 * Shape 把含 undefined 的键映射为可选键（exactOptionalPropertyTypes 下与
 * 手写 `key?: T` 同构）。运行时缺失的可选键按缺失构建（不写显式
 * undefined）。可空（nullable）与可选（optional）是两个概念：前者是
 * "字段在场、值为 null"（协议显式空），后者是"键不在场"；失败用独立的
 * Fail 结果表达，不与任何合法值共用哨兵。
 */

/** 校验结果：失败与合法值（含 null/undefined）严格分离。 */
export type ParseResult<T> = { readonly ok: true; readonly value: T } | { readonly ok: false };

/** 校验失败的结果常量。 */
const FAIL: ParseResult<never> = { ok: false };

/** 校验成功的结果构造。 */
function ok<T>(value: T): ParseResult<T> {
  return { ok: true, value };
}

// ---------------------------------------------------------------------------
// 规格原语
// ---------------------------------------------------------------------------

/** 字段规格：从未知值校验并取出；形状不符失败。 */
export interface FieldSpec<out T> {
  readonly parse: (value: unknown) => ParseResult<T>;
}

/** 必填字符串。 */
export function stringSpec(): FieldSpec<string> {
  return { parse: (value) => (typeof value === "string" ? ok(value) : FAIL) };
}

/** 必填数值。 */
export function numberSpec(): FieldSpec<number> {
  return { parse: (value) => (typeof value === "number" ? ok(value) : FAIL) };
}

/** 必填布尔。 */
export function booleanSpec(): FieldSpec<boolean> {
  return { parse: (value) => (typeof value === "boolean" ? ok(value) : FAIL) };
}

/** 字符串字面量联合（状态、角色等封闭词表）。 */
export function literalSpec<L extends string>(...values: readonly L[]): FieldSpec<L> {
  const known = new Set<string>(values);
  return {
    parse: (value) => {
      // 词表 Set.has 不构成类型守卫，命中即按词表元素收窄
      // oxlint-disable-next-line no-unsafe-type-assertion
      return typeof value === "string" && known.has(value) ? ok(value as L) : FAIL;
    },
  };
}

/** 内层规格的可空形：显式 null 是合法值（区别于 optional 的键缺失）。 */
export function nullableSpec<T>(inner: FieldSpec<T>): FieldSpec<T | null> {
  return {
    parse: (value) => {
      if (value === null) return ok(null);
      const parsed = inner.parse(value);
      return parsed.ok ? ok(parsed.value) : FAIL;
    },
  };
}

/** 可选形：键缺失合法；键在场但形状不符仍然失败。 */
export function optionalSpec<T>(inner: FieldSpec<T>): FieldSpec<T | undefined> {
  return {
    parse: (value) => {
      if (value === undefined) return ok(undefined);
      const parsed = inner.parse(value);
      return parsed.ok ? ok(parsed.value) : FAIL;
    },
  };
}

/** 数组形：任一元素形状不符整体失败。 */
export function arraySpec<T>(inner: FieldSpec<T>): FieldSpec<T[]> {
  return {
    parse: (value) => {
      if (!Array.isArray(value)) return FAIL;
      const out: T[] = [];
      for (const item of value) {
        const parsed = inner.parse(item);
        if (!parsed.ok) return FAIL;
        out.push(parsed.value);
      }
      return ok(out);
    },
  };
}

/** 记录形：任意键的 plain object（载荷透传场景）。 */
export function recordSpec(): FieldSpec<Record<string, unknown>> {
  return {
    parse: (value) => (isRecord(value) ? ok(value) : FAIL),
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

// ---------------------------------------------------------------------------
// 字段构造器入口
// ---------------------------------------------------------------------------

export const field = {
  string: stringSpec,
  number: numberSpec,
  boolean: booleanSpec,
  literal: literalSpec,
  nullable: nullableSpec,
  optional: optionalSpec,
  array: arraySpec,
  record: recordSpec,
};

// ---------------------------------------------------------------------------
// 对象形状与类型派生
// ---------------------------------------------------------------------------

/** 由规格取出产出类型。 */
export type Output<S> = S extends FieldSpec<infer T> ? T : never;

/** 值含 undefined 的键视为可选键（exactOptionalPropertyTypes 同构）。 */
type OptionalKeys<S> = {
  [K in keyof S]: undefined extends Output<S[K]> ? K : never;
}[keyof S];

type ObjectShape<S> = {
  [K in Exclude<keyof S, OptionalKeys<S>>]: Output<S[K]>;
} & {
  [K in OptionalKeys<S>]?: Output<S[K]>;
};

/** 对象形状规格：逐字段校验；任一字段失败整体失败。可选键缺失不产键。 */
export function objectSpec<S extends Record<string, FieldSpec<unknown>>>(
  fields: S
): FieldSpec<ObjectShape<S>> {
  return {
    parse: (value) => {
      if (!isRecord(value)) return FAIL;
      const entries: [string, unknown][] = [];
      for (const [key, spec] of Object.entries(fields)) {
        const parsed = spec.parse(value[key]);
        if (!parsed.ok) return FAIL;
        if (parsed.value !== undefined) entries.push([key, parsed.value]);
      }
      // entries 已逐字段校验并按规格键名构建，派生形状 fromEntries 无法表达
      // oxlint-disable-next-line no-unsafe-type-assertion
      return ok(Object.fromEntries(entries) as ObjectShape<S>);
    },
  };
}
