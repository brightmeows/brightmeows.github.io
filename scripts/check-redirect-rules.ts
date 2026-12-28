/**
 * 外部只读比对：把 `config/redirects.json` 的旧主机 301 期望与 Cloudflare
 * 对应 zone 的 `http_request_dynamic_redirect` entrypoint 对比。**只读**，不做
 * 任何写入。
 *
 * 为什么需要它：规则在 Cloudflare 控制台，改了仓库但线上没跟上时，旧表导入
 * 链接会静默退化；beatoraja 等原生客户端不会给出可定位的错误。
 *
 * 需要环境变量：`CLOUDFLARE_RULES_TOKEN`，权限为
 * `Zone > Dynamic URL Redirects > Read` 与 `Zone > Zone > Read`，scoped 到
 * `config/redirects.json` 所列 zone。
 *
 * 用法：`node scripts/check-redirect-rules.ts`
 * 退出码：0 一致；1 不一致或读取失败。凭据缺失按失败处理，不静默跳过。
 */

import {
  checkZoneRules,
  normalizeLiveRules,
  readRedirectConfig,
  type LiveRule,
} from "./redirect-rules.ts";
import { fetchRulesetEntry, requireEnv, resolveZoneId } from "./ruleset-common.ts";
import { CONFIG_PATH, readSiteConfig } from "./site-config.ts";

async function readLiveRules(token: string, zoneId: string): Promise<LiveRule[]> {
  const result = await fetchRulesetEntry(token, zoneId, "http_request_dynamic_redirect");
  return normalizeLiveRules(result);
}

async function main(): Promise<void> {
  const site = readSiteConfig(CONFIG_PATH);
  const redirects = readRedirectConfig();
  const token = requireEnv("CLOUDFLARE_RULES_TOKEN", "比对旧主机 301 规则");
  const targetHost = new URL(site.origin).host;
  if (!redirects.zones.some((zone) => zone.name === targetHost)) {
    throw new Error(`config/redirects.json 缺少目标主机 ${targetHost} 所在 zone`);
  }

  let failed = false;
  for (const zone of redirects.zones) {
    const zoneId = await resolveZoneId(token, zone.name);
    const liveRules = await readLiveRules(token, zoneId);
    const issues = checkZoneRules(zone, site.origin, liveRules);
    if (issues.length === 0) {
      console.log(`${zone.name}: ${zone.ruleRef} 一致`);
      continue;
    }
    failed = true;
    console.error(`${zone.name}: ${issues.length} 个问题`);
    for (const issue of issues) {
      console.error(`  - ${issue}`);
    }
  }
  if (failed) {
    console.error(
      "旧主机 301 规则与 config/redirects.json 不一致；按上面的问题修 Cloudflare zone 规则。"
    );
    process.exitCode = 1;
  }
}

const isMain = process.argv[1]?.endsWith("check-redirect-rules.ts") ?? false;
if (isMain) {
  main().catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
