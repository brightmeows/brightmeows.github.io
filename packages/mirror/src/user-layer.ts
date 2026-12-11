/**
 * 用户层的零依赖函数：记录类型、条目解析与序列化、站点清单合并。
 *
 * 用户层承载站长与访客对镜像表集合的编辑意图（添加、删除、禁用、替换、
 * 授权、元数据覆盖），自 2026-09 起存于 D1（表结构见 worker/schema.ts，
 * 读写见 worker/store.ts）。与管线产出的原始清单在读取侧合并——这是
 * “用户添加的表立刻可见”与“删除由黑名单排除”的实现基础。站点、Worker、
 * 数据管线与构建期脚本共用本模块，必须保持零依赖、可擦除语法、相对导入带
 * .ts 扩展名。
 *
 * 撤销关系（合并时的优先级）：禁用与删除黑名单优先于添加；替换规则在集合
 * 确定后应用；元数据覆盖最后应用；授权标记按 URL 或目录名匹配。
 */

import { isRecord, type MirrorTableItem } from "./types.ts";

/** 每账号每日增删操作上限。 */
export const DAILY_OPERATION_LIMIT = 10;

/**
 * 回收站保留天数：删除满该天数后由管线清理（update-tables 工作流的
 * `rclone delete --min-age 720h`），自助恢复窗口与此一致。改这里要同步工作流。
 */
export const TRASH_RETENTION_DAYS = 30;

/** 操作者角色：站长操作与访客操作同层存储，用角色区分来源。 */
export type UserRole = "admin" | "user";

/** 添加请求的状态机取值。 */
export type FetchState = "pending" | "fetching" | "done" | "failed";

/** 添加索引条目：提交即写入，抓取结果另存 `fetched/<id>`。 */
export interface AddedEntry {
  /** 请求 id，关联抓取结果与状态对象。 */
  id: string;
  /** 表源 URL（已规范化）。 */
  url: string;
  /** GitHub 登录名。 */
  author: string;
  role: UserRole;
  /** ISO 时间戳。 */
  added_at: string;
}

/** 单表抓取结果：抓取成功后才存在，是清单纳入的依据。 */
export interface FetchedEntry {
  id: string;
  url: string;
  dir_name: string;
  name: string;
  symbol?: string | undefined;
  fetched_at: string;
}

/** 删除黑名单条目：删除动作的持久记录，防止管线下一轮复活。 */
export interface RemovedEntry {
  url: string;
  dir_name: string;
  author: string;
  role: UserRole;
  removed_at: string;
  /** 回收站对象前缀，供自助恢复时定位。 */
  trash_prefix: string;
}

/** 站长禁用条目：用户不可添加、清单不导出。 */
export interface DisabledEntry {
  url: string;
  dir_name?: string | undefined;
  author: string;
  disabled_at: string;
  note?: string | undefined;
}

/** 替换规则：把旧 URL 的表指向新 URL。 */
export interface ReplaceRuleEntry {
  from: string;
  to: string;
  author: string;
  updated_at: string;
}

/** 授权（删除保护）条目。 */
export interface AuthorizedEntry {
  url: string;
  dir_name?: string | undefined;
  author: string;
  authorized_at: string;
}

/** 元数据覆盖：只覆盖提供的非空字段。 */
export interface MetaOverride {
  url: string;
  name?: string | undefined;
  symbol?: string | undefined;
  tag1?: string | undefined;
  tag2?: string | undefined;
  tag_order?: string | undefined;
  updated_at: string;
}

/** 添加请求状态。 */
export interface StatusEntry {
  id: string;
  url: string;
  state: FetchState;
  message?: string | undefined;
  updated_at: string;
}

/**
 * 审计动作清单：单一来源，`AuditEntry["action"]` 由它派生。新增动作先进
 * 这里再写写入侧，读取侧（mirror/api 窄化与 worker store 解析）共用同一份，
 * 手抄清单漏项即类型错误（recheck 曾在两份手抄清单同时缺席，审计行写入
 * 成功却在所有读取路径静默丢失）。
 */
export const AUDIT_ACTIONS = [
  "add",
  "remove",
  "restore",
  "authorize",
  "deauthorize",
  "disable",
  "enable",
  "replace",
  "meta",
  "recheck",
  "migrate",
  "shared_create",
  "shared_save",
  "shared_rename",
  "shared_remove",
  "shared_restore",
] as const;

