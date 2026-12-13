import { describe, expect, it } from "vitest";

import { resolveTableSession, type TableSessionInput } from "./table-session.js";

const base: TableSessionInput = {
  kind: "self",
  editIntent: false,
  copyIntent: false,
  writeAllowed: false,
  isNew: false,
};

describe("resolveTableSession", () => {
  it("无意图归查看态，来源类型透传", () => {
    for (const kind of ["self", "mirror", "shared"] as const) {
      expect(resolveTableSession({ ...base, kind })).toEqual({ session: "view", kind });
    }
  });

  it("编辑意图归编辑态，写资格观察透传", () => {
    expect(
      resolveTableSession({ ...base, kind: "self", editIntent: true, writeAllowed: true })
    ).toEqual({ session: "edit", kind: "self", canWrite: true });
    expect(
      resolveTableSession({ ...base, kind: "shared", editIntent: true, writeAllowed: false })
    ).toEqual({ session: "edit", kind: "shared", canWrite: false });
  });

  it("镜像表编辑意图同样进编辑态：现状冻结的怪行为（见 src/AGENTS.md 挂起项）", () => {
    expect(
      resolveTableSession({ ...base, kind: "mirror", editIntent: true, writeAllowed: false })
    ).toEqual({ session: "edit", kind: "mirror", canWrite: false });
  });

  it("共享新表归创建态，携带写资格与种子", () => {
    const seed = { name: "表名", symbol: "SYM" };
    expect(
      resolveTableSession({ ...base, kind: "shared", isNew: true, writeAllowed: true, seed })
    ).toEqual({ session: "create", canWrite: true, seed });
  });

  it("非共享来源的 isNew 不成立创建态（创建态蕴含 shared）", () => {
    expect(resolveTableSession({ ...base, kind: "self", isNew: true, editIntent: true })).toEqual({
      session: "edit",
      kind: "self",
      canWrite: false,
    });
  });

  it("副本意图优先于新表与编辑意图，edit 标记随编辑意图", () => {
    expect(
      resolveTableSession({
        ...base,
        kind: "shared",
        isNew: true,
        editIntent: true,
        copyIntent: true,
      })
    ).toEqual({ session: "copy", kind: "shared", edit: true });
    expect(resolveTableSession({ ...base, kind: "mirror", copyIntent: true })).toEqual({
      session: "copy",
      kind: "mirror",
      edit: false,
    });
  });
});
