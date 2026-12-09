/**
 * `/api/*` 接口契约：端点形状与运行时校验单一来源。
 *
 * 每个端点的 wire 形状用规格（packages/mirror/src/schema.ts）声明一次，
 * 响应类型由规格派生（Output），运行时校验即规格的 parse——同一事实
 * 只声明一处。响应由 Worker 与站点原子同发（部署含静态资产），字段级
 * 兜底没有存在理由：形状不符整体返回 null，调用方走错误路径。
 *
 * 字段两级语义，规格上区分：
 * - 可空（nullable）：字段在场、值为 null（协议显式空，如匿名 login）；
 * - 可选（optional）：键可能不在场（行级数据缺失，如条目的 dir_name）。
 * 端点级固定字段一律全场在场（total）；行级可选字段随数据缺席。
 *
 * 消费方三方：
 * - Worker handlers（响应构造以派生类型标注、报错引用错误码常量）；
 * - 站点客户端（src/lib/data/ 的端点函数做整体校验）；
 * - 脚本内部客户端（scripts/internal-api.ts，请求类型仍手写：请求侧
 *   不做运行时校验，服务器有完整强验证）。
 *
 * 语义视图（如 MeAccount）是对 wire 形状的窄化映射，保留手写接口；
 * narrowXxx 函数名保持消费方调用形态稳定（签名去掉兜底入参）。
 *
 * 约束与镜像内核一致：零依赖、可擦除语法、相对导入带 .ts 扩展名。
 */

import { field, objectSpec, type Output } from "./schema.ts";
import { AUDIT_ACTIONS, type UserRole } from "./user-layer.ts";

// ---------------------------------------------------------------------------
// 错误封套与错误码
// ---------------------------------------------------------------------------

/** API 错误体：error 恒为英文兜底，code 供前端按当前语言翻译。 */
export interface ApiErrorBody {
  error: string;
  code?: string;
  params?: Record<string, string | number>;
}

/**
 * 错误码常量表：键为语义名，值为 messages 里的 `api.*` 消息键。
 * 值的完整性与两语条目由 scripts/check-i18n-coverage.ts 机械校验；
 * Worker 侧应只经此表引用错误码，不写裸字符串。
 */
export const API_ERROR_CODES = {
  alreadyInMirror: "api.already_in_mirror",
  alreadyPending: "api.already_pending",
  dailyLimit: "api.daily_limit",
  disabledByOwner: "api.disabled_by_owner",
  fetchDispatchFailed: "api.fetch_dispatch_failed",
  fromInvalid: "api.from_invalid",
  headerInvalidJson: "api.header_invalid_json",
  headerNotObject: "api.header_not_object",
  loginRequired: "api.login_required",
  manifestUnavailable: "api.manifest_unavailable",
  missingDirName: "api.missing_dir_name",
  needDirName: "api.need_dir_name",
  needDirOrUrl: "api.need_dir_or_url",
  needFrom: "api.need_from",
  needTo: "api.need_to",
  needValidUrl: "api.need_valid_url",
  noBmstableHint: "api.no_bmstable_hint",
  noRequestRecord: "api.no_request_record",
  notInManifest: "api.not_in_manifest",
  notInTrash: "api.not_in_trash",
  onlyOwnDeletes: "api.only_own_deletes",
  originCheckFailed: "api.origin_check_failed",
  originNotAllowed: "api.origin_not_allowed",
  ownerOnly: "api.owner_only",
  postOnly: "api.post_only",
  previewFetchFailed: "api.preview_fetch_failed",
  protectedNoDelete: "api.protected_no_delete",
  sharedAtLimit: "api.shared_at_limit",
  sharedDataInvalid: "api.shared_data_invalid",
  sharedDataTooLarge: "api.shared_data_too_large",
  sharedEntryInvalid: "api.shared_entry_invalid",
  sharedForbidden: "api.shared_forbidden",
  sharedHeaderInvalid: "api.shared_header_invalid",
  sharedHeaderTooLarge: "api.shared_header_too_large",
  sharedIdCharset: "api.shared_id_charset",
  sharedIdEmpty: "api.shared_id_empty",
  sharedIdReserved: "api.shared_id_reserved",
  sharedIdTaken: "api.shared_id_taken",
  sharedIdTooLong: "api.shared_id_too_long",
  sharedMissingIdentity: "api.shared_missing_identity",
  sharedNotFound: "api.shared_not_found",
  sharedRestoreFull: "api.shared_restore_full",
  sharedStrictInvalid: "api.shared_strict_invalid",
  sharedTooManyEntries: "api.shared_too_many_entries",
  sharedTrashExpired: "api.shared_trash_expired",
  sharedTrashNotFound: "api.shared_trash_not_found",
  sharedWriteFailed: "api.shared_write_failed",
  toInvalid: "api.to_invalid",
  trashExpired: "api.trash_expired",
  unknownAdminEndpoint: "api.unknown_admin_endpoint",
  unknownEndpoint: "api.unknown_endpoint",
  urlInvalid: "api.url_invalid",
  wasDeleted: "api.was_deleted",
} as const;

