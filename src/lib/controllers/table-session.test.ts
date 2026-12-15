import { describe, expect, it } from "vitest";

import { resolveTableSession, type TableSessionInput } from "./table-session.js";

const base: TableSessionInput = {
  kind: "self",
  editIntent: false,
  copyIntent: false,
  canWrite: false,
  isNew: false,
};

describe("resolveTableSession", () => {
  it("无意图归查看态，来源类型透传", () => {
    for (const kind of ["self", "mirror", "shared"] as const) {
      expect(resolveTableSession({ ...base, kind })).toEqual({
        session: "view",
        kind,
        canWrite: false,
      });
    }
  });

  it("编辑意图归编辑态，写资格观察透传", () => {
    expect(
      resolveTableSession({ ...base, kind: "self", editIntent: true, canWrite: true })
    ).toEqual({ session: "edit", kind: "self", canWrite: true });
    expect(
      resolveTableSession({ ...base, kind: "shared", editIntent: true, canWrite: true })
    ).toEqual({ session: "edit", kind: "shared", canWrite: true });
  });

  it("无写资格的编辑意图归查看态（2026-12-14 怪行为修复）：mirror 全部、self 非 admin、shared 非作者", () => {
    expect(
      resolveTableSession({ ...base, kind: "mirror", editIntent: true, canWrite: false })
    ).toEqual({ session: "view", kind: "mirror", canWrite: false });
    expect(
      resolveTableSession({ ...base, kind: "self", editIntent: true, canWrite: false })
    ).toEqual({ session: "view", kind: "self", canWrite: false });
    expect(
      resolveTableSession({ ...base, kind: "shared", editIntent: true, canWrite: false })
    ).toEqual({ session: "view", kind: "shared", canWrite: false });
  });

  it("共享新表归创建态，携带写资格与种子", () => {
    const seed = { name: "表名", symbol: "SYM" };
    expect(
      resolveTableSession({ ...base, kind: "shared", isNew: true, canWrite: true, seed })
    ).toEqual({ session: "create", kind: "shared", canWrite: true, seed });
  });

  it("非共享来源的 isNew 不成立创建态（创建态蕴含 shared）", () => {
    expect(resolveTableSession({ ...base, kind: "self", isNew: true, editIntent: true })).toEqual({
      session: "view",
      kind: "self",
      canWrite: false,
    });
  });

  it("创建态不做资格前置（isNew 蕴含创建者资格）", () => {
    expect(resolveTableSession({ ...base, kind: "shared", isNew: true, canWrite: false })).toEqual({
      session: "create",
      kind: "shared",
      canWrite: false,
      seed: undefined,
    });
  });

  it("副本意图优先于新表与编辑意图，edit 标记随编辑意图", () => {
    expect(
      resolveTableSession({
        ...base,
        kind: "shared",
        canWrite: true,
        isNew: true,
        editIntent: true,
        copyIntent: true,
      })
    ).toEqual({ session: "copy", kind: "shared", canWrite: true, edit: true });
    expect(resolveTableSession({ ...base, kind: "mirror", copyIntent: true })).toEqual({
      session: "copy",
      kind: "mirror",
      canWrite: false,
      edit: false,
    });
  });

  it("查看会话保留写资格观察（作者预览态仍可保存，CodeRabbit #425 评审抓回）", () => {
    expect(resolveTableSession({ ...base, kind: "shared", canWrite: true })).toEqual({
      session: "view",
      kind: "shared",
      canWrite: true,
    });
  });
});
