import type { MirrorTableItem } from "@brightmeows/mirror/types";
import { describe, expect, it } from "vitest";

import {
  authorizeTable,
  collapseAdminEdit,
  deleteMirrorTable,
  disableTable,
  initialMirrorAdminState,
  loadMirrorList,
  loadOverviewIfNeeded,
  openAdminEdit,
  recheckMirrorTable,
  resolveMirrorPageMeta,
  runAdminMutation,
  toggleAdminEdit,
  type AdminContext,
  type MirrorAdminDeps,
} from "./mirror-admin";

import type { AdminOverview } from "#lib/data/api/mirror-admin-api.js";
import { setTableProtected } from "#lib/utils/mirror-tables.js";

/**
 * 管理区状态转移的行为锁定测试：每条路径对应页面内实现的一条分支
 * （总览缓存决策、写操作串行外壳、编辑卡展开）。改语义前先确认
 * 这不是在改对外行为。
 */

const overview: AdminOverview = {
  counts: {
    authorized: 1,
    disabled: 0,
    replace: 0,
    meta: 0,
    added: 0,
    removed: 0,
    trash: 0,
  },
  authorized: [],
  disabled: [],
  replace: [],
  meta: [],
  added: [],
  removed: [],
  audit: [],
  trash: [],
};

const item: MirrorTableItem = { name: "表 A", url: "https://a.example/x.json", dir_name: "[a] A" };
const reloaded: MirrorTableItem[] = [{ name: "表 B", url: "https://b.example/y.json" }];

function makeDeps(
  error?: Error
): MirrorAdminDeps & { getCalls: () => number; called: () => string[] } {
  let calls = 0;
  const called: string[] = [];
  const record = (name: string) => (): Promise<null> => {
    called.push(name);
    return Promise.resolve(null);
  };
  const deps: MirrorAdminDeps & { getCalls: () => number; called: () => string[] } = {
    fetchOverview: () => {
      calls += 1;
      if (error) return Promise.reject(error);
      return Promise.resolve(overview);
    },
    loadTables: () => {
      called.push("loadTables");
      return Promise.resolve(reloaded);
    },
    submitDelete: record("submitDelete"),
    authorize: record("authorize"),
    disable: record("disable"),
    meta: record("meta"),
    recheck: record("recheck"),
    replace: record("replace"),
    restore: record("restore"),
    getCalls: () => calls,
    called: () => called,
  };
  return deps;
}

function makeCtx(
  deps: MirrorAdminDeps,
  state = initialMirrorAdminState(),
  tables: MirrorTableItem[] = [item]
): AdminContext {
  return { state, deps, tables };
}

describe("loadOverviewIfNeeded 总览缓存决策", () => {
  it("idle 首次加载进入 ready 并带数据", async () => {
    const deps = makeDeps();
    const state = await loadOverviewIfNeeded(initialMirrorAdminState(), deps);
    expect(state.overviewState).toBe("ready");
    expect(state.overview).toBe(overview);
    expect(state.overviewError).toBeNull();
    expect(deps.getCalls()).toBe(1);
  });

  it("已有数据且未强制：不重复请求", async () => {
    const deps = makeDeps();
    const ready = await loadOverviewIfNeeded(initialMirrorAdminState(), deps);
    const again = await loadOverviewIfNeeded(ready, deps);
    expect(again).toBe(ready);
    expect(deps.getCalls()).toBe(1);
  });

  it("强制刷新绕过缓存", async () => {
    const deps = makeDeps();
    const ready = await loadOverviewIfNeeded(initialMirrorAdminState(), deps);
    await loadOverviewIfNeeded(ready, deps, true);
    expect(deps.getCalls()).toBe(2);
  });

  it("加载中不叠加请求", async () => {
    const deps = makeDeps();
    const loading = { ...initialMirrorAdminState(), overviewState: "loading" as const };
    const state = await loadOverviewIfNeeded(loading, deps);
    expect(state).toBe(loading);
    expect(deps.getCalls()).toBe(0);
  });

  it("无数据时失败进入 error 并记错误", async () => {
    const state = await loadOverviewIfNeeded(initialMirrorAdminState(), makeDeps(new Error("x")));
    expect(state.overviewState).toBe("error");
    expect(state.overviewError).toBe("x");
    expect(state.overview).toBeNull();
  });

  it("有数据时失败保持 ready（旧数据仍可用）并记错误", async () => {
    const deps = makeDeps();
    const ready = await loadOverviewIfNeeded(initialMirrorAdminState(), deps);
    deps.fetchOverview = () => Promise.reject(new Error("y"));
    const state = await loadOverviewIfNeeded(ready, deps, true);
    expect(state.overviewState).toBe("ready");
    expect(state.overview).toBe(overview);
    expect(state.overviewError).toBe("y");
  });
});

