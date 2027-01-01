/**
 * 难度表页底部操作 dock 的收展状态机（纯决策，无 DOM 依赖）。
 *
 * 收起方向与顶栏滚动显隐共用一套累积语义（utils/ui/scroll-accumulator）：
 * - 两态初值恒为收起；模式切换时整体重置，不再自动展开面板。
 * - 展开态下滑累积到阈值收起；中途反向滚动清零累积；停止滚动不改变状态。
 * - 上滑不再展开面板：收起态上滑累积到 DOCK_NUDGE_TRIGGER_PX 时 nudge
 *   计数递增，组件据此让菜单按钮播放一次摇动动画提示存在，面板保持收起；
 *   冷却由组件计时后经 nudgeBlocked 传入，冷却期内不累积也不触发。
 * - 守卫：键盘焦点在 dock 内时冻结；busy（保存/导入进行中）与待恢复草稿
 *   期间下滑不收起。距页底强制展开已随保存常驻撤销（面板会遮住行内操作）。
 * - 手动切换随时可用，守卫只约束滚动驱动的收起。
 */

import { SCROLL_REVEAL_THRESHOLDS, applyScrollReveal } from "#lib/utils/ui/scroll-accumulator.js";

export type DockExpansion = "expanded" | "collapsed";
export type DockMode = "view" | "edit";

/** 收起态上滑触发菜单按钮提示的累积阈值（像素）。 */
export const DOCK_NUDGE_TRIGGER_PX = 40;

/** 滚动事件时刻的外部守卫状态，由组件在事件处理器内现读现传。 */
export interface DockGuards {
  /** 保存或导入进行中：下滑不收起。 */
  busy: boolean;
  /** 存在待恢复草稿：下滑不收起。 */
  draftPending: boolean;
  /** 菜单按钮提示冷却中：收起态上滑不累积也不触发。 */
  nudgeBlocked: boolean;
  /** 键盘焦点在 dock 内：冻结收展。 */
  keyboardFocus: boolean;
}

/** 滚动累积状态：expansion 为当前收展态，accumulated 为当前方向累积量，nudge 为提示累计次数。 */
export interface DockScrollState {
  expansion: DockExpansion;
  accumulated: number;
  nudge: number;
}

/** 默认初值收展态：编辑态与查看态都收起。 */
export function initialDockExpansion(): DockExpansion {
  return "collapsed";
}

/** 创建默认收起的滚动累积状态；挂载与模式切换重置共用同一入口。 */
export function createDockScrollState(): DockScrollState {
  return {
    expansion: initialDockExpansion(),
    accumulated: 0,
    nudge: 0,
  };
}

/**
 * 应用一次滚动增量并返回下一状态。展开态的收起转移核在 utils/ui/scroll-accumulator
 * （与顶栏显隐共用同一份语义与阈值）；收起态只做提示计数，不展开面板。
 */
export function applyDockScroll(
  state: DockScrollState,
  delta: number,
  guards: DockGuards
): DockScrollState {
  if (guards.keyboardFocus) return state;
  if (state.expansion === "expanded") {
    // busy 与待恢复草稿只豁免“滚动收起”这一个方向。
    const next = applyScrollReveal(
      { shown: true, accumulated: state.accumulated },
      delta,
      SCROLL_REVEAL_THRESHOLDS,
      { hideBlocked: guards.busy || guards.draftPending }
    );
    return {
      expansion: next.shown ? "expanded" : "collapsed",
      accumulated: next.accumulated,
      nudge: state.nudge,
    };
  }
  if (delta > 0) {
    return state.accumulated === 0 ? state : { ...state, accumulated: 0 };
  }
  if (delta < 0 && !guards.nudgeBlocked) {
    const accumulated = state.accumulated + -delta;
    if (accumulated >= DOCK_NUDGE_TRIGGER_PX) {
      return { expansion: "collapsed", accumulated: 0, nudge: state.nudge + 1 };
    }
    return { ...state, accumulated };
  }
  return state.accumulated === 0 ? state : { ...state, accumulated: 0 };
}

/** 手动切换收展态（点胶囊展开、点收起按钮收起），并清空累积器。 */
export function toggleDockExpansion(state: DockScrollState): DockScrollState {
  return {
    expansion: state.expansion === "expanded" ? "collapsed" : "expanded",
    accumulated: 0,
    nudge: state.nudge,
  };
}

/** 会话内 dock 引导提示状态：hinted 表示播过完整提示，opened 表示用户打开过菜单。 */
export interface DockHintState {
  hinted: boolean;
  opened: boolean;
}

/** 进入编辑态时的一次提示档位：full 为完整大范围动画，pulse 为轻量短脉冲。 */
export type DockHintKind = "full" | "pulse" | "none";

/** 新会话的引导提示初始状态。 */
export function initialDockHintState(): DockHintState {
  return { hinted: false, opened: false };
}

/** 解析 sessionStorage 持久化的提示状态；格式非法回退初始值。 */
export function parseDockHintState(raw: string | null): DockHintState {
  if (raw === null) return initialDockHintState();
  try {
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === "object" &&
      parsed !== null &&
      "hinted" in parsed &&
      "opened" in parsed &&
      typeof parsed.hinted === "boolean" &&
      typeof parsed.opened === "boolean"
    ) {
      return { hinted: parsed.hinted, opened: parsed.opened };
    }
  } catch {
    // 持久化损坏按新会话处理。
  }
  return initialDockHintState();
}

/** 进入编辑态时的提示决策：首次完整提示，之后未开过菜单只播短脉冲，开过菜单不再提示。 */
export function planDockHintOnEdit(state: DockHintState): {
  kind: DockHintKind;
  next: DockHintState;
} {
  if (state.opened) return { kind: "none", next: state };
  if (!state.hinted) return { kind: "full", next: { ...state, hinted: true } };
  return { kind: "pulse", next: state };
}

/** 用户打开菜单后标记本会话不再播放引导提示。 */
export function markDockMenuOpened(state: DockHintState): DockHintState {
  return { ...state, opened: true };
}
