/**
 * 搜索页共用的会话模型：代际守卫、取消信号、表状态表与单表加载推进。
 * 单搜与批量搜（src/routes/bms/table/search/）的页面差异经 tasks 注入：
 * 数据段取数策略（单搜按 keySet 过滤、批搜全量）与解析副作用（单搜增量
 * 聚合、批搜缓存表数据）。纯决策（状态构造、错误分类、单表四相推进）
 * 在 controllers/table-load（可测）；本模型是编排胶水，按既有口径不测。
 */

import type { ChartData } from "@brightmeows/bms/format";
import { SvelteMap } from "svelte/reactivity";

import { loadTableHeader, type QueryType } from "./api/bms-search.js";

import { runTableLoad, waitingState } from "#lib/controllers/table-load.js";
import type { TableLoadState } from "#lib/types/bms-view.js";

/** 会话加载的候选表引用：单搜传完整候选，批搜传 tableId 空键集。 */
export interface SessionTableRef {
  tableId: string;
  matchedKeys: readonly { key: string }[];
}

export interface SearchSessionTasks {
  /** 数据段取数；实现自行决定按 keySet 过滤（单搜）或取全量（批搜）。 */
  loadCharts: (
    tableId: string,
    keySet: Set<string>,
    queryType: QueryType,
    signal: AbortSignal | undefined,
    onProgress: (loaded: number, total: number) => void
  ) => Promise<ChartData[]>;
  /** 解析完成副作用：单搜聚合回写，批搜缓存表数据。 */
  onParsed: (
    tableId: string,
    name: string,
    symbol: string | undefined,
    charts: ChartData[]
  ) => void;
  /** 失败清理：单搜移除聚合占位；批搜无此需要可不传。 */
  onFailed?: ((tableId: string) => void) | undefined;
}

/** 创建搜索会话。loadTables 内部并行推进，等待全部落定（含失败）。 */
export function createSearchSession(tasks: SearchSessionTasks) {
  let currentEpoch = 0;
  let abortController: AbortController | null = null;
  let tableStates = $state(new SvelteMap<string, TableLoadState>());

  /** 开启新一批搜索：取消旧信号、重置状态表，返回新代际。 */
  function begin(): number {
    abortController?.abort();
    abortController = new AbortController();
    tableStates = new SvelteMap();
    currentEpoch += 1;
    return currentEpoch;
  }

  /** 本代是否仍然有效（异步回调写状态前自检）。 */
  function isCurrent(epoch: number): boolean {
    return epoch === currentEpoch;
  }

  /** 初始化候选表状态（waiting）。 */
  function prepare(refs: readonly SessionTableRef[]): void {
    const states = new SvelteMap<string, TableLoadState>();
    for (const ref of refs) states.set(ref.tableId, waitingState(ref.tableId));
    tableStates = states;
  }

  async function loadTable(
    tableId: string,
    keySet: Set<string>,
    queryType: QueryType,
    epoch: number
  ): Promise<void> {
    await runTableLoad(
      tableId,
      {
        isEpochValid: () => epoch === currentEpoch,
        getState: (id) => tableStates.get(id),
        setState: (id, state) => tableStates.set(id, state),
        signal: abortController?.signal,
      },
      {
        loadHeader: (signal, onProgress) =>
          loadTableHeader(
            tableId,
            signal,
            onProgress ? (progress) => onProgress(progress.loaded, progress.total) : undefined
          ),
        loadCharts: (signal, onProgress) =>
          tasks.loadCharts(tableId, keySet, queryType, signal, onProgress),
        onParsed: tasks.onParsed,
        ...(tasks.onFailed ? { onFailed: tasks.onFailed } : {}),
      }
    );
  }

  /** 并行加载候选表；失败计入状态表，不打断其他表。 */
  async function loadTables(
    refs: readonly SessionTableRef[],
    epoch: number,
    queryType: QueryType
  ): Promise<void> {
    await Promise.allSettled(
      refs.map((ref) => {
        const keySet = new Set(ref.matchedKeys.map((mk) => mk.key));
        return loadTable(ref.tableId, keySet, queryType, epoch);
      })
    );
  }

  /** 本代内重试单表：回 waiting 并重载（单搜与批搜重试共用）。 */
  function retry(ref: SessionTableRef, queryType: QueryType): void {
    tableStates.set(ref.tableId, waitingState(ref.tableId));
    const keySet = new Set(ref.matchedKeys.map((mk) => mk.key));
    void loadTable(ref.tableId, keySet, queryType, currentEpoch);
  }

  /** 取消当前批次：终止信号、清空状态表并推进代际，使在途回调全部失效。 */
  function cancel(): void {
    abortController?.abort();
    abortController = null;
    tableStates = new SvelteMap();
    currentEpoch += 1;
  }

  function dispose(): void {
    abortController?.abort();
  }

  return {
    get states() {
      return tableStates;
    },
    begin,
    isCurrent,
    prepare,
    loadTables,
    loadTable,
    retry,
    cancel,
    dispose,
  };
}

export type SearchSession = ReturnType<typeof createSearchSession>;
