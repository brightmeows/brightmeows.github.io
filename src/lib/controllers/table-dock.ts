/**
 * 难度表页底部操作 dock 的收展状态机（纯决策，无 DOM 依赖）。
 *
 * 收展语义与顶栏滚动显隐共用一套信号形状，方向对调：
 * - 初值随模式：编辑态展开、查看态收起；模式切换时整体重置。
 * - 滚动方向：展开态下滑累积到阈值收起，收起态上滑累积到阈值展开；
 *   中途反向滚动清零累积；停止滚动不自动展开。
 * - 守卫：键盘焦点在 dock 内时冻结；距页底不足阈值时强制展开；
 *   busy（保存/导入进行中）与待恢复草稿期间下滑不收起（上滑展开不受限）。
 * - 手动切换随时可用，守卫只约束滚动驱动的收起。
 */

import { SCROLL_REVEAL_THRESHOLDS, applyScrollReveal } from "#lib/utils/ui/scroll-accumulator.js";

export type DockExpansion = "expanded" | "collapsed";
export type DockMode = "view" | "edit";

/** 滚动事件时刻的外部守卫状态，由组件在事件处理器内现读现传。 */
export interface DockGuards {
  /** 保存或导入进行中：下滑不收起。 */
  busy: boolean;
  /** 存在待恢复草稿：下滑不收起。 */
  draftPending: boolean;
  /** 距文档底部不足唤出阈值：强制展开。 */
  nearBottom: boolean;
  /** 键盘焦点在 dock 内：冻结收展。 */
  keyboardFocus: boolean;
}

/** 滚动累积状态：expansion 为当前收展态，accumulated 为当前方向累积量。 */
export interface DockScrollState {
  expansion: DockExpansion;
  accumulated: number;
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
  };
}

/**
 * 应用一次滚动增量并返回下一状态；转移核在 utils/ui/scroll-accumulator
 * （与顶栏显隐共用同一份语义与阈值），本函数只承接 dock 自己的守卫。
 */
export function applyDockScroll(
  state: DockScrollState,
  delta: number,
  guards: DockGuards
): DockScrollState {
  if (guards.keyboardFocus) return state;
  if (guards.nearBottom) {
    if (state.expansion === "expanded" && state.accumulated === 0) {
      return state;
    }
    return { expansion: "expanded", accumulated: 0 };
  }
  // busy 与待恢复草稿只豁免“滚动收起”这一个方向，展开方向照常。
  const next = applyScrollReveal(
    { shown: state.expansion === "expanded", accumulated: state.accumulated },
    delta,
    SCROLL_REVEAL_THRESHOLDS,
    { hideBlocked: guards.busy || guards.draftPending }
  );
  return { expansion: next.shown ? "expanded" : "collapsed", accumulated: next.accumulated };
}

/** 手动切换收展态（点胶囊展开、点收起按钮收起），并清空两个累积器。 */
export function toggleDockExpansion(state: DockScrollState): DockScrollState {
  return {
    expansion: state.expansion === "expanded" ? "collapsed" : "expanded",
    accumulated: 0,
  };
}
