import { describe, expect, it } from "vitest";

import {
  canRedo,
  canUndo,
  emptyHistory,
  jumpToApplied,
  pushSnapshot,
  redoSnapshot,
  rewindAll,
  UNDO_MERGE_WINDOW_MS,
  UNDO_STACK_LIMIT,
  undoSnapshot,
  type HistoryState,
} from "./history.ts";

const NOW = 1000;

/** 测试用压栈：沿用旧签名形态（key 可选），操作名按快照号生成。 */
function push(
  state: HistoryState<number>,
  snapshot: number,
  key: string | undefined,
  now: number
): HistoryState<number> {
  return pushSnapshot(
    state,
    snapshot,
    { label: `op-${snapshot}`, ...(key === undefined ? {} : { key }) },
    now
  );
}

describe("pushSnapshot 与撤销重做", () => {
  it("操作压栈后 undo 恢复上一态，current 入 redo；redo 对称", () => {
    let state = emptyHistory<number>();
    state = push(state, 1, undefined, NOW);
    state = push(state, 2, undefined, NOW + 10);
    expect(canUndo(state)).toBe(true);
    expect(canRedo(state)).toBe(false);

    const undone = undoSnapshot(state, 3);
    expect(undone).not.toBeUndefined();
    expect(undone?.restore).toBe(2);
    expect(undone?.state.undo.map((entry) => entry.snapshot)).toEqual([1]);
    expect(undone?.state.redo.map((entry) => entry.snapshot)).toEqual([3]);

    if (undone === undefined) throw new Error("unreachable");
    const redone = redoSnapshot(undone.state, 2);
    expect(redone?.restore).toBe(3);
    expect(redone?.state.undo.map((entry) => entry.snapshot)).toEqual([1, 2]);
    expect(redone?.state.redo).toEqual([]);
  });

  it("栈空时 undo 与 redo 返回 undefined", () => {
    const state = emptyHistory<number>();
    expect(undoSnapshot(state, 1)).toBeUndefined();
    expect(redoSnapshot(state, 1)).toBeUndefined();
  });

  it("压栈清空 redo（undo 后再编辑即分叉）", () => {
    let state = emptyHistory<number>();
    state = push(state, 1, undefined, NOW);
    state = push(state, 2, undefined, NOW + 1);
    const undone = undoSnapshot(state, 3);
    if (undone === undefined) throw new Error("unreachable");
    // undo 后当前态是恢复出的 2：压“操作前快照”压 2，新操作清 redo
    const forked = push(undone.state, 2, undefined, NOW + 2);
    expect(canRedo(forked)).toBe(false);
    expect(forked.undo.map((entry) => entry.snapshot)).toEqual([1, 2]);
  });

  it("同键静默窗口内合并：保留串首快照且时刻刷新，undo 一步回到这一串输入之前", () => {
    let state = emptyHistory<number>();
    state = push(state, 1, "header.name", NOW);
    state = push(state, 2, "header.name", NOW + UNDO_MERGE_WINDOW_MS - 1);
    expect(state.undo).toHaveLength(1);
    expect(state.undo[0]?.snapshot).toBe(1);
    expect(state.undo[0]?.at).toBe(NOW + UNDO_MERGE_WINDOW_MS - 1);

    const undone = undoSnapshot(state, 3);
    expect(undone?.restore).toBe(1);
  });

  it("跨键与超窗都分段", () => {
    let state = emptyHistory<number>();
    state = push(state, 1, "header.name", NOW);
    state = push(state, 2, "header.symbol", NOW + 1);
    expect(state.undo).toHaveLength(2);
    state = push(state, 3, "header.name", NOW + UNDO_MERGE_WINDOW_MS + 1);
    expect(state.undo).toHaveLength(3);
  });

  it("redo 非空时不合并（undo 后的同键再编辑是新操作）", () => {
    let state = emptyHistory<number>();
    state = push(state, 1, "header.name", NOW);
    state = push(state, 2, "header.name", NOW + 1);
    const undone = undoSnapshot(state, 3);
    if (undone === undefined) throw new Error("unreachable");
    const again = push(undone.state, 4, "header.name", NOW + 2);
    // undo 已弹走唯一条目，新压不合并进任何旧条目
    expect(again.undo.map((entry) => entry.snapshot)).toEqual([4]);
    expect(canRedo(again)).toBe(false);
  });

  it("超限丢最旧", () => {
    let state = emptyHistory<number>();
    for (let index = 0; index <= UNDO_STACK_LIMIT; index += 1) {
      state = push(state, index, undefined, NOW + index);
    }
    expect(state.undo).toHaveLength(UNDO_STACK_LIMIT);
    expect(state.undo[0]?.snapshot).toBe(1);
  });

  it("重做后的当前态入 undo 栈（undo/redo 往返守恒）", () => {
    let state = emptyHistory<number>();
    state = push(state, 1, undefined, NOW);
    state = push(state, 2, undefined, NOW + 1);
    const undone = undoSnapshot(state, 3);
    if (undone === undefined) throw new Error("unreachable");
    const redone = redoSnapshot(undone.state, 2);
    if (redone === undefined) throw new Error("unreachable");
    const undoneAgain = undoSnapshot(redone.state, 3);
    expect(undoneAgain?.restore).toBe(2);
  });

  it("undo/redo 迁移条目时保留操作名与时刻", () => {
    let state = emptyHistory<number>();
    state = pushSnapshot(state, 1, { label: "修改表名", key: "header.name" }, NOW);
    state = pushSnapshot(state, 2, { label: "删除 3 条条目" }, NOW + 5);
    const undone = undoSnapshot(state, 3);
    if (undone === undefined) throw new Error("unreachable");
    expect(undone.state.redo).toEqual([
      { snapshot: 3, key: undefined, label: "删除 3 条条目", at: NOW + 5 },
    ]);
    const redone = redoSnapshot(undone.state, 2);
    if (redone === undefined) throw new Error("unreachable");
    expect(redone.state.undo.at(-1)).toEqual({
      snapshot: 2,
      key: undefined,
      label: "删除 3 条条目",
      at: NOW + 5,
    });

    // 合并条目同样保留操作名与合并键
    let merged = emptyHistory<number>();
    merged = pushSnapshot(merged, 1, { label: "修改表名", key: "header.name" }, NOW);
    merged = pushSnapshot(merged, 2, { label: "修改表名", key: "header.name" }, NOW + 1);
    expect(merged.undo).toEqual([
      { snapshot: 1, key: "header.name", label: "修改表名", at: NOW + 1 },
    ]);
  });

  it("undo/redo 迁移清掉合并键（跨撤销窗口的再编辑是独立操作）", () => {
    let state = emptyHistory<number>();
    state = pushSnapshot(state, 1, { label: "修改表名", key: "header.name" }, NOW);
    const undone = undoSnapshot(state, 2);
    if (undone === undefined) throw new Error("unreachable");
    expect(undone.state.redo).toEqual([
      { snapshot: 2, key: undefined, label: "修改表名", at: NOW },
    ]);
    const redone = redoSnapshot(undone.state, 1);
    expect(redone?.state.undo.at(-1)).toEqual({
      snapshot: 1,
      key: undefined,
      label: "修改表名",
      at: NOW,
    });
  });
});

