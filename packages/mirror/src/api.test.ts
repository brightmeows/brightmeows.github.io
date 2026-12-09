import { describe, expect, it } from "vitest";

import {
  narrowAdd,
  narrowAdminMutation,
  narrowAdminOverview,
  narrowDelete,
  narrowFetchStatus,
  narrowMe,
  narrowPreview,
  narrowRemovedEntries,
  narrowRestore,
  narrowSharedCheckId,
  narrowSharedRemoved,
  type AdminOverviewResponse,
} from "./api.js";

/**
 * 契约校验语义锁定：严格整体校验（形状不符返回 null，无字段级兜底）、
 * 可空与可选的区分、端点级 total 字段。旧兜底语义（缺失回落入参）已随
 * 全量响应撤销；Worker 与站点原子同发，形状不符即协议漂移，走错误路径。
 */

describe("narrowMe", () => {
  it("匿名（login null）返回 null", () => {
    expect(narrowMe({ login: null, role: null, used: 0, limit: 50, remaining: 50 })).toBeNull();
  });

  it("登录态逐字段取出，role 为 null 时视图回 user", () => {
    expect(narrowMe({ login: "meow", role: null, used: 3, limit: 50, remaining: 47 })).toEqual({
      login: "meow",
      role: "user",
      used: 3,
      limit: 50,
      remaining: 47,
    });
    expect(narrowMe({ login: "meow", role: "admin", used: 0, limit: 50, remaining: 50 })).toEqual({
      login: "meow",
      role: "admin",
      used: 0,
      limit: 50,
      remaining: 50,
    });
  });

  it("缺字段或类型漂移整体失败", () => {
    expect(narrowMe({ login: "meow", limit: 50 })).toBeNull();
    expect(
      narrowMe({ login: "meow", role: "admin", used: 0, limit: 50, remaining: "50" })
    ).toBeNull();
    expect(narrowMe(null)).toBeNull();
  });
});

describe("镜像表用户操作", () => {
  it("preview 逐字段校验，缺失回 null 不再回落入参", () => {
    expect(
      narrowPreview({ url: "https://x", headerUrl: "https://h", name: "n", symbol: "s" })
    ).toEqual({ url: "https://x", headerUrl: "https://h", name: "n", symbol: "s" });
    expect(narrowPreview({ url: "https://x", headerUrl: "https://h", name: "n" })).toBeNull();
    expect(narrowPreview(null)).toBeNull();
  });

  it("add 缺 requestId 整体失败", () => {
    expect(narrowAdd({ requestId: "r1", url: "https://x", remaining: 9 })).toEqual({
      requestId: "r1",
      url: "https://x",
      remaining: 9,
    });
    expect(narrowAdd({ url: "https://x", remaining: 9 })).toBeNull();
  });

  it("delete 与 restore 全量字段", () => {
    expect(narrowDelete({ dirName: "d", trashPrefix: "trash/t/d/", remaining: 8 })).toEqual({
      dirName: "d",
      trashPrefix: "trash/t/d/",
      remaining: 8,
    });
    expect(narrowDelete({ dirName: "d", remaining: 8 })).toBeNull();
    expect(narrowRestore({ dirName: "d", restoredObjects: 2, remaining: 8 })).toEqual({
      dirName: "d",
      restoredObjects: 2,
      remaining: 8,
    });
    expect(narrowRestore({ dirName: "d", remaining: 8 })).toBeNull();
  });

  it("fetchStatus：message 可空、state 封闭词表", () => {
    expect(
      narrowFetchStatus({
        id: "r1",
        url: "https://x",
        state: "done",
        message: null,
        updated_at: "2026-12-09T00:00:00Z",
      })
    ).toEqual({
      id: "r1",
      url: "https://x",
      state: "done",
      message: null,
      updated_at: "2026-12-09T00:00:00Z",
    });
    expect(
      narrowFetchStatus({
        id: "r1",
        url: "https://x",
        state: "unknown",
        message: null,
        updated_at: "2026-12-09T00:00:00Z",
      })
    ).toBeNull();
    expect(
      narrowFetchStatus({
        id: "r1",
        url: "https://x",
        state: "done",
        updated_at: "2026-12-09T00:00:00Z",
      })
    ).toBeNull();
  });

  it("removed：条目缺必须字段整体失败（不再跳条目）", () => {
    const entries = [{ dir_name: "d", url: "https://x", removed_at: "t", author: "a" }];
    expect(narrowRemovedEntries({ entries })).toEqual(entries);
    expect(narrowRemovedEntries({ entries: [{ dir_name: "d", url: "https://x" }] })).toBeNull();
    expect(narrowRemovedEntries({})).toBeNull();
  });
});

