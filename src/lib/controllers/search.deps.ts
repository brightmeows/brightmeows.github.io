/**
 * 搜索两页的数据段取数装配：单搜按命中键集过滤、批搜拉整表。
 * 页面把它注入 createSearchSession 的 loadCharts，不直接触碰 data 层；
 * 搜索会话的代际、取消与并发加载在 search-session.svelte.ts，不在控制器。
 */

import { loadFullTableData, loadTableDataWithProgress } from "#lib/data/api/bms-search.js";
import type { SearchSessionTasks } from "#lib/data/search-session.svelte.js";

/** 单表搜索：按命中键集拉谱面并过滤。 */
export const loadChartsByKeys: SearchSessionTasks["loadCharts"] = loadTableDataWithProgress;

/** 批量搜索：拉整表，键集与查询类型由聚合阶段消费。 */
export const loadFullCharts: SearchSessionTasks["loadCharts"] = (
  tableId,
  _keySet,
  _queryType,
  signal,
  onProgress
) => loadFullTableData(tableId, signal, onProgress);
