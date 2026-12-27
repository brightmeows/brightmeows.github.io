import { applyEntryFields } from "@brightmeows/mirror/shared";
import type { SharedStrictWarning } from "@brightmeows/mirror/shared-strict";

import { sortLevelValues } from "./table.ts";

/**
 * 难度表编辑器的纯函数层：条目筛选与批量操作、字段编辑提交、导出合并包、
 * 草稿键与冲突判定。组件状态与 IndexedDB 读写不在此处，保持可单测。
 */

/** 条目编辑表覆盖的核心字段（与 bms-table 规范的核心集对齐）。 */
export const CORE_ENTRY_FIELDS = [
  "level",
  "title",
  "artist",
  "md5",
  "sha256",
  "url",
  "url_diff",
  "name_diff",
  "url_pack",
  "name_pack",
  "comment",
  "org_md5",
  "mode",
] as const;

export type CoreEntryField = (typeof CORE_ENTRY_FIELDS)[number];

const CORE_FIELD_SET: ReadonlySet<string> = new Set(CORE_ENTRY_FIELDS);

/** 把 JSON 值渲染为可编辑的 JSON 文本（字符串带引号；undefined 与 null 渲染为空串）。 */
export function valueToText(value: unknown): string {
  if (value === undefined || value === null) return "";
  return JSON.stringify(value);
}

/** 头部核心字段的未知值转文本：字符串原样，空缺转空串，其余 String 化。 */
function headerFieldText(value: unknown): string {
  if (typeof value === "string") return value;
  if (value === undefined || value === null) return "";
  // 头部核心字段实测均为字符串；对象值保持原组件内 str 的默认串化行为（行为冻结迁移）
  // eslint-disable-next-line typescript/no-base-to-string
  return String(value);
}

/** 头部可编辑核心子集（name、symbol、tag、mode）。 */
export interface EditorHeaderCore {
  name: string;
  symbol: string;
  tag: string;
  mode: string;
}

/**
 * 拆分头部：可编辑核心子集之外的字段原样保留在 extra（data_url、level_ref
 * 等；course 单独经 parseCourse 编辑，不属于 extra）。
 */
export function splitEditorHeader(header: Record<string, unknown>): {
  core: EditorHeaderCore;
  extra: Record<string, unknown>;
} {
  const extra = { ...header };
  for (const key of ["name", "symbol", "tag", "mode", "level_order", "course"]) delete extra[key];
  return {
    core: {
      name: headerFieldText(header.name),
      symbol: headerFieldText(header.symbol),
      tag: headerFieldText(header.tag),
      mode: headerFieldText(header.mode),
    },
    extra,
  };
}

/**
 * 从编辑态合成完整头部：核心字段 trim 后写回（tag 与 mode 空串即删除），
 * level_order 空列表删除，course 为 undefined 删除，extra 原样并入。
 */
export function buildEditorHeader(
  core: EditorHeaderCore,
  levels: readonly string[],
  course: unknown,
  extra: Record<string, unknown>
): Record<string, unknown> {
  const header = { ...extra };
  header.name = core.name.trim();
  header.symbol = core.symbol.trim();
  const trimmedTag = core.tag.trim();
  if (trimmedTag !== "") header.tag = trimmedTag;
  else delete header.tag;
  const trimmedMode = core.mode.trim();
  if (trimmedMode !== "") header.mode = trimmedMode;
  else delete header.mode;
  if (levels.length > 0) header.level_order = [...levels];
  else delete header.level_order;
  if (course !== undefined) header.course = course;
  else delete header.course;
  return header;
}

/** 把未知值安全转为展示文本：字符串原样，其余经 JSON 文本（对象不退化为 [object Object]）。 */
function textOf(value: unknown): string {
  return typeof value === "string" ? value : valueToText(value);
}

