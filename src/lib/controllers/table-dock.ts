/**
 * 难度表页底部操作 dock 的收展状态机（纯决策，无 DOM 依赖）。
 *
 * 收起方向与顶栏滚动显隐共用一套累积语义（utils/ui/scroll-accumulator）：
 * - 初值随模式：编辑态展开、查看态收起；模式切换时整体重置。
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

/** 模式对应的初值收展态：编辑态展开、查看态收起。 */
export function initialDockExpansion(mode: DockMode): DockExpansion {
  return mode === "edit" ? "expanded" : "collapsed";
}

/** 以模式初值创建滚动累积状态；挂载与模式切换重置共用同一入口。 */
export function createDockScrollState(mode: DockMode): DockScrollState {
  return {
    expansion: initialDockExpansion(mode),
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