describe("jumpToApplied", () => {
  function stateWithThree(): HistoryState<number> {
    let state = emptyHistory<number>();
    state = push(state, 1, undefined, NOW);
    state = push(state, 2, undefined, NOW + 1);
    state = push(state, 3, undefined, NOW + 2);
    return state;
  }

  it("跳回过去与基线（多步撤销），跳到当前或越界返回 undefined", () => {
    const state = stateWithThree();
    const jumped = jumpToApplied(state, 4, 1);
    expect(jumped?.restore).toBe(2);
    expect(jumped?.state.undo.map((entry) => entry.snapshot)).toEqual([1]);
    expect(jumped?.state.redo.map((entry) => entry.snapshot)).toEqual([4, 3]);
    expect(jumped?.state.redo.map((entry) => entry.label)).toEqual(["op-3", "op-2"]);

    const baseline = jumpToApplied(state, 4, 0);
    expect(baseline?.restore).toBe(1);
    expect(baseline?.state.undo).toEqual([]);
    expect(baseline?.state.redo.map((entry) => entry.snapshot)).toEqual([4, 3, 2]);

    expect(jumpToApplied(state, 4, 3)).toBeUndefined();
    expect(jumpToApplied(state, 4, -1)).toBeUndefined();
    expect(jumpToApplied(state, 4, 4)).toBeUndefined();
  });

  it("跳到未来（多步重做），可再跳回过去", () => {
    const state = stateWithThree();
    const back = jumpToApplied(state, 4, 1);
    if (back === undefined) throw new Error("unreachable");
    const forward = jumpToApplied(back.state, 2, 3);
    expect(forward?.restore).toBe(4);
    expect(forward?.state.undo.map((entry) => entry.snapshot)).toEqual([1, 2, 3]);
    expect(forward?.state.undo.map((entry) => entry.label)).toEqual(["op-1", "op-2", "op-3"]);
    expect(forward?.state.redo).toEqual([]);

    const mid = jumpToApplied(back.state, 2, 2);
    expect(mid?.restore).toBe(3);
    expect(mid?.state.undo.map((entry) => entry.snapshot)).toEqual([1, 2]);
    expect(mid?.state.redo.map((entry) => entry.snapshot)).toEqual([4]);
  });
});

describe("rewindAll", () => {
  it("把全部已应用操作移入 redo，保留操作名与时刻", () => {
    let state = emptyHistory<number>();
    state = pushSnapshot(state, 1, { label: "修改表名", key: "header.name" }, NOW);
    state = pushSnapshot(state, 2, { label: "删除 3 条条目" }, NOW + 1);
    const rewound = rewindAll(state, 3);
    expect(rewound.undo).toEqual([]);
    expect(rewound.redo.map((entry) => entry.snapshot)).toEqual([3, 2]);
    expect(rewound.redo.map((entry) => entry.label)).toEqual(["删除 3 条条目", "修改表名"]);
    expect(rewound.redo.map((entry) => entry.at)).toEqual([NOW + 1, NOW]);
    expect(rewound.redo.map((entry) => entry.key)).toEqual([undefined, undefined]);
  });

  it("栈底不是真实基线时同样清空 undo，供宿主套用真实基线", () => {
    let state = emptyHistory<number>();
    state = pushSnapshot(state, 10, { label: "修改表名" }, NOW);
    const rewound = rewindAll(state, 11);
    expect(rewound.undo).toEqual([]);
    expect(rewound.redo).toEqual([{ snapshot: 11, key: undefined, label: "修改表名", at: NOW }]);
  });

  it("空栈原样返回", () => {
    const empty = emptyHistory<number>();
    expect(rewindAll(empty, 1)).toEqual(empty);
  });
});
