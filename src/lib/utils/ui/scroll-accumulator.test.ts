import { describe, expect, it } from "vitest";

import {
  SCROLL_REVEAL_THRESHOLDS,
  applyScrollReveal,
  type ScrollRevealState,
} from "./scroll-accumulator";

const shown = (accumulated = 0): ScrollRevealState => ({ shown: true, accumulated });
const hidden = (accumulated = 0): ScrollRevealState => ({ shown: false, accumulated });

describe("applyScrollReveal", () => {
  it("shown 态下滑累积到 hide 阈值转为隐藏", () => {
    const next = applyScrollReveal(shown(), 30, SCROLL_REVEAL_THRESHOLDS);
    expect(next).toEqual({ shown: true, accumulated: 30 });
    const collapsed = applyScrollReveal(next, 20, SCROLL_REVEAL_THRESHOLDS);
    expect(collapsed).toEqual({ shown: false, accumulated: 0 });
  });

  it("shown 态反向滚动清零累积", () => {
    expect(applyScrollReveal(shown(30), -5, SCROLL_REVEAL_THRESHOLDS)).toEqual(shown());
  });

  it("hideBlocked 时下滑不累积也不转移", () => {
    expect(
      applyScrollReveal(shown(10), 40, SCROLL_REVEAL_THRESHOLDS, { hideBlocked: true })
    ).toEqual(shown(10));
    expect(
      applyScrollReveal(shown(), 100, SCROLL_REVEAL_THRESHOLDS, { hideBlocked: true })
    ).toEqual(shown());
  });

  it("hideBlocked 不影响隐藏方向的上滑", () => {
    const next = applyScrollReveal(hidden(12), -8, SCROLL_REVEAL_THRESHOLDS, { hideBlocked: true });
    expect(next).toEqual({ shown: true, accumulated: 0 });
  });

  it("隐藏态上滑累积到 show 阈值转回显示", () => {
    const next = applyScrollReveal(hidden(), -12, SCROLL_REVEAL_THRESHOLDS);
    expect(next).toEqual({ shown: false, accumulated: 12 });
    const revealed = applyScrollReveal(next, -10, SCROLL_REVEAL_THRESHOLDS);
    expect(revealed).toEqual({ shown: true, accumulated: 0 });
  });

  it("隐藏态反向滚动清零累积", () => {
    expect(applyScrollReveal(hidden(12), 3, SCROLL_REVEAL_THRESHOLDS)).toEqual(hidden());
  });

  it("delta 为 0 且累积为 0 时原样返回", () => {
    const a = shown();
    expect(applyScrollReveal(a, 0, SCROLL_REVEAL_THRESHOLDS)).toBe(a);
    const b = hidden();
    expect(applyScrollReveal(b, 0, SCROLL_REVEAL_THRESHOLDS)).toBe(b);
  });
});
