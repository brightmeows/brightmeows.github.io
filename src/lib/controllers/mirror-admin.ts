/**
 * 镜像列表页的管理编排：后台总览的加载与缓存决策、写操作的串行外壳、
 * 行内编辑卡的展开状态，以及治理动作的端点调用序列。
 *
 * 页面（src/routes/bms/table/mirror/+page.svelte）负责 confirm 弹窗与 i18n
 * 文案；端点经 MirrorAdminDeps 注入，真实现装配在 mirror-admin.deps，
 * 单测传假实现。本模块持有完整状态转移并返回整份新状态由页面整体替换。
 */

import type { AdminRecheckResponse } from "@brightmeows/mirror/api";
import type { MirrorTableHealth, MirrorTableItem } from "@brightmeows/mirror/types";

import { toFailure } from "#lib/data/api/http.js";
import type { AdminOverview } from "#lib/data/api/mirror-admin-api.js";
import { m } from "#lib/paraglide/messages.js";
import type { MirrorMetaFields, MirrorOverviewState } from "#lib/types/bms-view.js";
import type { AsyncState } from "#lib/types/common.js";
import { errorMessageOf } from "#lib/utils/infra/error.js";
import type { StreamProgress } from "#lib/utils/infra/fetch-stream.js";
import { removeTableByUrl, setTableProtected, sourceUrlOf } from "#lib/utils/mirror-tables.js";

/** 管理区状态：页面以整体替换的方式更新（控制器返回新对象）。 */
export interface MirrorAdminState {
  /** 写操作串行中：忽略新点击。 */
  busy: boolean;
  overview: AdminOverview | null;
  overviewState: MirrorOverviewState;
  overviewError: string | null;
  /** 行内编辑卡展开的表（以清单 url 为键）。 */
  expandedUrl: string | null;
  notice: { kind: "ok" | "error"; text: string } | null;
}

/** 管理折叠区的初始状态：未加载总览、无展开行、无提示。 */
export function initialMirrorAdminState(): MirrorAdminState {
  return {
    busy: false,
    overview: null,
    overviewState: "idle",
    overviewError: null,
    expandedUrl: null,
    notice: null,
  };
}

/** 治理依赖：页面经 mirror-admin.deps 拿真实现，单测传假实现。 */
export interface MirrorAdminDeps {
  fetchOverview(onProgress?: ProgressSink): Promise<AdminOverview>;
  loadTables(cacheBust: boolean, onProgress?: ProgressSink): Promise<MirrorTableItem[]>;
  submitDelete(dirName: string): Promise<unknown>;
  authorize(url: string, dirName: string | undefined, action: "add" | "remove"): Promise<unknown>;
  disable(
    url: string,
    dirName: string | undefined,
    action: "add" | "remove",
    note?: string
  ): Promise<unknown>;
  meta(url: string, action: "set" | "clear", fields: MirrorMetaFields): Promise<unknown>;
  recheck(url: string): Promise<AdminRecheckResponse | null>;
  replace(from: string, to: string | undefined, action: "add" | "remove"): Promise<unknown>;
  restore(dirName: string): Promise<unknown>;
}

type ProgressSink = (progress: StreamProgress) => void;

/**
 * 后台总览的加载与缓存决策：
 * - 加载中直接返回（不叠加请求）；
 * - 已有数据且未强制时保持（写操作后的刷新由调用方传 force）；
 * - 失败时保留旧数据（有数据仍算 ready），没有数据才进入 error。
 */
export async function loadOverviewIfNeeded(
  state: MirrorAdminState,
  deps: MirrorAdminDeps,
  force = false,
  onProgress?: ProgressSink
): Promise<MirrorAdminState> {
  if (!force && state.overview !== null) return state;
  if (state.overviewState === "loading") return state;
  const next: MirrorAdminState = { ...state, overviewState: "loading" };
  try {
    const overview = await deps.fetchOverview(onProgress);
    return { ...next, overview, overviewState: "ready", overviewError: null };
  } catch (error) {
    const overviewError = errorMessageOf(error, m["common.unknown_error"]());
    return {
      ...next,
      overviewError,
      overviewState: state.overview === null ? "error" : "ready",
    };
  }
}