describe("narrowAdminOverview", () => {
  const overview: AdminOverviewResponse = {
    counts: {
      authorized: 0,
      disabled: 0,
      replace: 0,
      meta: 0,
      added: 0,
      removed: 0,
      trash: 0,
    },
    authorized: [{ url: "u", author: "a", authorized_at: "t", dir_name: "d" }],
    disabled: [{ url: "u", author: "a", disabled_at: "t", note: "n" }],
    replace: [{ from: "f", to: "t2", author: "a", updated_at: "t" }],
    meta: [{ url: "u", updated_at: "t", tag1: "1" }],
    added: [{ id: "i", url: "u", author: "a", role: "user", added_at: "t" }],
    removed: [
      {
        url: "u",
        dir_name: "d",
        author: "a",
        role: "admin",
        removed_at: "t",
        trash_prefix: "trash/t/d/",
      },
    ],
    audit: [
      {
        at: "t",
        actor: "a",
        role: "user",
        action: "authorize",
        url: "u",
        count: 2,
      },
    ],
    trash: [{ trash_prefix: "trash/t/d/", dir_name: "d", stamp: "t", uploaded: 1 }],
  };

  it("全量总览逐段取出，行级可选键随数据在场", () => {
    expect(narrowAdminOverview(overview)).toEqual(overview);
  });

  it("行级可选键缺失不产键，仍通过", () => {
    const sparse: AdminOverviewResponse = {
      ...overview,
      authorized: [{ url: "u", author: "a", authorized_at: "t" }],
      meta: [{ url: "u", updated_at: "t" }],
      audit: [{ at: "t", actor: "a", role: "user", action: "remove" }],
    };
    expect(narrowAdminOverview(sparse)).toEqual(sparse);
  });

  it("任一段形状不符整体失败", () => {
    expect(narrowAdminOverview({ ...overview, counts: { authorized: 0 } })).toBeNull();
    expect(
      narrowAdminOverview({
        ...overview,
        audit: [{ at: "t", actor: "a", role: "user", action: "mystery" }],
      })
    ).toBeNull();
    expect(
      narrowAdminOverview({
        ...overview,
        added: [{ id: "i", url: "u", author: "a", role: "root", added_at: "t" }],
      })
    ).toBeNull();
    expect(narrowAdminOverview(null)).toBeNull();
  });

  it("站长写操作响应全量字段（restoredObjects 恒在场）", () => {
    expect(narrowAdminMutation({ ok: true, restoredObjects: 0 })).toEqual({
      ok: true,
      restoredObjects: 0,
    });
    expect(narrowAdminMutation({ ok: true })).toBeNull();
    expect(narrowAdminMutation({ ok: false, restoredObjects: 3 })).toEqual({
      ok: false,
      restoredObjects: 3,
    });
  });
});

describe("共享表端点", () => {
  it("check-id 布尔逐字段校验", () => {
    expect(narrowSharedCheckId({ id: "x", available: true, wasAliased: false })).toEqual({
      id: "x",
      available: true,
      wasAliased: false,
    });
    expect(narrowSharedCheckId({ id: "x", available: 1, wasAliased: false })).toBeNull();
    expect(narrowSharedCheckId({})).toBeNull();
  });

  it("removed 条目全字段", () => {
    const entries = [{ id: "x", name: "n", removed_at: "t", author: "a" }];
    expect(narrowSharedRemoved({ entries })).toEqual(entries);
    expect(
      narrowSharedRemoved({ entries: [{ id: "x", removed_at: "t", author: "a" }] })
    ).toBeNull();
    expect(narrowSharedRemoved({ entries: [] })).toEqual([]);
  });
});
