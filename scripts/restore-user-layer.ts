/**
 * 从备份快照生成用户层恢复 SQL。
 *
 * 备份对象是 R2 上的 `backup/user-layer-YYYY-MM-DD.json`（见 packages/worker/backup.ts）。
 * 本脚本读取其中的 layer 段、逐条校验后输出 INSERT OR REPLACE 语句，交由
 * `wrangler d1 execute brightmeows-user --remote --file=<sql>` 执行——生成与执行
 * 分离：恢复是人工决策，先 review SQL 再导入。快照里的审计段只作存档，不在
 * 这里导入（它会持续增长，且恢复语义上不需要回到某个时刻的审计）。
 *
 * 用法：
 *   node scripts/restore-user-layer.ts --file=<快照路径> [--out=<sql 路径>]
 *
 * 表与列的对应写在 RESTORE_TABLES，由 scripts/restore-user-layer.test.ts 对照
 * packages/worker/schema.ts 的建表语句机械校验，避免两处各自漂移。
 */

import { readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

import {
  parseAddedEntry,
  parseAuthorizedEntry,
  parseDisabledEntry,
  parseFetchedEntry,
  parseMetaEntry,
  parseRemovedEntry,
  parseReplaceEntry,
  type UserLayer,
} from "@brightmeows/mirror/user-layer";

import { isRecord } from "./guards.ts";

/** 各表的列顺序：与 packages/worker/schema.ts 的建表语句一一对应（有测试守着）。 */
export const RESTORE_TABLES: Record<string, readonly string[]> = {
  added: ["id", "url", "author", "role", "added_at"],
  fetched: ["id", "url", "dir_name", "name", "symbol", "fetched_at"],
  removed: ["url", "dir_name", "author", "role", "removed_at", "trash_prefix"],
  disabled: ["url", "dir_name", "author", "disabled_at", "note"],
  replace_rules: ["from_url", "to_url", "author", "updated_at"],
  authorized: ["url", "dir_name", "author", "authorized_at"],
  meta_overrides: ["url", "name", "symbol", "tag1", "tag2", "tag_order", "updated_at"],
  shared_alias: ["alias", "target", "created_at"],
  shared_tables: ["id", "author", "role", "name", "symbol", "created_at", "updated_at", "entries"],
  shared_trash: [
    "id",
    "author",
    "role",
    "name",
    "symbol",
    "created_at",
    "entries",
    "removed_at",
    "trash_prefix",
    "updated_at",
  ],
};

/** 快照里的 user-layer 段；键与 UserLayer 的字段一致。 */
function parseLayer(value: unknown): UserLayer {
  if (!isRecord(value)) {
    throw new Error("快照的 layer 段不是对象");
  }
  const record = value;
  const list = <T>(key: string, parseItem: (item: unknown, context: string) => T): T[] => {
    const raw = record[key];
    if (raw === undefined || raw === null) return [];
    if (!Array.isArray(raw)) throw new Error(`快照的 layer.${key} 不是数组`);
    return raw.map((item, index) => parseItem(item, `layer.${key}[${index}]`));
  };
  return {
    added: list("added", parseAddedEntry),
    fetched: list("fetched", (item) => parseFetchedEntry(item)),
    removed: list("removed", parseRemovedEntry),
    disabled: list("disabled", parseDisabledEntry),
    replace: list("replace", parseReplaceEntry),
    authorized: list("authorized", parseAuthorizedEntry),
    meta: list("meta", parseMetaEntry),
  };
}

/** 快照里的共享表段（含此段的快照为第二版格式）；旧快照缺省按空处理。 */
interface SharedSnapshot {
  /** 快照是否携带共享表段；false 时恢复 SQL 只留说明注释。 */
  present: boolean;
  tables: Record<string, unknown>[];
  aliases: Record<string, unknown>[];
  trash: Record<string, unknown>[];
}

/** 解析共享表段：原始 D1 行，只验对象形状，列值交给列清单直取。 */
function parseSharedLayer(value: unknown): SharedSnapshot {
  if (value === undefined || value === null) {
    return { present: false, tables: [], aliases: [], trash: [] };
  }
  if (!isRecord(value)) {
    throw new Error("快照的 shared 段不是对象");
  }
  const readRows = (name: string): Record<string, unknown>[] => {
    const raw = value[name];
    if (raw === undefined || raw === null) return [];
    if (!Array.isArray(raw)) throw new Error(`快照的 shared.${name} 不是数组`);
    return raw.map((item, index): Record<string, unknown> => {
      if (!isRecord(item)) throw new Error(`快照的 shared.${name}[${index}] 不是对象`);
      return item;
    });
  };
  return {
    present: true,
    tables: readRows("tables"),
    aliases: readRows("aliases"),
    trash: readRows("trash"),
  };
}

/** 共享表段的行选取：快照是原始 D1 行，列名与 schema 一致。 */
function sharedRowsForTable(table: string, shared: SharedSnapshot): Record<string, unknown>[] {
  if (table === "shared_tables") return shared.tables;
  if (table === "shared_alias") return shared.aliases;
  if (table === "shared_trash") return shared.trash;
  return [];
}

/** 把用户层映射为各表的行（键为列名）。 */
function rowsForTable(table: string, layer: UserLayer): Record<string, unknown>[] {
  switch (table) {
    case "added":
      return layer.added.map((entry) => ({ ...entry }));
    case "fetched":
      return layer.fetched.map((entry) => ({ ...entry }));
    case "removed":
      return layer.removed.map((entry) => ({ ...entry }));
    case "disabled":
      return layer.disabled.map((entry) => ({ ...entry }));
    case "replace_rules":
      return layer.replace.map((rule) => ({
        from_url: rule.from,
        to_url: rule.to,
        author: rule.author,
        updated_at: rule.updated_at,
      }));
    case "authorized":
      return layer.authorized.map((entry) => ({ ...entry }));
    case "meta_overrides":
      return layer.meta.map((override) => ({
        url: override.url,
        name: override.name,
        symbol: override.symbol,
        tag1: override.tag1,
        tag2: override.tag2,
        tag_order: override.tag_order,
        updated_at: override.updated_at,
      }));
    default:
      return [];
  }
}

/** SQL 字面量：字符串做单引号转义，undefined 与 null 都写 NULL。 */
function sqlLiteral(value: unknown): string {
  if (value === undefined || value === null) return "NULL";
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (typeof value === "string") return `'${value.replaceAll("'", "''")}'`;
  throw new Error(`不支持的列值类型：${typeof value}`);
}

/** 生成恢复 SQL：逐行 INSERT OR REPLACE，重复执行结果一致。 */
export function buildRestoreSql(layer: UserLayer, shared: SharedSnapshot): string {
  const statements = [
    "-- 用户层恢复：由备份快照生成，幂等（INSERT OR REPLACE）",
    `-- 生成时间：${new Date().toISOString()}`,
  ];
  let total = 0;
  for (const [table, columns] of Object.entries(RESTORE_TABLES)) {
    const rows = table.startsWith("shared_")
      ? shared.present
        ? sharedRowsForTable(table, shared)
        : []
      : rowsForTable(table, layer);
    for (const row of rows) {
      const values = columns.map((column) => sqlLiteral(row[column]));
      statements.push(
        `INSERT OR REPLACE INTO ${table} (${columns.join(", ")}) VALUES (${values.join(", ")});`
      );
      total += 1;
    }
  }
  if (!shared.present) {
    statements.push(
      "-- 快照未含共享表段（旧版快照格式），shared_tables/shared_alias/shared_trash 未恢复"
    );
  }
  statements.push(`-- 共 ${total} 行`);
  return `${statements.join("\n")}\n`;
}

function parseArgs(argv: string[]): { file: string; out: string | undefined } {
  let file: string | undefined;
  let out: string | undefined;
  for (const arg of argv) {
    if (arg.startsWith("--file=")) {
      file = arg.slice("--file=".length);
    } else if (arg.startsWith("--out=")) {
      out = arg.slice("--out=".length);
    } else {
      throw new Error(`未知参数：${arg}`);
    }
  }
  if (file === undefined || file === "") {
    throw new Error("必须提供 --file=<备份快照路径>");
  }
  return { file, out };
}

function main(argv: string[]): void {
  const { file, out } = parseArgs(argv);
  const raw: unknown = JSON.parse(readFileSync(file, "utf8"));
  if (!isRecord(raw)) {
    throw new Error("快照内容不是对象");
  }
  const layer = parseLayer(raw.layer);
  const shared = parseSharedLayer(raw.shared);
  const sql = buildRestoreSql(layer, shared);
  if (out === undefined) {
    process.stdout.write(sql);
  } else {
    writeFileSync(out, sql);
    process.stdout.write(`已写出恢复 SQL：${out}\n`);
  }
}

const isMain =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    process.exitCode = 1;
  }
}