/** 审计记录。 */
export interface AuditEntry {
  at: string;
  actor: string;
  role: UserRole;
  action: (typeof AUDIT_ACTIONS)[number];
  url?: string | undefined;
  dir_name?: string | undefined;
  detail?: string | undefined;
  /** 折叠计数：保存类审计同表同日只留一行，次数累加在此（首行默认 1）。 */
  count?: number | undefined;
}

/** 合并输入的用户层聚合。 */
export interface UserLayer {
  added: readonly AddedEntry[];
  fetched: readonly FetchedEntry[];
  removed: readonly RemovedEntry[];
  disabled: readonly DisabledEntry[];
  replace: readonly ReplaceRuleEntry[];
  authorized: readonly AuthorizedEntry[];
  meta: readonly MetaOverride[];
}

/**
 * 用户层匹配键：`normalizeTableUrl` 后去掉尾部斜杠。同一表源的不同尾斜杠变体
 * （`https://host/table` 与 `https://host/table/`）得到同一个键——禁用、删除
 * 黑名单、添加准入与替换规则的宽松匹配统一以此为口径。
 */
export function tableUrlKey(raw: string): string {
  return normalizeTableUrl(raw).replace(/\/+$/u, "");
}

/** 非空目录名集合（trim 后入集）：清单条目的目录名兜底匹配用。 */
export function dirNameSet(values: Iterable<string | undefined>): ReadonlySet<string> {
  const set = new Set<string>();
  for (const value of values) {
    if (value === undefined) continue;
    const dirName = value.trim();
    if (dirName !== "") set.add(dirName);
  }
  return set;
}

/** 用户层撤销索引：禁用与删除黑名单的宽松 URL 键与目录名集合，构建一次后 O(1) 查询。 */
export interface RevocationIndex {
  disabledUrls: ReadonlySet<string>;
  removedUrls: ReadonlySet<string>;
  removedDirs: ReadonlySet<string>;
}

/** 构建撤销索引：合并器与添加准入共用同一套匹配口径。 */
export function buildRevocationIndex(user: UserLayer): RevocationIndex {
  return {
    disabledUrls: new Set(user.disabled.map((entry) => tableUrlKey(entry.url))),
    removedUrls: new Set(user.removed.map((entry) => tableUrlKey(entry.url))),
    removedDirs: dirNameSet(user.removed.map((entry) => entry.dir_name)),
  };
}

/** 空用户层：对象缺失或读取失败时的安全缺省。 */
export function emptyUserLayer(): UserLayer {
  return {
    added: [],
    fetched: [],
    removed: [],
    disabled: [],
    replace: [],
    authorized: [],
    meta: [],
  };
}

/** 合并统计，供 Worker 日志与测试断言。 */
export interface MergeStats {
  added: number;
  removed: number;
  disabled: number;
  replaced: number;
  protected: number;
}

/** 合并结果。 */
export interface MergeTableListResult {
  list: MirrorTableItem[];
  stats: MergeStats;
}

/**
 * 规范化表 URL：能解析时取 `URL.href`，否则去除首尾空白后原样返回。
 * 用户层匹配键见 `tableUrlKey`（规范化再加尾斜杠折叠）。
 */
export function normalizeTableUrl(raw: string): string {
  const text = raw.trim();
  try {
    return new URL(text).href;
  } catch {
    return text;
  }
}

function findItemByDirName(
  items: ReadonlyMap<string, MirrorTableItem>,
  dirName: string
): MirrorTableItem | undefined {
  for (const item of items.values()) {
    if (item.dir_name === dirName) return item;
  }
  return undefined;
}

/** 把元数据覆盖应用到条目：空字符串视为“不覆盖”。 */
export function applyMetaOverride(item: MirrorTableItem, override: MetaOverride): MirrorTableItem {
  const next: MirrorTableItem = { ...item };
  if (override.name !== undefined && override.name !== "") next.name = override.name;
  if (override.symbol !== undefined && override.symbol !== "") next.symbol = override.symbol;
  if (override.tag1 !== undefined) next.tag1 = override.tag1;
  if (override.tag2 !== undefined) next.tag2 = override.tag2;
  if (override.tag_order !== undefined) next.tag_order = override.tag_order;
  return next;
}