/** 条目编辑：核心字段的值文本（空串表示清除该键）。 */
export function coreFieldTexts(entry: Record<string, unknown>): Record<CoreEntryField, string> {
  return {
    level: textOf(entry.level),
    title: textOf(entry.title),
    artist: textOf(entry.artist),
    md5: textOf(entry.md5),
    sha256: textOf(entry.sha256),
    url: textOf(entry.url),
    url_diff: textOf(entry.url_diff),
    name_diff: textOf(entry.name_diff),
    url_pack: textOf(entry.url_pack),
    name_pack: textOf(entry.name_pack),
    comment: textOf(entry.comment),
    org_md5: textOf(entry.org_md5),
    mode: textOf(entry.mode),
  } satisfies Record<CoreEntryField, string>;
}

/** 条目的非核心字段（自定义字段）编辑行；值为 JSON 文本。 */
export interface CustomFieldRow {
  key: string;
  valueText: string;
}

/** 条目的非核心字段按插入顺序列出；未定义的字段跳过。 */
export function customFieldRows(entry: Record<string, unknown>): CustomFieldRow[] {
  const rows: CustomFieldRow[] = [];
  for (const [key, value] of Object.entries(entry)) {
    if (CORE_FIELD_SET.has(key) || value === undefined) continue;
    rows.push({ key, valueText: valueToText(value) });
  }
  return rows;
}

/**
 * 已填哈希是否为对应定长的十六进制（md5 为 32 位、sha256 为 64 位，大小写不敏感）。
 * 空串不算格式错误，身份校验（至少填一）由调用方负责。
 */
export function hashFormatOk(field: "md5" | "sha256", value: string): boolean {
  const text = value.trim();
  if (text === "") return true;
  return field === "md5" ? /^[0-9a-f]{32}$/i.test(text) : /^[0-9a-f]{64}$/i.test(text);
}

/** 哈希输入规范化：去首尾空白并转小写（大小写不敏感，统一小写入库）。 */
export function normalizeHash(value: string): string {
  return value.trim().toLowerCase();
}

/** 条目编辑提交失败的稳定原因码（展示文案由组件层映射 i18n）。 */
export type EntryCommitError =
  | "identity"
  | "hash_format"
  | "custom_key_empty"
  | "custom_key_duplicate"
  | "custom_key_core"
  | "custom_value";

export interface EntryCommitInput {
  core: Record<CoreEntryField, string>;
  custom: CustomFieldRow[];
}

export type EntryCommitResult =
  | { ok: true; entry: Record<string, unknown> }
  | { ok: false; error: EntryCommitError; detail: string | undefined };

/**
 * 条目编辑提交：核心字段清空即删键；自定义字段逐行校验（键非空、不重复、
 * 不撞核心字段名，值为合法 JSON，空值表示删除该键）；未在编辑行里出现的
 * 原自定义字段删除。未知字段的类型经 JSON 文本往返，数字与对象不降级为字符串。
 */
export function commitEntryEdit(
  original: Record<string, unknown>,
  input: EntryCommitInput
): EntryCommitResult {
  const md5 = normalizeHash(input.core.md5);
  const sha256 = normalizeHash(input.core.sha256);
  if (md5 === "" && sha256 === "") {
    return { ok: false, error: "identity", detail: undefined };
  }
  if (!hashFormatOk("md5", md5)) {
    return { ok: false, error: "hash_format", detail: "md5" };
  }
  if (!hashFormatOk("sha256", sha256)) {
    return { ok: false, error: "hash_format", detail: "sha256" };
  }

  const values: Record<CoreEntryField, string> = { ...input.core, md5, sha256 };
  const fields: [string, unknown][] = [];
  for (const field of CORE_ENTRY_FIELDS) {
    const value = values[field].trim();
    fields.push([field, value === "" ? undefined : value]);
  }

  const seen = new Set<string>();
  for (const row of input.custom) {
    const key = row.key.trim();
    if (key === "") return { ok: false, error: "custom_key_empty", detail: undefined };
    if (CORE_FIELD_SET.has(key)) return { ok: false, error: "custom_key_core", detail: key };
    if (seen.has(key)) return { ok: false, error: "custom_key_duplicate", detail: key };
    seen.add(key);

    const text = row.valueText.trim();
    if (text === "") {
      fields.push([key, undefined]);
      continue;
    }
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch {
      return { ok: false, error: "custom_value", detail: key };
    }
    fields.push([key, parsed]);
  }

  for (const key of Object.keys(original)) {
    if (CORE_FIELD_SET.has(key) || seen.has(key)) continue;
    fields.push([key, undefined]);
  }

  // fromEntries 走 CreateDataPropertyOrThrow：自定义字段名可为任意用户
  // 输入（含 __proto__），裸赋值会触发 setter 丢值，这里统一安全收口。
  return { ok: true, entry: applyEntryFields(original, Object.fromEntries(fields)) };
}