describe("编辑卡展开", () => {
  it("toggle：同表再点收起、异表切换、展开时加载总览", async () => {
    const deps = makeDeps();
    const base = initialMirrorAdminState();
    const opened = await toggleAdminEdit(base, deps, "u1");
    expect(opened.expandedUrl).toBe("u1");
    expect(opened.overviewState).toBe("ready");
    const switched = await toggleAdminEdit(opened, deps, "u2");
    expect(switched.expandedUrl).toBe("u2");
    const closed = await toggleAdminEdit(opened, deps, "u1");
    expect(closed.expandedUrl).toBeNull();
  });

  it("open 幂等：已展开时保持展开", async () => {
    const deps = makeDeps();
    const opened = await toggleAdminEdit(initialMirrorAdminState(), deps, "u1");
    const kept = await openAdminEdit(opened, deps, "u1");
    expect(kept.expandedUrl).toBe("u1");
  });

  it("collapse：只收起匹配的表", () => {
    const state = { ...initialMirrorAdminState(), expandedUrl: "u1" };
    expect(collapseAdminEdit(state, "u2")).toBe(state);
    expect(collapseAdminEdit(state, "u1").expandedUrl).toBeNull();
  });
});

describe("loadMirrorList 清单加载", () => {
  it("成功进 ready；失败落失败态并保留传入的旧列表", async () => {
    const ok = await loadMirrorList(makeDeps(), false);
    expect(ok.listState.phase).toBe("ready");
    expect(ok.tables).toBe(reloaded);
    const deps = makeDeps();
    deps.loadTables = () => Promise.reject(new Error("net"));
    const failed = await loadMirrorList(deps, true, undefined, [item]);
    expect(failed.listState.phase).toBe("error");
    expect(failed.tables).toEqual([item]);
  });
});

describe("runAdminMutation 写操作串行外壳", () => {
  it("成功：乐观更新先外泄、重拉结果再外泄，写 ok 提示", async () => {
    const deps = makeDeps();
    const seen: MirrorTableItem[][] = [];
    const result = await runAdminMutation(
      { ...makeCtx(deps), onTables: (next) => seen.push(next) },
      {
        call: (d) => d.authorize("u", "d", "add"),
        okText: "已授权",
        patchTables: (list) => setTableProtected(list, item.url, true),
      }
    );
    expect(deps.called()).toEqual(["authorize", "loadTables"]);
    expect(seen[0]?.[0]?.protected).toBe(true);
    expect(seen[1]).toBe(reloaded);
    expect(result.state.busy).toBe(false);
    expect(result.state.notice).toEqual({ kind: "ok", text: "已授权" });
    expect(result.tables).toBe(reloaded);
    expect(result.ok).toBe(true);
  });

  it("失败：翻译错误、保留旧列表；忙时拒绝：不调端点、不重拉", async () => {
    const deps = makeDeps();
    const failed = await runAdminMutation(makeCtx(deps), {
      call: () => Promise.reject(new Error("boom")),
      okText: "ok",
    });
    expect(failed.ok).toBe(false);
    expect(failed.state.notice).toEqual({ kind: "error", text: "boom" });
    expect(failed.tables).toEqual([item]);
    const busy = { ...initialMirrorAdminState(), busy: true };
    const rejected = await runAdminMutation(makeCtx(deps, busy), {
      call: (d) => d.replace("a", "b", "add"),
      okText: "ok",
    });
    expect(rejected.ok).toBe(false);
    expect(rejected.state).toBe(busy);
    expect(deps.called()).toEqual([]);
  });

  it("局部状态更新在重拉总览之前应用且随整 state 返回，不被外壳覆盖", async () => {
    const deps = makeDeps();
    const expanded = {
      ...initialMirrorAdminState(),
      expandedUrl: item.url,
      notice: { kind: "ok" as const, text: "旧" },
    };
    const result = await runAdminMutation(makeCtx(deps, expanded), {
      call: (d) => d.disable("u", "d", "add"),
      okText: "新",
      patchState: (next) => collapseAdminEdit(next, item.url),
      reloadOverview: true,
    });
    expect(result.state.expandedUrl).toBeNull();
    expect(result.state.notice).toEqual({ kind: "ok", text: "新" });
    expect(result.state.overviewState).toBe("ready");
    expect(result.state.overview).toBe(overview);
    expect(deps.getCalls()).toBe(1);
  });
});