export type ApiErrorCode = (typeof API_ERROR_CODES)[keyof typeof API_ERROR_CODES];

// ---------------------------------------------------------------------------
// 账号（GET /api/me）
// ---------------------------------------------------------------------------

/** `GET /api/me` 的线上形状：匿名时 login/role 为 null，计数归零。 */
const meShape = objectSpec({
  login: field.nullable(field.string()),
  role: field.nullable(field.literal("admin", "user")),
  used: field.number(),
  limit: field.number(),
  remaining: field.number(),
});

/** `GET /api/me` 的线上形状（类型由规格派生）。 */
export type MeResponse = Output<typeof meShape>;

/** 登录态的客户端视图（语义窄化：匿名返回 null，role 缺省 user）。 */
export interface MeAccount {
  login: string;
  role: UserRole;
  used: number;
  limit: number;
  remaining: number;
}

/** 校验登录态；匿名（login 为 null 或空串）返回 null。 */
export function narrowMe(body: unknown): MeAccount | null {
  const parsed = meShape.parse(body);
  if (!parsed.ok) return null;
  if (parsed.value.login === null || parsed.value.login === "") return null;
  return {
    login: parsed.value.login,
    role: parsed.value.role ?? "user",
    used: parsed.value.used,
    limit: parsed.value.limit,
    remaining: parsed.value.remaining,
  };
}

// ---------------------------------------------------------------------------
// 镜像表用户操作（/api/tables/*）
// ---------------------------------------------------------------------------

const previewShape = objectSpec({
  url: field.string(),
  headerUrl: field.string(),
  name: field.string(),
  symbol: field.string(),
});

/** `POST /api/tables/preview` 的响应（类型由规格派生）。 */
export type PreviewResponse = Output<typeof previewShape>;

/** 校验预览响应；形状不符返回 null（调用方按非法响应处理）。 */
export function narrowPreview(body: unknown): PreviewResponse | null {
  const parsed = previewShape.parse(body);
  return parsed.ok ? parsed.value : null;
}

const addShape = objectSpec({
  requestId: field.string(),
  url: field.string(),
  remaining: field.number(),
});

/** `POST /api/tables/add` 的响应（类型由规格派生）。 */
export type AddResponse = Output<typeof addShape>;

/** 校验入队结果；形状不符返回 null（调用方按非法响应处理）。 */
export function narrowAdd(body: unknown): AddResponse | null {
  const parsed = addShape.parse(body);
  return parsed.ok ? parsed.value : null;
}

const deleteShape = objectSpec({
  dirName: field.string(),
  trashPrefix: field.string(),
  remaining: field.number(),
});

/** `POST /api/tables/delete` 的响应（类型由规格派生）。 */
export type DeleteResponse = Output<typeof deleteShape>;

/** 校验删除结果；形状不符返回 null（调用方按非法响应处理）。 */
export function narrowDelete(body: unknown): DeleteResponse | null {
  const parsed = deleteShape.parse(body);
  return parsed.ok ? parsed.value : null;
}

