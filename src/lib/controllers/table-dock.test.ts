import { describe, expect, it } from "vitest";

import {
  applyDockScroll,
  createDockScrollState,
  initialDockExpansion,
  toggleDockExpansion,
} from "./table-dock";

/** 收展状态机的行为锁定测试：模式初值、滚动累积、提示计数、守卫豁免与手动切换。 */

const openGuards = {
  busy: false,
  draftPending: false,
  nudgeBlocked: false,
  keyboardFocus: false,
};

describe("模式初值", () => {
  it("编辑态展开、查看态收起", () => {
    expect(initialDockExpansion("edit")).toBe("expanded");
    expect(initialDockExpansion("view")).toBe("collapsed");
    expect(createDockScrollState("edit")).toEqual({
      expansion: "expanded",
      accumulated: 0,
      nudge: 0,
    });
    expect(createDockScrollState("view")).toEqual({
      expansion: "collapsed",
      accumulated: 0,
      nudge: 0,
    });
  });
});

describe("滚动收展", () => {
  it("展开态下滑累积到阈值收起", () => {
    const state = createDockScrollState("edit");
    const next = applyDockScroll(state, 30, openGuards);
    expect(next.expansion).toBe("expanded");
    expect(next.accumulated).toBe(30);

    const collapsed = applyDockScroll(next, 20, openGuards);
    expect(collapsed.expansion).toBe("collapsed");
    expect(collapsed.accumulated).toBe(0);
  });

  it("展开态下滑中途上滑清零累积", () => {
    const state = applyDockScroll(createDockScrollState("edit"), 30, openGuards);
    const next = applyDockScroll(state, -5, openGuards);
    expect(next.expansion).toBe("expanded");
    expect(next.accumulated).toBe(0);
  });

  it("收起态上滑不展开面板，累积到阈值只递增提示计数", () => {
    const state = createDockScrollState("view");
    const next = applyDockScroll(state, -12, openGuards);
    expect(next.expansion).toBe("collapsed");
    expect(next.accumulated).toBe(12);
    expect(next.nudge).toBe(0);

    const nudged = applyDockScroll(next, -30, openGuards);
    expect(nudged.expansion).toBe("collapsed");
    expect(nudged.accumulated).toBe(0);
    expect(nudged.nudge).toBe(1);
  });

  it("收起态多次达到阈值提示计数持续递增", () => {
    let state = createDockScrollState("view");
    state = applyDockScroll(state, -50, openGuards);
    expect(state.nudge).toBe(1);
    state = applyDockScroll(state, -50, openGuards);
    expect(state.nudge).toBe(2);
  });

  it("收起态上滑中途下滑清零累积", () => {
    const state = applyDockScroll(createDockScrollState("view"), -12, openGuards);
    const next = applyDockScroll(state, 3, openGuards);
    expect(next.expansion).toBe("collapsed");
    expect(next.accumulated).toBe(0);
  });

  it("delta 为 0（停止滚动）不改变收展态", () => {
    const expanded = applyDockScroll(createDockScrollState("edit"), 0, openGuards);
    expect(expanded).toEqual(createDockScrollState("edit"));

    const collapsed = applyDockScroll(createDockScrollState("view"), 0, openGuards);
    expect(collapsed).toEqual(createDockScrollState("view"));
  });
});

describe("守卫与豁免", () => {
  it("busy 时下滑不收起也不累积", () => {
    const state = createDockScrollState("edit");
    const next = applyDockScroll(state, 100, { ...openGuards, busy: true });
    expect(next.expansion).toBe("expanded");
    expect(next.accumulated).toBe(0);
  });

  it("待恢复草稿时下滑不收起", () => {
    const state = createDockScrollState("edit");
    const next = applyDockScroll(state, 100, { ...openGuards, draftPending: true });
    expect(next.expansion).toBe("expanded");
  });

  it("豁免只约束收起方向：busy 时收起态上滑照常触发提示", () => {
    const state = createDockScrollState("view");
    const next = applyDockScroll(state, -50, { ...openGuards, busy: true });
    expect(next.expansion).toBe("collapsed");
    expect(next.nudge).toBe(1);
  });

  it("提示冷却中：收起态上滑不累积也不触发", () => {
    const state = createDockScrollState("view");
    const next = applyDockScroll(state, -50, { ...openGuards, nudgeBlocked: true });
    expect(next).toEqual(createDockScrollState("view"));
  });

  it("键盘焦点在 dock 内时冻结收展", () => {
    const expanded = applyDockScroll(createDockScrollState("edit"), 100, {
      ...openGuards,
      keyboardFocus: true,
    });
    expect(expanded).toEqual(createDockScrollState("edit"));

    const collapsed = applyDockScroll(createDockScrollState("view"), -100, {
      ...openGuards,
      keyboardFocus: true,
    });
    expect(collapsed).toEqual(createDockScrollState("view"));
  });
});

describe("手动切换", () => {
  it("toggle 翻转收展态并清空累积", () => {
    const state = applyDockScroll(createDockScrollState("edit"), 30, openGuards);
    const toggled = toggleDockExpansion(state);
    expect(toggled.expansion).toBe("collapsed");
    expect(toggled.accumulated).toBe(0);

    const back = toggleDockExpansion(toggled);
    expect(back.expansion).toBe("expanded");
  });

  it("busy 不阻止手动切换", () => {
    // 手动切换不经 applyDockScroll，守卫天然不生效；此处锁定该语义。
    const state = createDockScrollState("edit");
    expect(toggleDockExpansion(state).expansion).toBe("collapsed");
  });
});