/** 行内编辑卡的展开切换：同表再点收起，展开时确保总览已加载。 */
export async function toggleAdminEdit(
  state: MirrorAdminState,
  deps: MirrorAdminDeps,
  url: string,
  onProgress?: ProgressSink
): Promise<MirrorAdminState> {
  const expandedUrl = state.expandedUrl === url ? null : url;
  const next = { ...state, expandedUrl };
  if (expandedUrl !== null) {
    return loadOverviewIfNeeded(next, deps, false, onProgress);
  }
  return next;
}

/** 幂等展开（授权图标点击用）：已展开时保持展开。 */
export async function openAdminEdit(
  state: MirrorAdminState,
  deps: MirrorAdminDeps,
  url: string,
  onProgress?: ProgressSink
): Promise<MirrorAdminState> {
  return loadOverviewIfNeeded({ ...state, expandedUrl: url }, deps, false, onProgress);
}

/** 收起指定表的编辑卡（该表被移出清单时用）。 */
export function collapseAdminEdit(state: MirrorAdminState, url: string): MirrorAdminState {
  if (state.expandedUrl !== url) return state;
  return { ...state, expandedUrl: null };
}

/** 清单加载：成功进 ready，失败落 AsyncState 失败态并保留 fallback 列表。 */
export async function loadMirrorList(
  deps: MirrorAdminDeps,
  cacheBust: boolean,
  onProgress?: ProgressSink,
  fallback: MirrorTableItem[] = []
): Promise<{ listState: AsyncState<MirrorTableItem[]>; tables: MirrorTableItem[] }> {
  try {
    const tables = await deps.loadTables(cacheBust, onProgress);
    return { listState: { phase: "ready", data: tables }, tables };
  } catch (error) {
    return { listState: toFailure(error), tables: fallback };
  }
}

/** 单表页回退取健康信息：没有 Worker 注入时拉清单按 dir_name 找 stale 条目，拿不到返回 null。 */
export async function resolveMirrorHealth(
  deps: MirrorAdminDeps,
  dirName: string
): Promise<MirrorTableHealth | null> {
  try {
    const item = (await deps.loadTables(false)).find((entry) => entry.dir_name === dirName);
    if (item?.status !== "stale") return null;
    return {
      status: item.status,
      ...(item.last_success === undefined ? {} : { last_success: item.last_success }),
      ...(item.reason === undefined ? {} : { reason: item.reason }),
    };
  } catch {
    return null;
  }
}

/** 治理动作的执行环境：页面把当前状态、列表与外泄回调打包，外壳与专用函数共用。 */
export interface AdminContext {
  state: MirrorAdminState;
  deps: MirrorAdminDeps;
  tables: MirrorTableItem[];
  onTables?: (tables: MirrorTableItem[]) => void;
  onProgress?: ProgressSink;
}

/** 治理动作描述：经 deps 的端点调用、成功文案、刷新范围与乐观更新。 */
export interface AdminMutationSpec {
  call(deps: MirrorAdminDeps): Promise<unknown>;
  okText: string;
  reloadOverview?: boolean;
  /** 端点成功后、重拉清单前对列表的乐观更新，立即经 onTables 外泄。 */
  patchTables?: (tables: MirrorTableItem[]) => MirrorTableItem[];
  /** 成功后对状态的局部更新（如收起编辑卡），在重拉总览之前应用。 */
  patchState?: (state: MirrorAdminState) => MirrorAdminState;
}

/** 治理动作结果：整份新状态与重拉后的列表，页面整体替换。 */
export interface AdminMutationResult {
  state: MirrorAdminState;
  tables: MirrorTableItem[];
  ok: boolean;
}

/**
 * 治理动作的串行外壳：忙时拒绝；端点成功后依次做乐观更新、重拉清单、
 * 局部状态更新与可选的总览重拉，失败翻译错误并保留旧列表。
 */