const restoreShape = objectSpec({
  dirName: field.string(),
  restoredObjects: field.number(),
  remaining: field.number(),
});

/** `POST /api/tables/restore` 的响应（类型由规格派生）。 */
export type RestoreResponse = Output<typeof restoreShape>;

/** 校验恢复结果；形状不符返回 null（调用方按非法响应处理）。 */
export function narrowRestore(body: unknown): RestoreResponse | null {
  const parsed = restoreShape.parse(body);
  return parsed.ok ? parsed.value : null;
}

const removedRecordShape = objectSpec({
  dir_name: field.string(),
  url: field.string(),
  removed_at: field.string(),
  author: field.string(),
});

/** `GET /api/tables/removed` 的条目（类型由规格派生）。 */
export type RemovedRecord = Output<typeof removedRecordShape>;

const removedResponseShape = objectSpec({ entries: field.array(removedRecordShape) });

/** `GET /api/tables/removed` 的响应（类型由规格派生）。 */
export type RemovedResponse = Output<typeof removedResponseShape>;

/** 校验回收站列表；形状不符返回 null（调用方按非法响应处理）。 */
export function narrowRemovedEntries(body: unknown): RemovedRecord[] | null {
  const parsed = removedResponseShape.parse(body);
  return parsed.ok ? parsed.value.entries : null;
}

const fetchStatusShape = objectSpec({
  id: field.string(),
  url: field.string(),
  state: field.literal("pending", "fetching", "done", "failed"),
  message: field.nullable(field.string()),
  updated_at: field.string(),
});

/** `GET /api/tables/status/:id` 的客户端视图：message 是待翻译的码或文本（null 即无）。 */
export type FetchStatusView = Output<typeof fetchStatusShape>;

/** 校验抓取状态；形状不符返回 null（调用方按非法响应处理）。 */
export function narrowFetchStatus(body: unknown): FetchStatusView | null {
  const parsed = fetchStatusShape.parse(body);
  return parsed.ok ? parsed.value : null;
}

// ---------------------------------------------------------------------------
// 站长治理（/api/admin/*）
// ---------------------------------------------------------------------------

const authorizedShape = objectSpec({
  url: field.string(),
  author: field.string(),
  authorized_at: field.string(),
  dir_name: field.optional(field.string()),
});

const disabledShape = objectSpec({
  url: field.string(),
  author: field.string(),
  disabled_at: field.string(),
  dir_name: field.optional(field.string()),
  note: field.optional(field.string()),
});

const replaceShape = objectSpec({
  from: field.string(),
  to: field.string(),
  author: field.string(),
  updated_at: field.string(),
});

const metaShape = objectSpec({
  url: field.string(),
  updated_at: field.string(),
  name: field.optional(field.string()),
  symbol: field.optional(field.string()),
  tag1: field.optional(field.string()),
  tag2: field.optional(field.string()),
  tag_order: field.optional(field.string()),
});

const addedShape = objectSpec({
  id: field.string(),
  url: field.string(),
  author: field.string(),
  role: field.literal("admin", "user"),
  added_at: field.string(),
});

const removedEntryShape = objectSpec({
  url: field.string(),
  dir_name: field.string(),
  author: field.string(),
  role: field.literal("admin", "user"),
  removed_at: field.string(),
  trash_prefix: field.string(),
});

const auditShape = objectSpec({
  at: field.string(),
  actor: field.string(),
  role: field.literal("admin", "user"),
  action: field.literal(...AUDIT_ACTIONS),
  url: field.optional(field.string()),
  dir_name: field.optional(field.string()),
  detail: field.optional(field.string()),
  count: field.optional(field.number()),
});

/** 回收站条目（表级聚合，取同一张表最近一次删除）。 */
export interface TrashEntry {
  trash_prefix: string;
  dir_name: string;
  stamp: string;
  uploaded: number;
}

const trashShape = objectSpec({
  trash_prefix: field.string(),
  dir_name: field.string(),
  stamp: field.string(),
  uploaded: field.number(),
});

