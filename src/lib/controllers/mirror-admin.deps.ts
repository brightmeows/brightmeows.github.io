/**
 * 镜像列表页治理依赖的装配：把 data 层端点接成 MirrorAdminDeps。
 * 路由组件只 import 这一份，不直接触碰 #lib/data/api；纯函数
 * mirror-admin.ts 经依赖注入保持可测。
 */

import type { MirrorAdminDeps } from "./mirror-admin";

import {
  adminAuthorize,
  adminDisable,
  adminMeta,
  adminRecheck,
  adminReplace,
  adminRestore,
  fetchAdminOverview,
} from "#lib/data/api/mirror-admin-api.js";
import { loadMirrorTables } from "#lib/data/api/mirror-table-loader.js";
import { submitDelete } from "#lib/data/api/mirror-user-api.js";

const TABLES_JSON_PATH = "/bms/table/mirror/tables.json";
const BASE_ROUTE = "bms/table/mirror";

/** 镜像列表页的治理依赖真实现。 */
export const mirrorAdminDeps: MirrorAdminDeps = {
  fetchOverview: (onProgress) => fetchAdminOverview(onProgress),
  loadTables: (cacheBust, onProgress) =>
    loadMirrorTables(TABLES_JSON_PATH, BASE_ROUTE, { cacheBust, onProgress }),
  submitDelete,
  authorize: adminAuthorize,
  disable: (url, dirName, action, note) => adminDisable(url, dirName, action, note),
  meta: adminMeta,
  recheck: adminRecheck,
  replace: adminReplace,
  restore: adminRestore,
};