export async function runAdminMutation(
  ctx: AdminContext,
  spec: AdminMutationSpec
): Promise<AdminMutationResult> {
  const { state, deps, tables } = ctx;
  if (state.busy) return { state, tables, ok: false };
  const busy: MirrorAdminState = { ...state, busy: true, notice: null };
  try {
    await spec.call(deps);
    const patched = spec.patchTables?.(tables) ?? tables;
    if (spec.patchTables) ctx.onTables?.(patched);
    const reloaded = await deps.loadTables(true, ctx.onProgress);
    ctx.onTables?.(reloaded);
    const settled: MirrorAdminState = {
      ...busy,
      busy: false,
      notice: { kind: "ok", text: spec.okText },
    };
    const local = spec.patchState?.(settled) ?? settled;
    const next = spec.reloadOverview
      ? await loadOverviewIfNeeded(local, deps, true, ctx.onProgress)
      : local;
    return { state: next, tables: reloaded, ok: true };
  } catch (error) {
    return {
      state: {
        ...busy,
        busy: false,
        notice: { kind: "error", text: errorMessageOf(error, m["admin.misc.action_failed"]()) },
      },
      tables,
      ok: false,
    };
  }
}

/** 授权切换：乐观更新列表的 protected 标记。 */
export function authorizeTable(
  ctx: AdminContext,
  item: MirrorTableItem,
  action: "add" | "remove",
  okText: string
): Promise<AdminMutationResult> {
  return runAdminMutation(ctx, {
    call: async (d) => {
      await d.authorize(sourceUrlOf(item), item.dir_name, action);
    },
    okText,
    patchTables: (list) => setTableProtected(list, item.url, action === "add"),
  });
}

/** 禁用：列表移除该行、收起其编辑卡、重拉总览。 */
export function disableTable(
  ctx: AdminContext,
  item: MirrorTableItem,
  note: string,
  okText: string
): Promise<AdminMutationResult> {
  return runAdminMutation(ctx, {
    call: async (d) => {
      await d.disable(sourceUrlOf(item), item.dir_name, "add", note === "" ? undefined : note);
    },
    okText,
    patchTables: (list) => removeTableByUrl(list, item.url),
    patchState: (next) => collapseAdminEdit(next, item.url),
    reloadOverview: true,
  });
}

/** 元数据写入：成功后收起编辑卡并重拉总览。 */
export function saveTableMeta(
  ctx: AdminContext,
  item: MirrorTableItem,
  action: "set" | "clear",
  fields: MirrorMetaFields,
  okText: string
): Promise<AdminMutationResult> {
  return runAdminMutation(ctx, {
    call: async (d) => {
      await d.meta(sourceUrlOf(item), action, fields);
    },
    okText,
    patchState: (next) => ({ ...next, expandedUrl: null }),
    reloadOverview: true,
  });
}

/** 用户删除（非治理）：删表并写提示，重拉清单与登录态刷新由页面按 ok 接力。 */
export async function deleteMirrorTable(
  state: MirrorAdminState,
  deps: MirrorAdminDeps,
  dirName: string,
  texts: { ok: string; fail: string }
): Promise<{ state: MirrorAdminState; ok: boolean }> {
  const pending: MirrorAdminState = { ...state, notice: null };
  try {
    await deps.submitDelete(dirName);
    return { state: { ...pending, notice: { kind: "ok", text: texts.ok } }, ok: true };
  } catch (error) {
    return {
      state: { ...pending, notice: { kind: "error", text: errorMessageOf(error, texts.fail) } },
      ok: false,
    };
  }
}

/** 重抓派发：异步派发只写提示，不重拉清单；派发结果 null 按 fail 处理。 */
export async function recheckMirrorTable(
  state: MirrorAdminState,
  deps: MirrorAdminDeps,
  url: string,
  texts: { ok: string; fail: string }
): Promise<MirrorAdminState> {
  const pending: MirrorAdminState = { ...state, notice: null };
  try {
    const result = await deps.recheck(url);
    return {
      ...pending,
      notice:
        result === null ? { kind: "error", text: texts.fail } : { kind: "ok", text: texts.ok },
    };
  } catch (error) {
    return { ...pending, notice: { kind: "error", text: errorMessageOf(error, texts.fail) } };
  }
}