describe("专用动作的端点接线", () => {
  it("authorize 走源 URL 并乐观置 protected；disable 移除列表、收起编辑卡、重拉总览", async () => {
    const deps = makeDeps();
    const withFrom: MirrorTableItem = { ...item, url_from: "https://src.example/x.json" };
    const seen: MirrorTableItem[][] = [];
    await authorizeTable(
      {
        ...makeCtx(deps, initialMirrorAdminState(), [withFrom]),
        onTables: (next) => seen.push(next),
      },
      withFrom,
      "add",
      "已授权"
    );
    expect(seen[0]?.[0]?.protected).toBe(true);
    const expanded = { ...initialMirrorAdminState(), expandedUrl: item.url };
    const disabled = await disableTable(makeCtx(deps, expanded), item, "备注", "已禁用");
    expect(disabled.state.expandedUrl).toBeNull();
    expect(disabled.state.overviewState).toBe("ready");
    expect(deps.called()).toEqual(["authorize", "loadTables", "disable", "loadTables"]);
  });

  it("delete 与 recheck 只写提示不重拉清单；recheck 的 null 落 fail", async () => {
    const deps = makeDeps();
    const deleted = await deleteMirrorTable(initialMirrorAdminState(), deps, "[a] A", {
      ok: "已删除",
      fail: "删除失败",
    });
    expect(deleted.ok).toBe(true);
    expect(deleted.state.notice).toEqual({ kind: "ok", text: "已删除" });
    const rechecked = await recheckMirrorTable(deleted.state, deps, item.url, {
      ok: "已派发",
      fail: "派发失败",
    });
    expect(rechecked.notice).toEqual({ kind: "error", text: "派发失败" });
    deps.recheck = () => Promise.reject(new Error("boom"));
    const thrown = await recheckMirrorTable(rechecked, deps, item.url, {
      ok: "已派发",
      fail: "派发失败",
    });
    expect(thrown.notice).toEqual({ kind: "error", text: "boom" });
    expect(deps.called()).toEqual(["submitDelete", "recheck"]);
  });
});

describe("resolveMirrorPageMeta", () => {
  it("按 dir_name 找到条目并返回健康与来源链接；找不到或加载失败返回 null", async () => {
    const deps = makeDeps();
    deps.loadTables = () =>
      Promise.resolve([
        {
          name: "表 A",
          url: "https://a.example/x.json",
          dir_name: "[a] A",
          status: "stale",
          last_success: "2026-06-12T21:44:59.000Z",
          reason: "network",
        },
      ]);
    expect(await resolveMirrorPageMeta(deps, "[a] A")).toEqual({
      health: {
        status: "stale",
        last_success: "2026-06-12T21:44:59.000Z",
        reason: "network",
      },
      url_from: "https://a.example/x.json",
    });
    expect(await resolveMirrorPageMeta(deps, "[missing]")).toBeNull();
    deps.loadTables = () => Promise.reject(new Error("boom"));
    expect(await resolveMirrorPageMeta(deps, "[a] A")).toBeNull();
  });
});
