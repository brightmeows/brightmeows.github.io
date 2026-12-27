import { describe, expect, it } from "vitest";

import { findUnlistedLevels, getBmsLinks, sortDifficultyGroups, sortLevelValues } from "./table.ts";

describe("findUnlistedLevels", () => {
  it("未列入 level_order 的等级按文本归一过滤（数字元素与数字等级归一比较）", () => {
    expect(findUnlistedLevels(["1", "FROG8", "2"], ["1", 2, "3"])).toEqual(["FROG8"]);
    expect(findUnlistedLevels([], ["1"])).toEqual([]);
  });

  it("level_order 缺省（空数组）时不标注任何等级：beatoraja 会自动按 data 检测序建组", () => {
    expect(findUnlistedLevels(["1", "FROG8"], [])).toEqual([]);
  });
});

describe("getBmsLinks", () => {
  it("对 md5 与 sha256 做 trim 与 URL 编码", () => {
    const links = getBmsLinks({ md5: " a b ", sha256: "c/d" });
    expect(links.bmsScoreViewer).toContain("md5=a%20b");
    expect(links.bmsIr).toContain("songmd5=a%20b");
    expect(links.mocha).toContain("sha256=c%2Fd");
    expect(links.minir).toContain("/c%2Fd/0");
  });

  it("缺字段时参数为空", () => {
    const links = getBmsLinks({});
    expect(links.bmsScoreViewer.endsWith("md5=")).toBe(true);
    expect(links.mocha.endsWith("sha256=")).toBe(true);
  });
});

describe("sortDifficultyGroups", () => {
  const group = (level: string) => ({ level, charts: [] });

  it("按 level_order 排序，未定义等级排在后面", () => {
    const sorted = sortDifficultyGroups([group("2"), group("10"), group("0-")], ["0-", "1", "2"]);
    expect(sorted.map((g) => g.level)).toEqual(["0-", "2", "10"]);
  });

  it("level_order 为空时保持传入顺序（beatoraja 按 data 检测序建组）", () => {
    const sorted = sortDifficultyGroups(
      [group("Ude0"), group("Ude1"), group("Ude10"), group("subUde0")],
      []
    );
    expect(sorted.map((g) => g.level)).toEqual(["Ude0", "Ude1", "Ude10", "subUde0"]);
  });

  it("未列入 level_order 的等级保持传入顺序", () => {
    expect(sortLevelValues(["Ude2", "Ude10", "Ude1"], ["Ude0"])).toEqual(["Ude2", "Ude10", "Ude1"]);
  });
});
