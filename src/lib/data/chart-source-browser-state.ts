/**
 * 跨表来源浏览器的纯决策：来源过滤（NFKC 归一小写包含匹配）与选源键解析。
 * 三个消费方（段位 picker、段位反查、条目导入面板）共用同一口径；
 * 响应式编排见 chart-source-browser.svelte.ts（薄壳，纯决策在本模块测试）。
 */

import type { ChartSource } from "./api/bms-sources.js";

/** 来源过滤列表的截断上限（下拉与列表共用）。 */
export const SOURCE_MATCH_LIMIT = 30;

/** 选源键：`kind:id`（kind 为 mirror 或 shared）；空串表示未选。 */
export function parseSourceKey(key: string): { kind: string; id: string } | null {
  if (key === "") return null;
  const [kind, ...rest] = key.split(":");
  const id = rest.join(":");
  if (kind === undefined || kind === "" || id === "") return null;
  return { kind, id };
}

/** 来源的选源键。 */
export function sourceKeyOf(source: ChartSource): string {
  return `${source.kind}:${source.id}`;
}

/**
 * 来源过滤：查询词 NFKC 归一后小写包含匹配标签，按清单原序截断到 limit。
 * 空查询返回前 limit 个。
 */
export function filterSources(
  sources: readonly ChartSource[],
  query: string,
  limit: number = SOURCE_MATCH_LIMIT
): ChartSource[] {
  const needle = query.trim().normalize("NFKC").toLowerCase();
  if (needle === "") return sources.slice(0, limit);
  return sources
    .filter((source) => source.label.normalize("NFKC").toLowerCase().includes(needle))
    .slice(0, limit);
}