/** 条目身份哈希（小写，用于判重与展示）。 */
export function entryHashes(entry: Record<string, unknown>): string[] {
  const result: string[] = [];
  for (const key of ["md5", "sha256"] as const) {
    const value = entry[key];
    if (typeof value === "string" && value.trim() !== "") result.push(value.trim().toLowerCase());
  }
  return result;
}

/** 构建条目哈希集合（小写），供判重与段位解析状态共用。 */
export function buildEntryHashSet(entries: readonly Record<string, unknown>[]): Set<string> {
  const set = new Set<string>();
  for (const entry of entries) {
    for (const key of ["md5", "sha256"] as const) {
      const value = entry[key];
      if (typeof value === "string" && value.trim() !== "") set.add(value.trim().toLowerCase());
    }
  }
  return set;
}

/** 按 md5 或 sha256 命中查找条目；空哈希不命中，大小写与首尾空白归一。 */
export function findChartByHashes(
  entries: readonly Record<string, unknown>[],
  hashes: { md5?: string | undefined; sha256?: string | undefined }
): Record<string, unknown> | null {
  const md5 = hashes.md5?.trim().toLowerCase() ?? "";
  const sha256 = hashes.sha256?.trim().toLowerCase() ?? "";
  if (md5 === "" && sha256 === "") return null;
  for (const entry of entries) {
    const entryMd5 = typeof entry.md5 === "string" ? entry.md5.trim().toLowerCase() : "";
    const entrySha256 = typeof entry.sha256 === "string" ? entry.sha256.trim().toLowerCase() : "";
    if ((md5 !== "" && entryMd5 === md5) || (sha256 !== "" && entrySha256 === sha256)) {
      return entry;
    }
  }
  return null;
}

/**
 * 从候选条目中挑出当前表没有的：任一哈希（md5/sha256，小写）命中即视为
 * 重复并跳过，批内互重同样去重，无哈希条目跳过。粘贴/上传 append、跨表
 * 整表补全、条目批量粘贴共用“跳过重复并报告”语义。
 */
export function splitNewEntries(
  current: readonly Record<string, unknown>[],
  incoming: readonly Record<string, unknown>[]
): { added: Record<string, unknown>[]; skipped: number } {
  const known = buildEntryHashSet(current);
  const added: Record<string, unknown>[] = [];
  let skipped = 0;
  for (const item of incoming) {
    const hashes = entryHashes(item);
    if (hashes.length === 0 || hashes.some((hash) => known.has(hash))) {
      skipped += 1;
      continue;
    }
    for (const hash of hashes) known.add(hash);
    added.push(item);
  }
  return { added, skipped };
}

/** 哈希展示截断：超过 16 位截断加省略号（两条 shortHash 的哈希选择链刻意保留在组件侧）。 */
export function shortenHash(hash: string): string {
  return hash.length > 16 ? `${hash.slice(0, 16)}…` : hash;
}

