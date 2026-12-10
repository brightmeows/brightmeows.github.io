import { afterEach, describe, expect, it, vi } from "vitest";

import { fetchRulesetEntry } from "./ruleset-common.ts";

describe("fetchRulesetEntry 的 404 语义", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("404 返回 null（entrypoint 未创建属预期形态）", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(new Response(null, { status: 404 })))
    );
    await expect(
      fetchRulesetEntry("token", "zone-id", "http_request_cache_settings")
    ).resolves.toBeNull();
  });

  it("其余非 2xx 抛错，消息携带 entrypoint 路径与状态码", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(() => Promise.resolve(new Response(null, { status: 500 })))
    );
    await expect(
      fetchRulesetEntry("token", "zone-id", "http_request_cache_settings")
    ).rejects.toThrow("http_request_cache_settings/entrypoint 失败：500");
  });
});