const adminOverviewShape = objectSpec({
  counts: objectSpec({
    authorized: field.number(),
    disabled: field.number(),
    replace: field.number(),
    meta: field.number(),
    added: field.number(),
    removed: field.number(),
    trash: field.number(),
  }),
  authorized: field.array(authorizedShape),
  disabled: field.array(disabledShape),
  replace: field.array(replaceShape),
  meta: field.array(metaShape),
  added: field.array(addedShape),
  removed: field.array(removedEntryShape),
  audit: field.array(auditShape),
  trash: field.array(trashShape),
});

/** `GET /api/admin/overview` 的响应（类型由规格派生，条目对齐 user-layer 行类型）。 */
export type AdminOverviewResponse = Output<typeof adminOverviewShape>;

/** 校验后台总览；整体非对象或任一段形状不符返回 null。 */
export function narrowAdminOverview(body: unknown): AdminOverviewResponse | null {
  const parsed = adminOverviewShape.parse(body);
  return parsed.ok ? parsed.value : null;
}

const adminMutationShape = objectSpec({
  ok: field.boolean(),
  restoredObjects: field.number(),
});

/** 站长写操作的通用响应：restoredObjects 仅恢复动作非零，其余为 0。 */
export type AdminMutationResponse = Output<typeof adminMutationShape>;

/** 校验站长写操作响应；形状不符返回 null（调用方按非法响应处理）。 */
export function narrowAdminMutation(body: unknown): AdminMutationResponse | null {
  const parsed = adminMutationShape.parse(body);
  return parsed.ok ? parsed.value : null;
}

const adminRecheckShape = objectSpec({
  ok: field.boolean(),
  requestId: field.string(),
  url: field.string(),
});

/** `POST /api/admin/recheck` 的响应（类型由规格派生）。 */
export type AdminRecheckResponse = Output<typeof adminRecheckShape>;

/** 校验重抓派发结果；形状不符返回 null（调用方按非法响应处理）。 */
export function narrowAdminRecheck(body: unknown): AdminRecheckResponse | null {
  const parsed = adminRecheckShape.parse(body);
  return parsed.ok ? parsed.value : null;
}

// ---------------------------------------------------------------------------
// 共享表（/api/shared/*）
// ---------------------------------------------------------------------------

const sharedCheckIdShape = objectSpec({
  id: field.string(),
  available: field.boolean(),
  wasAliased: field.boolean(),
});

/** `GET /api/shared/check-id` 的响应（类型由规格派生）。 */
export type SharedCheckIdResponse = Output<typeof sharedCheckIdShape>;

/** 校验查重结果；形状不符返回 null（调用方按非法响应处理）。 */
export function narrowSharedCheckId(body: unknown): SharedCheckIdResponse | null {
  const parsed = sharedCheckIdShape.parse(body);
  return parsed.ok ? parsed.value : null;
}

/** `POST /api/shared/create` 与 `POST /api/shared/save` 的请求体（请求侧手写）。 */
export interface SharedWriteRequest {
  id: string;
  header: Record<string, unknown>;
  data: Record<string, unknown>[];
}

const sharedCreateShape = objectSpec({
  id: field.string(),
  url: field.string(),
  entries: field.number(),
});

/** `POST /api/shared/create` 的响应（类型由规格派生）。 */
export type SharedCreateResponse = Output<typeof sharedCreateShape>;

/** 校验创建结果；形状不符返回 null（调用方按非法响应处理）。 */
export function narrowSharedCreate(body: unknown): SharedCreateResponse | null {
  const parsed = sharedCreateShape.parse(body);
  return parsed.ok ? parsed.value : null;
}

const sharedSaveShape = objectSpec({
  id: field.string(),
  entries: field.number(),
  updated_at: field.string(),
});

/** `POST /api/shared/save` 的响应（类型由规格派生）。 */
export type SharedSaveResponse = Output<typeof sharedSaveShape>;