/** 勾选转移：单条切换（Set 进 Set 出，组件持 $state，此处只做纯转移）。 */
export function toggleSelection(selected: ReadonlySet<number>, index: number): Set<number> {
  const next = new Set(selected);
  if (next.has(index)) next.delete(index);
  else next.add(index);
  return next;
}

/** 勾选转移：按索引集整体加（add）或移除（页全选切换、全选已筛共用）。 */
export function setIndices(
  selected: ReadonlySet<number>,
  indices: readonly number[],
  add: boolean
): Set<number> {
  const next = new Set(selected);
  for (const index of indices) {
    if (add) next.add(index);
    else next.delete(index);
  }
  return next;
}

/** 条目是否未指派等级。 */
export function isUnassigned(entry: Record<string, unknown>): boolean {
  const level = entry.level;
  if (level === undefined || level === null) return true;
  return typeof level === "string" && level.trim() === "";
}

/** 统计等级未指派的条目数。 */
export function countUnassigned(entries: readonly Record<string, unknown>[]): number {
  let count = 0;
  for (const entry of entries) {
    if (isUnassigned(entry)) count += 1;
  }
  return count;
}

/** 在表内查找与候选条目哈希相同的其他条目，返回其展示标签（无冲突返回 null）。 */
export function duplicateEntryLabel(
  entries: readonly Record<string, unknown>[],
  candidate: Record<string, unknown>,
  excludeIndex: number | null
): string | null {
  const hashes = new Set(entryHashes(candidate));
  if (hashes.size === 0) return null;
  for (const [index, entry] of entries.entries()) {
    if (index === excludeIndex) continue;
    for (const hash of entryHashes(entry)) {
      if (hashes.has(hash)) return entryLabel(entry);
    }
  }
  return null;
}

/** 行内展示标签：标题优先，缺失时回退哈希。 */
export function entryLabel(entry: Record<string, unknown>): string {
  const title = typeof entry.title === "string" ? entry.title.trim() : "";
  if (title !== "") return title;
  const hash = entryHashes(entry)[0];
  return hash ?? "";
}

/**
 * 等级筛选：全部、未指派、某个具体等级，或多选等级并集（目录复选框）。
 * 用判别联合而非字符串哨兵，避免与真实等级值（如名为 all 的等级）相撞。
 */
export type LevelFilter =
  | { kind: "all" }
  | { kind: "unassigned" }
  | { kind: "level"; level: string }
  | { kind: "levels"; levels: readonly string[]; unassigned: boolean };

/** 多选筛选构造：一个都不勾（含未指派）时回到“全部”。 */
export function levelFilterFromSelection(
  levels: Iterable<string>,
  unassigned: boolean
): LevelFilter {
  const selected = [...levels];
  if (selected.length === 0 && !unassigned) return { kind: "all" };
  return { kind: "levels", levels: selected, unassigned };
}

/** 筛选下拉的选项值编码：哨兵与等级值都经唯一前缀，杜绝相撞。 */
export const LEVEL_FILTER_ALL_OPTION = "__all__";
export const LEVEL_FILTER_UNASSIGNED_OPTION = "__unassigned__";
export const LEVEL_FILTER_LEVEL_PREFIX = "level:";

/** 把等级值编码为下拉选项值。 */
export function encodeLevelFilterOption(level: string): string {
  return `${LEVEL_FILTER_LEVEL_PREFIX}${level}`;
}

/** 解析下拉选项值；非编码值按等级值兜底。 */
export function parseLevelFilterOption(value: string): LevelFilter {
  if (value === LEVEL_FILTER_ALL_OPTION) return { kind: "all" };
  if (value === LEVEL_FILTER_UNASSIGNED_OPTION) return { kind: "unassigned" };
  if (value.startsWith(LEVEL_FILTER_LEVEL_PREFIX)) {
    return { kind: "level", level: value.slice(LEVEL_FILTER_LEVEL_PREFIX.length) };
  }
  return { kind: "level", level: value };
}

