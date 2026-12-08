import { describe, expect, it } from "vitest";

import { isSvelteKitDataPath } from "./sveltekit-data";

/** 数据请求形态锁定：只认 `<路由>/__data.json` 后缀，其余一律 false。 */

describe("isSvelteKitDataPath", () => {
  it("命中镜像列表页数据请求", () => {
    expect(isSvelteKitDataPath("/bms/table/mirror/__data.json")).toBe(true);
  });

  it("命中根路径与普通路由的数据请求", () => {
    expect(isSvelteKitDataPath("/__data.json")).toBe(true);
    expect(isSvelteKitDataPath("/bms/table/search/__data.json")).toBe(true);
  });

  it("镜像/共享域的页面与清单路径不是数据请求", () => {
    expect(isSvelteKitDataPath("/bms/table/mirror/")).toBe(false);
    expect(isSvelteKitDataPath("/bms/table/mirror/abc/")).toBe(false);
    expect(isSvelteKitDataPath("/bms/table/mirror/tables.json")).toBe(false);
    expect(isSvelteKitDataPath("/bms/table/shared/meow-sp/")).toBe(false);
  });

  it("相似后缀不误判", () => {
    expect(isSvelteKitDataPath("/__data.jsonx")).toBe(false);
    expect(isSvelteKitDataPath("data.json")).toBe(false);
  });
});