/**
 * 把用户层合并进管线清单，得到站点消费的合成清单。
 *
 * 处理顺序：基线去重 → 删除黑名单与禁用移除 → 添加纳入（需抓取结果）→
 * 替换规则 → 元数据覆盖 → 授权标记。URL 匹配统一走 `tableUrlKey` 宽松键
 * （忽略尾斜杠），与添加准入（Worker handleAdd）和抓取侧合并器
 * （管线 mergeActiveSet）同一口径。输出保持基线顺序，新添加的表追加在末尾。
 */
export function mergeTableList(
  base: readonly MirrorTableItem[],
  user: UserLayer
): MergeTableListResult {
  const items = new Map<string, MirrorTableItem>();
  for (const item of base) {
    const key = tableUrlKey(item.url);
    if (!items.has(key)) {
      items.set(key, { ...item });
    }
  }

  const stats: MergeStats = { added: 0, removed: 0, disabled: 0, replaced: 0, protected: 0 };

  const revoked = buildRevocationIndex(user);

  for (const [key, item] of items) {
    if (revoked.disabledUrls.has(key)) {
      items.delete(key);
      stats.disabled += 1;
      continue;
    }
    const dirName = item.dir_name ?? "";
    if (revoked.removedUrls.has(key) || (dirName !== "" && revoked.removedDirs.has(dirName))) {
      items.delete(key);
      stats.removed += 1;
    }
  }

  const fetchedById = new Map(user.fetched.map((entry) => [entry.id, entry]));
  for (const entry of user.added) {
    const key = tableUrlKey(entry.url);
    if (items.has(key) || revoked.disabledUrls.has(key) || revoked.removedUrls.has(key)) {
      continue;
    }
    const fetched = fetchedById.get(entry.id);
    if (fetched === undefined) {
      continue;
    }
    const dirName = fetched.dir_name.trim();
    if (dirName === "" || revoked.removedDirs.has(dirName)) {
      continue;
    }
    if (findItemByDirName(items, dirName) !== undefined) {
      continue;
    }
    items.set(key, {
      name: fetched.name,
      symbol: fetched.symbol ?? "",
      url: entry.url,
      dir_name: dirName,
    });
    stats.added += 1;
  }

  for (const rule of user.replace) {
    const fromKey = tableUrlKey(rule.from);
    const toKey = tableUrlKey(rule.to);
    const item = items.get(fromKey);
    if (item === undefined || fromKey === toKey) {
      continue;
    }
    items.delete(fromKey);
    items.set(toKey, { ...item, url: rule.to });
    stats.replaced += 1;
  }

  for (const override of user.meta) {
    const key = tableUrlKey(override.url);
    const item = items.get(key);
    if (item === undefined) {
      continue;
    }
    items.set(key, applyMetaOverride(item, override));
  }

  const protectedKeys = new Set(user.authorized.map((entry) => tableUrlKey(entry.url)));
  const protectedDirs = dirNameSet(user.authorized.map((entry) => entry.dir_name));
  for (const [key, item] of items) {
    const dirName = item.dir_name ?? "";
    if (protectedKeys.has(key) || (dirName !== "" && protectedDirs.has(dirName))) {
      items.set(key, { ...item, protected: true });
      stats.protected += 1;
    }
  }

  return { list: [...items.values()], stats };
}

function asRecord(value: unknown, context: string): Record<string, unknown> {
  if (!isRecord(value)) {
    throw new TypeError(`${context} 应为对象`);
  }
  return value;
}

function requiredString(record: Record<string, unknown>, key: string, context: string): string {
  const value = record[key];
  if (typeof value !== "string") {
    throw new TypeError(`${context}.${key} 应为字符串`);
  }
  return value;
}

function optionalString(
  record: Record<string, unknown>,
  key: string,
  context: string
): string | undefined {
  const value = record[key];
  if (value === undefined) return undefined;
  if (typeof value !== "string") {
    throw new TypeError(`${context}.${key} 应为字符串`);
  }
  return value;
}

function optionalNonEmptyString(
  record: Record<string, unknown>,
  key: string,
  context: string
): string | undefined {
  const value = optionalString(record, key, context);
  return value === "" ? undefined : value;
}

function parseRole(record: Record<string, unknown>, context: string): UserRole {
  const value = record.role;
  if (value !== "admin" && value !== "user") {
    throw new TypeError(`${context}.role 应为 admin 或 user`);
  }
  return value;
}