/** 校验保存结果；形状不符返回 null（调用方按非法响应处理）。 */
export function narrowSharedSave(body: unknown): SharedSaveResponse | null {
  const parsed = sharedSaveShape.parse(body);
  return parsed.ok ? parsed.value : null;
}

const sharedRenameShape = objectSpec({
  id: field.string(),
  url: field.string(),
});

/** `POST /api/shared/rename` 的响应（类型由规格派生）。 */
export type SharedRenameResponse = Output<typeof sharedRenameShape>;

/** 校验改 id 结果；形状不符返回 null（调用方按非法响应处理）。 */
export function narrowSharedRename(body: unknown): SharedRenameResponse | null {
  const parsed = sharedRenameShape.parse(body);
  return parsed.ok ? parsed.value : null;
}

const sharedDeleteShape = objectSpec({
  id: field.string(),
  trashPrefix: field.string(),
  objectsMoved: field.boolean(),
});

/** `POST /api/shared/delete` 的响应（objectsMoved 是移动是否成功的标记）。 */
export type SharedDeleteResponse = Output<typeof sharedDeleteShape>;

/** 校验删除结果；形状不符返回 null（调用方按非法响应处理）。 */
export function narrowSharedDelete(body: unknown): SharedDeleteResponse | null {
  const parsed = sharedDeleteShape.parse(body);
  return parsed.ok ? parsed.value : null;
}

const sharedRestoreShape = objectSpec({
  id: field.string(),
  restoredObjects: field.number(),
});

/** `POST /api/shared/restore` 的响应（类型由规格派生）。 */
export type SharedRestoreResponse = Output<typeof sharedRestoreShape>;

/** 校验恢复结果；形状不符返回 null（调用方按非法响应处理）。 */
export function narrowSharedRestore(body: unknown): SharedRestoreResponse | null {
  const parsed = sharedRestoreShape.parse(body);
  return parsed.ok ? parsed.value : null;
}

const sharedRemovedRecordShape = objectSpec({
  id: field.string(),
  name: field.string(),
  removed_at: field.string(),
  author: field.string(),
});

/** `GET /api/shared/removed` 的条目（类型由规格派生）。 */
export type SharedRemovedRecord = Output<typeof sharedRemovedRecordShape>;

const sharedRemovedResponseShape = objectSpec({ entries: field.array(sharedRemovedRecordShape) });

/** `GET /api/shared/removed` 的响应（类型由规格派生）。 */
export type SharedRemovedResponse = Output<typeof sharedRemovedResponseShape>;

/** 校验共享表回收站列表；形状不符返回 null（调用方按非法响应处理）。 */
export function narrowSharedRemoved(body: unknown): SharedRemovedRecord[] | null {
  const parsed = sharedRemovedResponseShape.parse(body);
  return parsed.ok ? parsed.value.entries : null;
}

// ---------------------------------------------------------------------------
// 内部接口（/api/internal/*，机器对机器）
// ---------------------------------------------------------------------------

/** `POST /api/internal/fetch-result` 的请求体（请求侧手写：服务器有完整强验证）。 */
export interface InternalFetchResultRequest {
  requestId: string;
  url: string;
  state: "done" | "failed";
  /** 抓取模式；recheck 只更新状态，不写 added/fetched。 */
  mode?: "add" | "recheck";
  /** state 为 done 时必须。 */
  dir_name?: string;
  /** state 为 done 时必须。 */
  name?: string;
  symbol?: string;
  message?: string;
}

const internalFetchResultShape = objectSpec({
  ok: field.boolean(),
  state: field.literal("done", "failed"),
});

/** `POST /api/internal/fetch-result` 的响应（类型由规格派生）。 */
export type InternalFetchResultResponse = Output<typeof internalFetchResultShape>;

const internalBackupNowShape = objectSpec({
  key: field.string(),
  pruned: field.array(field.string()),
});

/** `POST /api/internal/backup-now` 的响应（写入的对象键与清理的旧快照）。 */
export type InternalBackupNowResponse = Output<typeof internalBackupNowShape>;
