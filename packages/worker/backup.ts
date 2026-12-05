/**
 * 用户层备份：每天把 D1 里的用户层与审计导出成 R2 对象，保留最近若干份。
 *
 * D1 是用户层的唯一权威源，免费版 Time Travel 只回溯 7 天：超过一周的误删只能
 * 靠这份快照。由定时触发（wrangler.jsonc 的 `triggers.crons`）调用；导出失败
 * 只记日志——备份是尽力而为的动作，不应影响站点。
 *
 * 恢复流程见 AGENTS.md：取快照后用 scripts/restore-user-layer.ts 生成 SQL，
 * 再经 `wrangler d1 execute --file` 导入。
 */

import { serializeUserRecord } from "@brightmeows/mirror/user-layer";

import type { Env } from "./env.ts";
import { listAudit } from "./store/audit.ts";
import { loadUserLayer } from "./store/user-layer.ts";

/** 备份对象前缀（R2）。 */
export const BACKUP_PREFIX = "backup/";

/** 保留的快照份数（每天一份）。 */
export const BACKUP_RETENTION = 14;

/** 备份对象键：`backup/user-layer-YYYY-MM-DD.json`。 */
function backupKey(now: Date): string {
  return `${BACKUP_PREFIX}user-layer-${now.toISOString().slice(0, 10)}.json`;
}

/** 共享表元数据三表的原始行（D1 行原样入快照，列名与 schema 一致）。 */
export interface SharedLayerBackup {
  tables: Record<string, unknown>[];
  aliases: Record<string, unknown>[];
  trash: Record<string, unknown>[];
}

/** 快照内容：用户层记录、共享表元数据与最近审计（审计只作存档，恢复脚本不导入它）。 */
export interface UserLayerBackup {
  exported_at: string;
  layer: unknown;
  /** 共享表段（含此段的快照格式为第二版）；旧快照缺省，恢复脚本按空处理。 */
  shared: SharedLayerBackup;
  audit: unknown[];
}

/**
 * 读取共享表三表的原始行。备份语境下读取失败直接抛出：镜像用户层走
 * loadUserLayer 的“读不到按空”降级是清单可用性取舍，备份恰恰相反——
 * 宁可本轮不写快照（明天 cron 重试），不留一份缺段的快照冒充完整。
 */
async function loadSharedRows(env: Env): Promise<SharedLayerBackup> {
  const [tables, aliases, trash] = await Promise.all([
    env.MIRROR_DB.prepare("SELECT * FROM shared_tables ORDER BY id").all<Record<string, unknown>>(),
    env.MIRROR_DB.prepare("SELECT * FROM shared_alias ORDER BY alias").all<
      Record<string, unknown>
    >(),
    env.MIRROR_DB.prepare("SELECT * FROM shared_trash ORDER BY id").all<Record<string, unknown>>(),
  ]);
  return { tables: tables.results, aliases: aliases.results, trash: trash.results };
}

/** 导出用户层快照并清理超出保留份数的旧快照。 */
export async function backupUserLayer(
  env: Env,
  now: Date
): Promise<{ key: string; pruned: string[] }> {
  const [layer, shared, audit] = await Promise.all([
    loadUserLayer(env),
    loadSharedRows(env),
    listAudit(env, 500),
  ]);
  const key = backupKey(now);
  const snapshot: UserLayerBackup = { exported_at: now.toISOString(), layer, shared, audit };
  await env.MIRROR_BUCKET.put(key, serializeUserRecord(snapshot));

  const listed = await env.MIRROR_BUCKET.list({ prefix: BACKUP_PREFIX });
  const keys = listed.objects.map((object) => object.key).sort();
  const excess = keys.slice(0, Math.max(0, keys.length - BACKUP_RETENTION));
  if (excess.length > 0) {
    await env.MIRROR_BUCKET.delete(excess);
  }
  return { key, pruned: excess };
}
