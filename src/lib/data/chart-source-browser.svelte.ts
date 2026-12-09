/**
 * 跨表来源浏览器的响应式编排：清单加载、来源过滤、选源拉数据（带代际
 * 守卫与进度）。消费方：段位 picker（CourseChartPicker）、段位反查共享
 * 通道（CourseChartLookup）、条目导入面板（TableEntryImportPanel）——
 * 共用的是实现：各组件建各自实例，清单各自加载（Picker 与 Lookup 可同树
 * 共存，各拉各的）。
 * 纯决策（过滤与键解析）在 chart-source-browser-state.ts；本壳按
 * dropdown-panel 的先例不进 vitest。
 */

import { loadChartSourceData, loadChartSources, type ChartSource } from "./api/bms-sources.js";
import { filterSources, parseSourceKey, SOURCE_MATCH_LIMIT } from "./chart-source-browser-state.js";

import { m } from "#lib/paraglide/messages.js";
import { errorMessageOf } from "#lib/utils/infra/error.js";
import { progressView } from "#lib/utils/infra/progress.js";

export interface ChartSourceBrowserOptions {
  /** 来源过滤截断；默认 SOURCE_MATCH_LIMIT。 */
  limit?: number;
  /** 切换或关闭来源时的消费方复位钩子（清选择、分页等局部状态）。 */
  onReset?: () => void;
}

/**
 * 创建来源浏览器。select 接受 `kind:id` 键（空串即关闭）；拉数据期间
 * 进度经 dataProgress 呈现，代际守卫丢弃被新选源取代的旧响应。
 */
export function createChartSourceBrowser(options: ChartSourceBrowserOptions = {}) {
  const limit = options.limit ?? SOURCE_MATCH_LIMIT;

  let sources = $state<ChartSource[]>([]);
  let sourcesLoaded = $state(false);
  let sourcesProgress = $state({ loaded: 0, total: 0 });

  let query = $state("");
  let selectedKey = $state("");
  let sourceEntries = $state<Record<string, unknown>[]>([]);
  let sourceName = $state("");
  let loading = $state(false);
  let dataProgress = $state({ loaded: 0, total: 0 });
  let dataError = $state<string | null>(null);
  let request = 0;

  const sourceMatches = $derived(filterSources(sources, query, limit));
  const mirrorMatches = $derived(sourceMatches.filter((source) => source.kind === "mirror"));
  const sharedMatches = $derived(sourceMatches.filter((source) => source.kind === "shared"));
  const selected = $derived.by<ChartSource | null>(() => {
    const parsed = parseSourceKey(selectedKey);
    if (parsed === null) return null;
    return sources.find((item) => item.kind === parsed.kind && item.id === parsed.id) ?? null;
  });
  const sourcesProgressView = $derived(progressView(sourcesProgress.loaded, sourcesProgress.total));
  const dataProgressView = $derived(progressView(dataProgress.loaded, dataProgress.total));

  /** 加载来源清单；幂等调用覆盖进度后重拉。 */
  async function ensureSources(): Promise<void> {
    sourcesProgress = { loaded: 0, total: 0 };
    sources = await loadChartSources((progress) => {
      sourcesProgress = { loaded: progress.loaded, total: progress.total };
    });
    sourcesLoaded = true;
  }

  /**
   * 选中来源（`kind:id`；空串即关闭）。先走消费方复位钩子，再清数据态；
   * 代际守卫丢弃被新选源取代的旧响应。
   */
  async function select(key: string): Promise<void> {
    const req = ++request;
    options.onReset?.();
    selectedKey = key;
    sourceEntries = [];
    sourceName = "";
    dataError = null;
    dataProgress = { loaded: 0, total: 0 };
    const parsed = parseSourceKey(key);
    if (parsed === null) return;
    const source = sources.find((item) => item.kind === parsed.kind && item.id === parsed.id);
    if (source === undefined) return;
    loading = true;
    try {
      const data = await loadChartSourceData(source, (progress) => {
        dataProgress = { loaded: progress.loaded, total: progress.total };
      });
      if (req !== request) return;
      sourceEntries = data.entries;
      sourceName = data.name;
    } catch (error) {
      if (req !== request) return;
      dataError = errorMessageOf(error, m["common.unknown_error"]());
    } finally {
      if (req === request) loading = false;
    }
  }

  /** 关闭来源（回到未选态；触发复位钩子）。 */
  function close(): void {
    void select("");
  }

  return {
    get sources() {
      return sources;
    },
    get sourcesLoaded() {
      return sourcesLoaded;
    },
    get sourcesProgress() {
      return sourcesProgress;
    },
    ensureSources,
    get query() {
      return query;
    },
    set query(value: string) {
      query = value;
    },
    get sourceMatches() {
      return sourceMatches;
    },
    get mirrorMatches() {
      return mirrorMatches;
    },
    get sharedMatches() {
      return sharedMatches;
    },
    get selectedKey() {
      return selectedKey;
    },
    get selected() {
      return selected;
    },
    get sourceEntries() {
      return sourceEntries;
    },
    get sourceName() {
      return sourceName;
    },
    get loading() {
      return loading;
    },
    get dataProgress() {
      return dataProgress;
    },
    get dataError() {
      return dataError;
    },
    get sourcesProgressView() {
      return sourcesProgressView;
    },
    get dataProgressView() {
      return dataProgressView;
    },
    select,
    close,
  };
}

export type ChartSourceBrowser = ReturnType<typeof createChartSourceBrowser>;
