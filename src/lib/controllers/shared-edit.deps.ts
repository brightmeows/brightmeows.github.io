/**
 * 共享表三页（列表、新建、查看编辑）的取数依赖装配：把 auth store、
 * 新建种子 store 与 shared-api 端点接成 SharedEditDeps。
 * 路由组件只 import 这一份，不直接触碰 data 层；纯函数 shared-edit.ts
 * 经依赖注入保持可测。
 */

import type { SharedEditDeps } from "./shared-edit";

import {
  fetchSharedCheckId,
  loadSharedTables,
  submitSharedCreate,
  submitSharedDelete,
  submitSharedRename,
  submitSharedSave,
} from "#lib/data/api/shared-api.js";
import { auth } from "#lib/data/store/auth-store.svelte.js";
import { sharedNewSeed } from "#lib/data/store/shared-new.svelte.js";

/** 共享表域的取数依赖真实现。 */
export const sharedEditDeps: SharedEditDeps = {
  auth: {
    ensureLoaded: () => auth.ensureLoaded(),
    login: () => auth.user?.login ?? null,
  },
  loadTables: (cacheBust, onProgress) => loadSharedTables(undefined, { cacheBust, onProgress }),
  findInList: async (id, cacheBust) => {
    const items = await loadSharedTables(undefined, { cacheBust });
    return items.find((entry) => entry.id === id) ?? null;
  },
  checkId: fetchSharedCheckId,
  takeSeed: () => sharedNewSeed.take(),
  create: submitSharedCreate,
  save: submitSharedSave,
  rename: submitSharedRename,
  remove: submitSharedDelete,
};