export interface EntryFilterState {
  level: LevelFilter;
  query: string;
}

/** 按等级与关键词（标题、艺术家、哈希、等级，NFKC 归一后包含匹配）筛选条目下标。 */
export function filterEntryIndices(
  entries: readonly Record<string, unknown>[],
  filter: EntryFilterState
): number[] {
  const needle = filter.query.trim().normalize("NFKC").toLowerCase();
  const result: number[] = [];
  for (const [index, entry] of entries.entries()) {
    if (filter.level.kind === "unassigned") {
      if (!isUnassigned(entry)) continue;
    } else if (filter.level.kind === "level") {
      if (textOf(entry.level) !== filter.level.level) continue;
    } else if (filter.level.kind === "levels") {
      const unassigned = isUnassigned(entry);
      if (unassigned) {
        if (!filter.level.unassigned) continue;
      } else if (!filter.level.levels.includes(textOf(entry.level))) {
        continue;
      }
    }
    if (needle !== "") {
      const haystack = [
        typeof entry.title === "string" ? entry.title : "",
        typeof entry.artist === "string" ? entry.artist : "",
        typeof entry.md5 === "string" ? entry.md5 : "",
        typeof entry.sha256 === "string" ? entry.sha256 : "",
        textOf(entry.level),
      ]
        .join("\n")
        .normalize("NFKC")
        .toLowerCase();
      if (!haystack.includes(needle)) continue;
    }
    result.push(index);
  }
  return result;
}

/**
 * 条目分组的滚动锚点 id：目录子项与表格组头共用（等级值经百分号编码隔离特殊字符，
 * 未指派组用带冒号的固定 id——冒号在 encodeURIComponent 输出中必为 %3A，
 * 与字面名为 unassigned 的等级值编码结果不会相撞）。
 */
export function entryGroupAnchorId(level: string, unassigned: boolean): string {
  return unassigned ? "entry-group:unassigned" : `entry-group-${encodeURIComponent(level)}`;
}

/** 条目等级分组：组的等级值，或未指派组的标记与全部下标。 */
export interface EntryLevelGroup {
  /** 分组等级值；未指派组为空串。 */
  level: string;
  /** 是否为未指派组（恒排在最后）。 */
  unassigned: boolean;
  /** 组内条目下标（保持传入 indices 的顺序）。 */
  indices: number[];
}

/**
 * 把（已筛选的）条目下标按等级分组：组次序由 level_order 决定，未列等级与
 * level_order 缺省时按 data 首次出现顺序排列，未指派组恒在最后；空组不输出。
 * 分组只影响呈现，不改变条目的源顺序。
 */
export function groupEntryIndices(
  entries: readonly Record<string, unknown>[],
  indices: readonly number[],
  levelOrder: readonly string[]
): EntryLevelGroup[] {
  const byLevel = new Map<string, number[]>();
  const unassignedIndices: number[] = [];
  for (const index of indices) {
    const entry = entries[index];
    if (entry === undefined) continue;
    if (isUnassigned(entry)) {
      unassignedIndices.push(index);
      continue;
    }
    const level = textOf(entry.level);
    const list = byLevel.get(level);
    if (list) list.push(index);
    else byLevel.set(level, [index]);
  }

  const groups: EntryLevelGroup[] = sortLevelValues([...byLevel.keys()], levelOrder).map(
    (level) => ({ level, unassigned: false, indices: byLevel.get(level) ?? [] })
  );
  if (unassignedIndices.length > 0) {
    groups.push({ level: "", unassigned: true, indices: unassignedIndices });
  }
  return groups;
}

/** 条目分段：一个等级组在扁平稳序列里的位置。 */
export interface EntrySegment {
  /** 分组等级值；未指派组为空串。 */
  level: string;
  /** 是否为未指派组。 */
  unassigned: boolean;
  /** 组头在扁平稳序列中的位置。 */
  start: number;
  /** 组内条目数。 */
  count: number;
  /** 组内条目下标。 */
  indices: readonly number[];
}

