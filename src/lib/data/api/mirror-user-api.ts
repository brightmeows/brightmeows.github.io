import type {
  AddResponse,
  FetchStatusView,
  MeAccount,
  PreviewResponse,
  RemovedRecord,
  RestoreResponse,
  DeleteResponse,
} from "@brightmeows/mirror/api";
import {
  narrowAdd,
  narrowDelete,
  narrowFetchStatus,
  narrowMe,
  narrowPreview,
  narrowRemovedEntries,
  narrowRestore,
} from "@brightmeows/mirror/api";

import { requestJson } from "./http";

import { m } from "#lib/paraglide/messages.js";
import { translateMessage } from "#lib/utils/i18n/i18n.js";

/**
 * 镜像表用户操作接口的客户端封装。
 *
 * 形状与窄化来自 `@brightmeows/mirror/api`；传输层在 `./http`。
 * 接口只存在于主站 Worker；静态宿主已退役。
 */

export { ApiUnavailableError } from "./http";

export type CurrentUser = MeAccount;
export type PreviewResult = PreviewResponse;
export type AddResult = AddResponse;
export type FetchStatus = FetchStatusView;
export type { RemovedRecord };

/** 读取登录态；未登录返回 null（区别于接口不可用的抛错）。 */
export async function fetchCurrentUser(): Promise<CurrentUser | null> {
  return narrowMe(await requestJson("/api/me"));
}

/** 提交前预览：主站代抓 header 并返回表名与符号。 */
export async function fetchPreview(url: string): Promise<PreviewResult> {
  const result = narrowPreview(
    await requestJson("/api/tables/preview", {
      method: "POST",
      body: JSON.stringify({ url }),
    })
  );
  if (result === null) {
    throw new Error(m["common.unknown_error"]());
  }
  return result;
}

/** 提交添加：入队并触发抓取工作流。 */
export async function submitAdd(url: string): Promise<AddResult> {
  const result = narrowAdd(
    await requestJson("/api/tables/add", {
      method: "POST",
      body: JSON.stringify({ url }),
    })
  );
  if (result === null) {
    throw new Error(m["userapi.no_request_id"]());
  }
  return result;
}

/** 轮询添加请求状态。 */
export async function fetchFetchStatus(requestId: string): Promise<FetchStatus> {
  const status = narrowFetchStatus(
    await requestJson(`/api/tables/status/${encodeURIComponent(requestId)}`)
  );
  if (status === null) {
    throw new Error(m["userapi.unknown_state"]());
  }
  // message 存的是错误码或自由文本：码按当前语言翻译，文本透传
  const message =
    status.message === null ? undefined : (translateMessage(status.message) ?? status.message);
  return { ...status, ...(message === undefined ? {} : { message }) };
}

/** 列出自己 30 天内的删除记录（回收站视图）。 */
export async function fetchRemoved(): Promise<RemovedRecord[]> {
  const entries = narrowRemovedEntries(await requestJson("/api/tables/removed"));
  if (entries === null) {
    throw new Error(m["common.unknown_error"]());
  }
  return entries;
}

/** 删除一张表（进入回收站）。 */
export async function submitDelete(dirName: string): Promise<DeleteResponse> {
  const result = narrowDelete(
    await requestJson("/api/tables/delete", {
      method: "POST",
      body: JSON.stringify({ dir_name: dirName }),
    })
  );
  if (result === null) {
    throw new Error(m["common.unknown_error"]());
  }
  return result;
}

/** 自助恢复自己删除的表（30 天内）。 */
export async function submitRestore(dirName: string): Promise<RestoreResponse> {
  const result = narrowRestore(
    await requestJson("/api/tables/restore", {
      method: "POST",
      body: JSON.stringify({ dir_name: dirName }),
    })
  );
  if (result === null) {
    throw new Error(m["common.unknown_error"]());
  }
  return result;
}

/** 登出：清除会话 cookie。 */
export async function submitLogout(): Promise<void> {
  await requestJson("/api/auth/logout", { method: "POST" });
}