/** 窄化添加记录行：字段缺失或类型不符即抛 TypeError，context 用于定位。 */
export function parseAddedEntry(value: unknown, context: string): AddedEntry {
  const record = asRecord(value, context);
  return {
    id: requiredString(record, "id", context),
    url: requiredString(record, "url", context),
    author: requiredString(record, "author", context),
    role: parseRole(record, context),
    added_at: requiredString(record, "added_at", context),
  };
}

/** 窄化抓取结果行；symbol 可省略。 */
export function parseFetchedEntry(value: unknown): FetchedEntry {
  const record = asRecord(value, "fetched");
  const symbol = optionalString(record, "symbol", "fetched");
  return {
    id: requiredString(record, "id", "fetched"),
    url: requiredString(record, "url", "fetched"),
    dir_name: requiredString(record, "dir_name", "fetched"),
    name: requiredString(record, "name", "fetched"),
    ...(symbol === undefined ? {} : { symbol }),
    fetched_at: requiredString(record, "fetched_at", "fetched"),
  };
}

/** 窄化删除黑名单行；trash_prefix 是回收站对象前缀，恢复要用。 */
export function parseRemovedEntry(value: unknown, context: string): RemovedEntry {
  const record = asRecord(value, context);
  return {
    url: requiredString(record, "url", context),
    dir_name: requiredString(record, "dir_name", context),
    author: requiredString(record, "author", context),
    role: parseRole(record, context),
    removed_at: requiredString(record, "removed_at", context),
    trash_prefix: requiredString(record, "trash_prefix", context),
  };
}

/** 窄化禁用行；目录名与禁用原因可省略。 */
export function parseDisabledEntry(value: unknown, context: string): DisabledEntry {
  const record = asRecord(value, context);
  const dirName = optionalNonEmptyString(record, "dir_name", context);
  const note = optionalNonEmptyString(record, "note", context);
  return {
    url: requiredString(record, "url", context),
    ...(dirName === undefined ? {} : { dir_name: dirName }),
    author: requiredString(record, "author", context),
    disabled_at: requiredString(record, "disabled_at", context),
    ...(note === undefined ? {} : { note }),
  };
}

/** 窄化替换规则行。 */
export function parseReplaceEntry(value: unknown, context: string): ReplaceRuleEntry {
  const record = asRecord(value, context);
  return {
    from: requiredString(record, "from", context),
    to: requiredString(record, "to", context),
    author: requiredString(record, "author", context),
    updated_at: requiredString(record, "updated_at", context),
  };
}

/** 窄化授权行；目录名可省略。 */
export function parseAuthorizedEntry(value: unknown, context: string): AuthorizedEntry {
  const record = asRecord(value, context);
  const dirName = optionalNonEmptyString(record, "dir_name", context);
  return {
    url: requiredString(record, "url", context),
    ...(dirName === undefined ? {} : { dir_name: dirName }),
    author: requiredString(record, "author", context),
    authorized_at: requiredString(record, "authorized_at", context),
  };
}

/** 窄化元数据覆盖行：只收非空字段，空值字段不进结果。 */
export function parseMetaEntry(value: unknown, context: string): MetaOverride {
  const record = asRecord(value, context);
  const url = requiredString(record, "url", context);
  const updatedAt = requiredString(record, "updated_at", context);
  const result: MetaOverride = { url, updated_at: updatedAt };
  const name = optionalNonEmptyString(record, "name", context);
  const symbol = optionalNonEmptyString(record, "symbol", context);
  const tag1 = optionalNonEmptyString(record, "tag1", context);
  const tag2 = optionalNonEmptyString(record, "tag2", context);
  const tagOrder = optionalNonEmptyString(record, "tag_order", context);
  if (name !== undefined) result.name = name;
  if (symbol !== undefined) result.symbol = symbol;
  if (tag1 !== undefined) result.tag1 = tag1;
  if (tag2 !== undefined) result.tag2 = tag2;
  if (tagOrder !== undefined) result.tag_order = tagOrder;
  return result;
}

/** 序列化单对象记录：2 空格缩进加尾换行。 */
export function serializeUserRecord(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

/** UTC 日期戳（`YYYY-MM-DD`），限次计数按 UTC 日划分。 */
export function utcDateStamp(now: Date): string {
  return now.toISOString().slice(0, 10);
}

/** 由已消耗次数换算当日剩余可操作次数；负数钳到 0。 */
export function remainingOperations(count: number, limit: number = DAILY_OPERATION_LIMIT): number {
  return Math.max(0, limit - count);
}
