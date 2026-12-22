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
  runAdminMutation,
  toggleAdminEdit,
  type MirrorAdminDeps,
} from "./mirror-admin";

import type { AdminOverview } from "#lib/data/api/mirror-admin-api.js";

/**
 * 管理区状态转移的行为锁定测试：每条路径对应页面内实现的一条分支
 * （总览缓存决策、写操作串行外壳、编辑卡展开、各治理动作的端点接线）。
 * 改语义前先确认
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

function makeDeps(error?: Error): MirrorAdminDeps & {
  getCalls: () => number;
  called: () => string[];
} {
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
  it("成功进入 ready 并带数据", async () => {
    const result = await loadMirrorList(makeDeps(), false);
    expect(result.listState.phase).toBe("ready");
    expect(result.tables).toBe(reloaded);
  });

  it("失败落入失败态", async () => {
    const deps = makeDeps();
    deps.loadTables = () => Promise.reject(new Error("net"));
    const result = await loadMirrorList(deps, true);
    expect(result.listState.phase).toBe("error");
  });
});

describe("runAdminMutation 写操作串行外壳", () => {
  it("成功：设 ok 提示、重拉清单并返回 true", async () => {
    let ran = false;
    const deps = makeDeps();
    const result = await runAdminMutation(initialMirrorAdminState(), deps, [item], {
      call: () => {
        ran = true;
        return Promise.resolve();
      },
      okText: "已保存",
    });
    expect(ran).toBe(true);
    expect(result.ok).toBe(true);
    expect(result.state.busy).toBe(false);
    expect(result.state.notice).toEqual({ kind: "ok", text: "已保存" });
    expect(result.tables).toBe(reloaded);
    expect(deps.called()).toEqual(["loadTables"]);
  });

  it("失败：翻译错误消息、保留旧列表并返回 false", async () => {
    const result = await runAdminMutation(initialMirrorAdminState(), makeDeps(), [item], {
      call: () => Promise.reject(new Error("boom")),
      okText: "ok",
    });
    expect(result.ok).toBe(false);
    expect(result.state.notice).toEqual({ kind: "error", text: "boom" });
    expect(result.state.busy).toBe(false);
    expect(result.tables).toEqual([item]);
  });

  it("忙时拒绝：状态不变、动作不执行、不重拉", async () => {
    let ran = false;
    const deps = makeDeps();
    const busy = { ...initialMirrorAdminState(), busy: true };
    const result = await runAdminMutation(busy, deps, [item], {
      call: () => {
        ran = true;
        return Promise.resolve();
      },
      okText: "ok",
    });
    expect(result.ok).toBe(false);
    expect(ran).toBe(false);
    expect(result.state).toBe(busy);
    expect(deps.called()).toEqual([]);
  });

  it("旧提示在成功后被替换、失败后翻译为错误", async () => {
    const withNotice = {
      ...initialMirrorAdminState(),
      notice: { kind: "ok" as const, text: "旧" },
    };
    const ok = await runAdminMutation(withNotice, makeDeps(), [], {
      call: () => Promise.resolve(),
      okText: "新",
    });
    expect(ok.state.notice).toEqual({ kind: "ok", text: "新" });
    const failed = await runAdminMutation(withNotice, makeDeps(), [], {
      call: () => Promise.reject(new Error("boom")),
      okText: "新",
    });
    expect(failed.state.notice).toEqual({ kind: "error", text: "boom" });
  });

  it("乐观更新先外泄、重拉结果再外泄，顺序固定", async () => {
    const seen: MirrorTableItem[][] = [];
    const result = await runAdminMutation(
      initialMirrorAdminState(),
      makeDeps(),
      [item],
      {
        call: () => Promise.resolve(),
        okText: "ok",
        patchTables: (tables) => tables.filter((t) => t.url !== item.url),
      },
      { onTables: (next) => seen.push(next) }
    );
    expect(seen).toEqual([[], reloaded]);
    expect(result.tables).toBe(reloaded);
  });

  it("局部状态更新在重拉总览之前应用且不被外壳覆盖", async () => {
    const deps = makeDeps();
    const expanded = { ...initialMirrorAdminState(), expandedUrl: item.url };
    const result = await runAdminMutation(expanded, deps, [item], {
      call: () => Promise.resolve(),
      okText: "ok",
      patchState: (next) => ({ ...next, expandedUrl: null }),
      reloadOverview: true,
    });
    expect(result.state.expandedUrl).toBeNull();
    expect(result.state.overviewState).toBe("ready");
    expect(result.state.overview).toBe(overview);
    expect(deps.getCalls()).toBe(1);
  });
});

describe("治理动作的端点接线", () => {
  it("authorize：走源 URL，乐观置 protected", async () => {
    const deps = makeDeps();
    const withFrom: MirrorTableItem = { ...item, url_from: "https://src.example/x.json" };
    const seen: MirrorTableItem[][] = [];
    const result = await authorizeTable(
      initialMirrorAdminState(),
      deps,
      [withFrom],
      withFrom,
      "add",
      "已授权",
      { onTables: (next) => seen.push(next) }
    );
    expect(deps.called()).toEqual(["authorize", "loadTables"]);
    expect(seen[0]?.[0]?.protected).toBe(true);
    expect(result.state.notice).toEqual({ kind: "ok", text: "已授权" });
  });

  it("disable：列表移除、编辑卡收起、总览重拉", async () => {
    const deps = makeDeps();
    const expanded = { ...initialMirrorAdminState(), expandedUrl: item.url };
    const result = await disableTable(expanded, deps, [item], item, "备注", "已禁用");
    expect(deps.called()).toEqual(["disable", "loadTables"]);
    expect(deps.getCalls()).toBe(1);
    expect(result.state.expandedUrl).toBeNull();
    expect(result.tables).toBe(reloaded);
    expect(result.state.notice).toEqual({ kind: "ok", text: "已禁用" });
  });

  it("recheck：null 落 error、异常翻译错误，均不重拉清单", async () => {
    const deps = makeDeps();
    const ok = await recheckMirrorTable(initialMirrorAdminState(), deps, item.url, {
      ok: "已派发",
      fail: "派发失败",
    });
    expect(ok.notice).toEqual({ kind: "error", text: "派发失败" });
    deps.recheck = () => Promise.reject(new Error("boom"));
    const failed = await recheckMirrorTable(ok, deps, item.url, { ok: "已派发", fail: "x" });
    expect(failed.notice).toEqual({ kind: "error", text: "boom" });
    expect(deps.called()).not.toContain("loadTables");
  });

  it("delete：成功写 ok、失败翻译错误，不动清单", async () => {
    const deps = makeDeps();
    const ok = await deleteMirrorTable(initialMirrorAdminState(), deps, "[a] A", {
      ok: "已删除",
      fail: "删除失败",
    });
    expect(ok.ok).toBe(true);
    expect(ok.state.notice).toEqual({ kind: "ok", text: "已删除" });
    deps.submitDelete = () => Promise.reject(new Error("boom"));
    const failed = await deleteMirrorTable(ok.state, deps, "[a] A", {
      ok: "已删除",
      fail: "删除失败",
    });
    expect(failed.ok).toBe(false);
    expect(failed.state.notice).toEqual({ kind: "error", text: "boom" });
    expect(deps.called()).not.toContain("loadTables");
  });
});