/** 扁平稳序列里的一项：等级组头或条目行。 */
export type EntrySegmentItem =
  | {
      kind: "level";
      position: number;
      level: string;
      unassigned: boolean;
      count: number;
    }
  | {
      kind: "row";
      position: number;
      index: number;
      level: string;
      unassigned: boolean;
    };

/**
 * 把等级组展开为分段：每组一项组头加组内条目。
 * 分段位置连续，供块窗口按扁平稳序列位置切块。
 */
export function buildEntrySegments(groups: readonly EntryLevelGroup[]): EntrySegment[] {
  const segments: EntrySegment[] = [];
  let position = 0;
  for (const group of groups) {
    segments.push({
      level: group.level,
      unassigned: group.unassigned,
      start: position,
      count: group.indices.length,
      indices: group.indices,
    });
    position += 1 + group.indices.length;
  }
  return segments;
}

/** 扁平稳序列的总项数：组头加条目。 */
export function entryItemCount(segments: readonly EntrySegment[]): number {
  let total = 0;
  for (const segment of segments) total += 1 + segment.count;
  return total;
}

/**
 * 取扁平稳序列区间 [start, end) 内的项，越界自动钳制。
 * 区间可跨等级，结果保持分段顺序。
 */
export function entryItemsInRange(
  segments: readonly EntrySegment[],
  start: number,
  end: number
): EntrySegmentItem[] {
  if (!Number.isFinite(start) || !Number.isFinite(end)) return [];
  const total = entryItemCount(segments);
  const from = Math.max(0, Math.min(Math.floor(start), total));
  const to = Math.max(from, Math.min(Math.floor(end), total));
  const items: EntrySegmentItem[] = [];
  for (const segment of segments) {
    const segmentEnd = segment.start + 1 + segment.count;
    if (segmentEnd <= from) continue;
    if (segment.start >= to) break;
    if (segment.start >= from && segment.start < to) {
      items.push({
        kind: "level",
        position: segment.start,
        level: segment.level,
        unassigned: segment.unassigned,
        count: segment.count,
      });
    }
    const rowStart = Math.max(segment.start + 1, from);
    const rowEnd = Math.min(segmentEnd, to);
    for (let position = rowStart; position < rowEnd; position += 1) {
      const index = segment.indices[position - (segment.start + 1)];
      if (index === undefined) continue;
      items.push({
        kind: "row",
        position,
        index,
        level: segment.level,
        unassigned: segment.unassigned,
      });
    }
  }
  return items;
}

/** 按扁平稳序列位置找所属分段；越界或空序列返回 undefined。 */
export function segmentAtItem(
  segments: readonly EntrySegment[],
  position: number
): EntrySegment | undefined {
  const target = Math.floor(position);
  if (!Number.isFinite(target) || target < 0) return undefined;
  for (const segment of segments) {
    if (target >= segment.start && target < segment.start + 1 + segment.count) return segment;
  }
  return undefined;
}

/** 批量指派等级（空串表示清除等级）；返回新数组，不改动入参。 */
export function assignLevel(
  entries: readonly Record<string, unknown>[],
  indices: readonly number[],
  level: string
): Record<string, unknown>[] {
  const value = level.trim();
  const targets = new Set(indices);
  return entries.map((entry, index) => {
    if (!targets.has(index)) return entry;
    if (value === "") {
      const next = { ...entry };
      delete next.level;
      return next;
    }
    return { ...entry, level: value };
  });
}

/**
 * 按文件等级建议指派：未指派且能在 hints 中命中哈希（首个哈希）的条目写入建议等级。
 * 返回新数组与指派条数。
 */
