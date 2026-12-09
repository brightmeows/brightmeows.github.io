/**
 * 方向性滚动累积器：顶栏显隐与难度表 dock 收起方向共用的状态转移核。
 *
 * 语义：shown 态下滑（delta > 0）累积到 hide 阈值转为隐藏；隐藏态上滑
 * （delta < 0）累积到 show 阈值转回显示；中途反向滚动即清零；停止滚动
 * （delta 为 0）不改变状态。守卫策略（键盘焦点冻结、近页底强制显示等）
 * 属于各消费方，在调用本函数前后自行处理。
 */

/** 顶栏与 dock 共用的收展阈值：下滑累积 50 收，上滑累积 20 出。 */
export const SCROLL_REVEAL_THRESHOLDS = { hide: 50, show: 20 } as const;

/** 累积器状态：当前是否显示，与当前方向上的累积量。 */
export interface ScrollRevealState {
  shown: boolean;
  accumulated: number;
}

/** 收展阈值（像素），SCROLL_REVEAL_THRESHOLDS 的展开形态。 */
export interface ScrollRevealThresholds {
  /** shown 态下滑累积到该值转为隐藏。 */
  hide: number;
  /** 隐藏态上滑累积到该值转回显示。 */
  show: number;
}

/**
 * 应用一次滚动增量并返回下一状态。hideBlocked 为 true 时 shown 态的下滑
 * 不累积也不转移（dock 的 busy 与待恢复草稿守卫），隐藏方向不受影响。
 */
export function applyScrollReveal(
  state: ScrollRevealState,
  delta: number,
  thresholds: ScrollRevealThresholds,
  options: { hideBlocked?: boolean } = {}
): ScrollRevealState {
  if (state.shown) {
    if (delta > 0) {
      if (options.hideBlocked) return state;
      const accumulated = state.accumulated + delta;
      if (accumulated >= thresholds.hide) {
        return { shown: false, accumulated: 0 };
      }
      return { shown: true, accumulated };
    }
    return state.accumulated === 0 ? state : { shown: true, accumulated: 0 };
  }
  if (delta < 0) {
    const accumulated = state.accumulated + -delta;
    if (accumulated >= thresholds.show) {
      return { shown: true, accumulated: 0 };
    }
    return { shown: false, accumulated };
  }
  return state.accumulated === 0 ? state : { shown: false, accumulated: 0 };
}
