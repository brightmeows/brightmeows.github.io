/**
 * config-drift 比对脚本族的共享件：配置字段读取 helper 与 Cloudflare 只读
 * 客户端。规则模块（cache-rules/redirect-rules）只保留各自的配置解析、表达式
 * 构造与差异判定；线上读取经这里的 cfGet/resolveZoneId/fetchRulesetEntry。
 * 全部只读，不提供任何写入口。
 */

import * as v from "valibot";

import { isRecord } from "./guards.ts";

// ---- 配置字段读取 ----

/** 对象字段按字符串读取；非字符串返回 undefined。 */
export function readString(record: Record<string, unknown>, key: string): string | undefined {
  const value = record[key];
  return typeof value === "string" ? value : undefined;
}

/** 对象字段按布尔读取；非布尔返回 undefined。 */
export function readBoolean(record: Record<string, unknown>, key: string): boolean | undefined {
  const value = record[key];
  return typeof value === "boolean" ? value : undefined;
}

/** 对象字段按数值读取；非数值返回 undefined。 */
export function readNumber(record: Record<string, unknown>, key: string): number | undefined {
  const value = record[key];
  return typeof value === "number" ? value : undefined;
}

/** 配置字段必须是非空字符串；否则抛错，where 描述出错位置。 */
export function requireString(value: unknown, where: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`${where} 必须是非空字符串`);
  }
  return value;
}

/** 配置字段必须是布尔值；否则抛错。 */
export function requireBoolean(value: unknown, where: string): boolean {
  if (typeof value !== "boolean") {
    throw new Error(`${where} 必须是布尔值`);
  }
  return value;
}

/** 配置字段必须是主机名（小写字母、数字、点、连字符）；否则抛错。 */
export function requireHost(value: unknown, where: string): string {
  const raw = requireString(value, where);
  if (!/^[a-z0-9.-]+$/u.test(raw)) {
    throw new Error(`${where} 不是合法主机名：${raw}`);
  }
  return raw;
}

// ---- Cloudflare 只读客户端 ----

const API_BASE = "https://api.cloudflare.com/client/v4";

/** Cloudflare API 响应封套的形状（只取比对用到的字段）。 */
const CloudflareResponseSchema = v.object({
  result: v.optional(v.unknown()),
  success: v.optional(v.boolean()),
  errors: v.optional(v.unknown()),
});

/** 读取凭据环境变量；缺失按失败抛错，刻意不静默跳过。 */
export function requireEnv(name: string, purpose: string): string {
  const value = process.env[name];
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`缺少环境变量 ${name}（${purpose}需要它，刻意不静默跳过）`);
  }
  return value;
}

/** Cloudflare API GET；404 返回 null，其余非 2xx 或 success=false 抛错。 */
export async function cfGet(token: string, apiPath: string): Promise<unknown> {
  const res = await fetch(`${API_BASE}${apiPath}`, {
    headers: { authorization: `Bearer ${token}` },
  });
  if (res.status === 404) {
    return null;
  }
  if (!res.ok) {
    throw new Error(`Cloudflare API ${apiPath} 失败：${res.status}`);
  }
  const body = v.parse(CloudflareResponseSchema, await res.json());
  if (body.success === false) {
    throw new Error(`Cloudflare API ${apiPath} 返回失败：${JSON.stringify(body.errors ?? [])}`);
  }
  return body.result;
}

/** 按 zone 名查 zone id；找不到或令牌缺 Zone Read 权限时抛错。 */
export async function resolveZoneId(token: string, zoneName: string): Promise<string> {
  const result = await cfGet(token, `/zones?name=${encodeURIComponent(zoneName)}&per_page=50`);
  if (!Array.isArray(result)) {
    throw new Error(`读取 zone ${zoneName} 失败：结果不是数组`);
  }
  const zones: unknown[] = result;
  const zone = zones.find((item) => isRecord(item) && item.name === zoneName);
  if (!isRecord(zone) || typeof zone.id !== "string") {
    throw new Error(`找不到 zone ${zoneName}，或令牌没有 Zone Read 权限`);
  }
  return zone.id;
}

/** 读取一个 ruleset phase 的 entrypoint 规则集；phase 形如 http_request_cache_settings。 */
export async function fetchRulesetEntry(
  token: string,
  zoneId: string,
  phase: string
): Promise<unknown> {
  return cfGet(token, `/zones/${zoneId}/rulesets/phases/${phase}/entrypoint`);
}