export function assignHintLevels(
  entries: readonly Record<string, unknown>[],
  hints: Readonly<Record<string, string>>
): { entries: Record<string, unknown>[]; assigned: number } {
  let assigned = 0;
  const next = entries.map((entry) => {
    if (!isUnassigned(entry)) return entry;
    const hash = entryHashes(entry)[0];
    if (hash === undefined) return entry;
    const hint = hints[hash];
    if (hint === undefined || hint.trim() === "") return entry;
    assigned += 1;
    return { ...entry, level: hint.trim() };
  });
  return { entries: next, assigned };
}

/** 按下标删除条目；返回新数组，不改动入参。 */
export function removeIndices(
  entries: readonly Record<string, unknown>[],
  indices: readonly number[]
): Record<string, unknown>[] {
  const targets = new Set(indices);
  return entries.filter((_, index) => !targets.has(index));
}

/** 交换位置：把第 from 项插到第 to 项位置；越界或同位时原样返回副本。 */
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) {
    return [...items];
  }
  const next = [...items];
  const [item] = next.splice(from, 1);
  if (item === undefined) return [...items];
  next.splice(to, 0, item);
  return next;
}

/** 追加一个等级（去首尾空白、拒绝空值与重复）；返回新数组。 */
export function addLevel(levels: readonly string[], raw: string): string[] {
  const value = raw.trim();
  if (value === "" || levels.includes(value)) return [...levels];
  return [...levels, value];
}

/** 删除指定下标的等级；返回新数组。 */
export function removeLevelAt(levels: readonly string[], index: number): string[] {
  return levels.filter((_, i) => i !== index);
}

/** 头部 level_order 读取（只保留字符串与数字，数字转文本）。 */
export function levelOrderOf(header: Record<string, unknown>): string[] {
  const raw = header.level_order;
  if (!Array.isArray(raw)) return [];
  const result: string[] = [];
  for (const item of raw) {
    if (typeof item === "string") result.push(item);
    else if (typeof item === "number") result.push(String(item));
  }
  return result;
}

/** 导出合并包：`{ header, data }`（导入侧经 parseCombinedPackage 识别）。 */
export function buildCombinedPackage(
  header: Record<string, unknown>,
  data: readonly Record<string, unknown>[]
): Record<string, unknown> {
  return { header, data };
}

/** 识别合并包结构；不是合并包时返回 null。 */
export function parseCombinedPackage(raw: unknown): { header: unknown; data: unknown } | null {
  if (!isRecord(raw)) return null;
  const record = raw;
  if (!("header" in record) || !("data" in record)) return null;
  return { header: record.header, data: record.data };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** 导入 JSON 的三态识别结果：合并包、纯 header、纯 data 或无法识别。 */
export type TableImportDetect =
  | { kind: "combined"; header: Record<string, unknown>; data: unknown[] }
  | { kind: "header"; header: Record<string, unknown> }
  | { kind: "data"; data: unknown[] }
  | { kind: "invalid" };

/**
 * 识别粘贴或上传的导入 JSON：数组为 data；同时含 header 与 data 键的对象
 * 为合并包（两者形状非法按无法识别处理）；其余对象为 header。
 * 只判形状不验条目——条目级校验由强验证器承担。
 */
export function detectTableImportJson(raw: unknown): TableImportDetect {
  if (Array.isArray(raw)) {
    return { kind: "data", data: raw };
  }
  if (isRecord(raw)) {
    const combined = parseCombinedPackage(raw);
    if (combined !== null) {
      if (isRecord(combined.header) && Array.isArray(combined.data)) {
        return { kind: "combined", header: combined.header, data: combined.data };
      }
      return { kind: "invalid" };
    }
    return { kind: "header", header: raw };
  }
  return { kind: "invalid" };
}

/** 草稿来源类型：镜像表、自托管表、共享表。 */
export type DraftSourceKind = "mirror" | "self" | "shared";

/** 编辑器导入面板的解析结果：header 与 data 可分别缺省（null 表示不改动）。 */
export interface TableImportResult {
  header: Record<string, unknown> | null;
  data: Record<string, unknown>[] | null;
  dataMode: "append" | "replace";
  source: "paste" | "file" | "fork";
  /** 强验证警告（非阻断），随结果上抛由调用方呈现。 */
  warnings: SharedStrictWarning[];
}

/** 编辑器载荷（保存与另存共享用）。 */
export interface TableEditPayload {
  header: Record<string, unknown>;
  data: Record<string, unknown>[];
}

/** 本地 BMS/BMSON 拖拽导入的结果（按当前表与批内哈希去重后）。 */
export interface BmsDropResult {
  added: Record<string, unknown>[];
  /** 哈希（小写）→ 文件内等级建议。 */
  hints: Record<string, string>;
  skipped: number;
  failed: number;
  total: number;
}

/** 跨表选择导入的结果（按当前表哈希去重后）。 */
export interface EntryImportResult {
  added: Record<string, unknown>[];
  skipped: number;
  sourceLabel: string;
}

/** 草稿键：按来源与标识隔离（同源的镜像目录名与共享 id 不会互串）。 */
export function draftStorageKey(kind: DraftSourceKind, id: string): string {
  return `table-editor:${kind}:${id}`;
}

/**
 * 草稿恢复时的暂存篮净化：只留范围内整数索引、去重并升序。
 * 草稿的 data 与 staged 同快照落盘，索引理应一致；净化兜底手改或损坏的记录。
 */
export function sanitizeStagedIndices(value: unknown, count: number): number[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<number>();
  const out: number[] = [];
  for (const item of value) {
    if (typeof item !== "number" || !Number.isInteger(item) || item < 0 || item >= count) {
      continue;
    }
    if (seen.has(item)) continue;
    seen.add(item);
    out.push(item);
  }
  return out.sort((a, b) => a - b);
}

/**
 * 暂存篮跨数组迁移：按条目对象身份把旧数组上的暂存索引映射到新数组。
 * 找不到的（已删除）出篮，存留的按升序返回；篮内不存在重复索引。
 */
export function relocateStagedIndices(
  prev: readonly Record<string, unknown>[],
  current: readonly Record<string, unknown>[],
  staged: readonly number[] | ReadonlySet<number>
): number[] {
  const relocated: number[] = [];
  for (const index of staged) {
    const next = relocateIndex(prev, current, index);
    if (next !== null) relocated.push(next);
  }
  return relocated.sort((a, b) => a - b);
}

/**
 * 数组整体替换后按对象身份重定位单个索引：undo/redo 或草稿恢复整体替换
 * 条目数组时，行内编辑行与暂存索引按条目对象身份跟随移动。原索引越界或
 * 条目不在新数组（已删除）返回 null。
 */
export function relocateIndex(
  prev: readonly unknown[],
  current: readonly unknown[],
  index: number
): number | null {
  const entry = prev[index];
  if (entry === undefined) return null;
  const next = current.indexOf(entry);
  return next >= 0 ? next : null;
}

/** 单份草稿载荷（IndexedDB 结构克隆直存，无需序列化文本）。 */
export interface DraftPayload {
  header: Record<string, unknown>;
  data: Record<string, unknown>[];
  savedAt: string;
  /** 进入编辑时线上清单的 updated_at（共享表用于并发提示；其余来源为 undefined）。 */
  baselineUpdatedAt: string | undefined;
  /** 暂存篮（条目索引，升序去重）；旧草稿缺省按空篮处理。 */
  staged?: number[];
}

/**
 * 并发提示判定：草稿的线上基线早于当前线上时间时提示可能覆盖他人更新。
 * 两端都缺失时无从判断，返回 false（不提示）。
 */
export function shouldWarnOverwrite(
  baselineUpdatedAt: string | undefined,
  onlineUpdatedAt: string | undefined
): boolean {
  if (baselineUpdatedAt === undefined || onlineUpdatedAt === undefined) return false;
  return onlineUpdatedAt > baselineUpdatedAt;
}
