<script lang="ts">
  import type { ChartData } from "@brightmeows/bms/format";
  import ArrowLeft from "@lucide/svelte/icons/arrow-left";
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";
  import ClipboardList from "@lucide/svelte/icons/clipboard-list";
  import Download from "@lucide/svelte/icons/download";
  import Search from "@lucide/svelte/icons/search";
  import TriangleAlert from "@lucide/svelte/icons/triangle-alert";
  import X from "@lucide/svelte/icons/x";
  import { onMount, onDestroy } from "svelte";

  import BmsSearchResult from "#lib/components/bms/BmsSearchResult.svelte";
  import SearchIndexProgress from "#lib/components/bms/SearchIndexProgress.svelte";
  import PageHero from "#lib/components/layout/PageHero.svelte";
  import PageShell from "#lib/components/layout/PageShell.svelte";
  import Button from "#lib/components/ui/Button.svelte";
  import EmptyState from "#lib/components/ui/EmptyState.svelte";
  import LoadingProgress from "#lib/components/ui/LoadingProgress.svelte";
  import {
    btnGhostMd,
    btnSearchSubmit,
    inputSearchMono,
    spinnerLg,
  } from "#lib/constants/ui-classes.js";
  import type { CandidateEntry, QueryType } from "#lib/data/api/bms-search.js";
  import {
    detectQueryType,
    filterChartsByKeys,
    loadFullTableData,
  } from "#lib/data/api/bms-search.js";
  import { IncrementalAggregator } from "#lib/data/api/search-aggregator.js";
  import type { SearchResult } from "#lib/data/api/search-aggregator.js";
  import { createSearchSession, type SessionTableRef } from "#lib/data/search-session.svelte.js";
  import { searchConverters } from "#lib/data/store/search-converters.svelte.js";
  import { SearchIndexClient } from "#lib/data/store/search-index-client.svelte.js";
  import { m } from "#lib/paraglide/messages.js";
  import { getLocale } from "#lib/paraglide/runtime.js";
  import { formatRelativeTime } from "#lib/utils/infra/date.js";
  import { buildSearchNeedles } from "#lib/utils/mirror-tables.js";

  // 搜索索引 Worker：创建、索引加载状态与消息协议封装在共享客户端里
  const indexClient = new SearchIndexClient();

  // ---- 输入 ----
  let input = $state("");
  const placeholderText = m["batch.placeholder"]();

  // ---- 搜索索引（加载状态与生命周期在 indexClient）----

  // ---- 批量搜索状态 ----
  let batchPhase = $state<"idle" | "index-searching" | "loading-tables" | "aggregating" | "done">(
    "idle"
  );
  let indexSearchProgress = $state({ done: 0, total: 0 });
  const session = createSearchSession({
    loadCharts: (tableId, _keySet, _queryType, signal, onProgress) =>
      loadFullTableData(tableId, signal, onProgress),
    onParsed: (tableId, name, symbol, charts) => {
      tableData.set(tableId, { name, symbol, charts });
    },
  });
  let batchResults = $state<Record<string, SearchResult[]>>({});

  // 已加载表数据（非响应式：仅异步回调中读写，不参与模板追踪）
  let tableData = new Map<
    string,
    { name: string; symbol?: string | undefined; charts: ChartData[] }
  >();

  // 预览展开
  let expandedQuery = $state<string | null>(null);
  /** 当前批次代际：单表重试后据此丢弃被新批次取代的聚合回写。 */
  let currentEpoch = 0;
  /** 逐词候选与类型：Phase 3 聚合与重试后的重聚合共用。 */
  let perQuery: PerQueryInfo[] = [];

  // ---- 派生值 ----
  const isProcessing = $derived(
    batchPhase === "index-searching" ||
      batchPhase === "loading-tables" ||
      batchPhase === "aggregating"
  );
  const tableSummary = $derived.by(() => {
    let done = 0;
    let error = 0;
    for (const s of session.states.values()) {
      if (s.status === "done") done++;
      else if (s.status === "error") error++;
    }
    return { total: session.states.size, done, error, processed: done + error };
  });
  const totalCharts = $derived(
    Object.values(batchResults).reduce((sum, arr) => sum + arr.length, 0)
  );
  const queryCount = $derived(
    input
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean).length
  );
  const resultQueries = $derived(Object.keys(batchResults));

  interface PerQueryInfo {
    query: string;
    queryType: QueryType;
    candidates: CandidateEntry[];
  }

  async function performBatchSearch(): Promise<void> {
    const queries = input
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);
    if (queries.length === 0 || indexClient.phase !== "ready") return;

    // 取消上一批次（未决索引搜索的取消走 indexClient.cancelPending）
    indexClient.cancelPending();
    const epoch = session.begin();
    currentEpoch = epoch;

    batchResults = {};
    tableData = new Map();
    expandedQuery = null;

    // ===== Phase 1: 索引批量搜索 =====
    batchPhase = "index-searching";
    indexSearchProgress = { done: 0, total: queries.length };

    perQuery = [];
    for (const [i, query] of queries.entries()) {
      if (!isEpochValid(epoch)) return;
      const queryType = detectQueryType(query);
      const needles =
        queryType === "text" ? buildSearchNeedles(query, searchConverters.list) : undefined;
      const candidates = await indexClient.search(query, needles);
      if (!isEpochValid(epoch)) return;
      perQuery.push({ query, queryType, candidates });
      indexSearchProgress = { done: i + 1, total: queries.length };
    }

    // 收集候选表并集（函数内局部变量，无需响应式）
    const refs: SessionTableRef[] = [];
    const seen = new Set<string>();
    for (const info of perQuery) {
      for (const c of info.candidates) {
        if (!seen.has(c.tableId)) {
          seen.add(c.tableId);
          refs.push({ tableId: c.tableId, matchedKeys: [] });
        }
      }
    }

    if (refs.length === 0) {
      batchPhase = "done";
      return;
    }

    // ===== Phase 2: 并行加载每张表一次 =====
    session.prepare(refs);
    batchPhase = "loading-tables";

    await session.loadTables(refs, epoch, "text");
    if (!isEpochValid(epoch)) return;

    // ===== Phase 3: 逐词过滤 + 聚合 =====
    batchPhase = "aggregating";
    aggregateAll();
    batchPhase = "done";
  }

  function isEpochValid(epoch: number): boolean {
    return session.isCurrent(epoch);
  }

  /** Phase 3：逐词过滤 + 聚合。加载失败的表没有缓存项，自然跳过。 */
  function aggregateAll(): void {
    const results: Record<string, SearchResult[]> = {};
    for (const info of perQuery) {
      const agg = new IncrementalAggregator();
      for (const candidate of info.candidates) {
        const tableInfo = tableData.get(candidate.tableId);
        if (!tableInfo) continue;
        const keySet = new Set(candidate.matchedKeys.map((mk) => mk.key));
        const filtered = filterChartsByKeys(tableInfo.charts, keySet, info.queryType);
        if (filtered.length === 0) continue;
        agg.addTable(candidate.tableId, tableInfo.name, filtered, tableInfo.symbol);
      }
      results[info.query] = agg.finalize();
    }
    batchResults = results;
  }

  function cancelBatch(): void {
    session.cancel();
    indexClient.cancelPending();
    batchPhase = "idle";
  }

  // ---- 下载 ----

  function downloadJson(): void {
    const cleaned: Record<string, Omit<SearchResult, "id">[]> = {};
    for (const [query, arr] of Object.entries(batchResults)) {
      cleaned[query] = arr.map(({ id: _id, ...rest }) => rest);
    }
    const content = JSON.stringify(cleaned, null, 2);
    const blob = new Blob([content], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    const ts = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
    a.download = `batch-search-${ts}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  /** 批量结果的单表重试：重载该表后重跑聚合（补全原 noopRetry 占位）。 */
  function retryTable(tableId: string): void {
    if (batchPhase !== "done") return;
    void session.loadTable(tableId, new Set(), "text", currentEpoch).then(() => {
      if (session.isCurrent(currentEpoch)) aggregateAll();
    });
  }

  // ---- 生命周期 ----

  onMount(() => {
    indexClient.start();
  });

  onDestroy(() => {
    indexClient.dispose();
  });
</script>

<PageShell hero={heroPane} panes={[contentPane]} />

{#snippet heroPane()}
  <PageHero titleText={m["batch.page_title"]()} intro={m["batch.subtitle"]()}>
    {#snippet title()}{m["batch.page_title"]()}{/snippet}
    {#snippet actions()}
      <a class={btnGhostMd} href="/bms/table/search">
        <ArrowLeft class="size-4 shrink-0" aria-hidden="true" />
        {m["batch.back_link"]()}
      </a>
    {/snippet}
  </PageHero>
{/snippet}

{#snippet contentPane()}
  {#if indexClient.phase === "loading"}
    <!-- 索引加载进度 -->
    <SearchIndexProgress
      items={indexClient.progress}
      message={m["search.loading_index_summary"]()}
      title={m["search.loading_index"]()}
      hint={m["search.loading_index_hint"]()}
    />
  {:else if indexClient.phase === "error"}
    <div class="p-12 text-center">
      <TriangleAlert class="mx-auto mb-4 size-16 text-error" strokeWidth={1.5} aria-hidden="true" />
      <h3 class="mb-4 text-error">{m["search.index_load_failed"]()}</h3>
      <p class="message-error my-6">
        {indexClient.errorMessage ?? m["common.unknown_error"]()}
      </p>
    </div>
  {:else}
    <!-- ===== 输入区 ===== -->
    <div class="mb-8">
      <div class="flex gap-3">
        <div class="relative flex-1">
          <textarea
            bind:value={input}
            onfocus={searchConverters.ensureLoaded}
            placeholder={placeholderText}
            disabled={isProcessing}
            rows="10"
            class={inputSearchMono}></textarea>
        </div>
        <div class="flex w-14 shrink-0 flex-col gap-3">
          <button
            type="button"
            disabled={batchPhase === "loading-tables" ? false : isProcessing || queryCount === 0}
            onclick={() => {
              if (batchPhase === "loading-tables") {
                cancelBatch();
              } else {
                void performBatchSearch();
              }
            }}
            class="{btnSearchSubmit} h-14 flex-1"
            aria-label={batchPhase === "loading-tables"
              ? m["common.cancel"]()
              : m["search.search"]()}
          >
            {#if batchPhase === "loading-tables" || batchPhase === "index-searching"}
              <X class="size-5" aria-hidden="true" />
            {:else if batchPhase === "aggregating"}
              <div class={spinnerLg}></div>
            {:else}
              <Search class="size-5" aria-hidden="true" />
            {/if}
          </button>
        </div>
      </div>
      {#if indexClient.stale}
        <p class="mt-2 text-[0.85rem] text-warning/80">
          {#if indexClient.updatedAt}
            {m["search.index_stale"]({
              time: formatRelativeTime(indexClient.updatedAt, getLocale()),
            })}
          {:else}
            {m["search.index_stale_unknown"]()}
          {/if}
        </p>
      {/if}
      {#if indexClient.hashPhase === "loading"}
        <SearchIndexProgress
          items={indexClient.hashProgress}
          message={m["search.loading_hash_index"]()}
          variant="inline"
        />
      {/if}
      <div class="mt-2 flex items-center gap-4">
        {#if queryCount > 0}
          <span class="text-[0.95rem] text-white-50"
            >{m["batch.query_count"]({ count: queryCount })}</span
          >
        {/if}
      </div>
      <p class="mt-3 text-[0.95rem] text-white-40">
        {m["batch.help"]()}
      </p>
    </div>

    <!-- ===== 进度区 ===== -->
    {#if batchPhase === "index-searching"}
      <LoadingProgress
        variant="indeterminate"
        title={m["batch.searching_queries"]()}
        message="{indexSearchProgress.done}/{indexSearchProgress.total}"
        showPercentage={false}
        class="mb-8"
      />
    {:else if batchPhase === "loading-tables"}
      <LoadingProgress
        progress={tableSummary.total > 0 ? (tableSummary.processed / tableSummary.total) * 100 : 0}
        title={m["batch.loading_tables"]()}
        message={m["batch.processed"]({
          processed: tableSummary.processed,
          total: tableSummary.total,
        })}
        class="mb-8"
      />
    {:else if batchPhase === "aggregating"}
      <LoadingProgress
        variant="indeterminate"
        title={m["batch.aggregating"]()}
        message={m["batch.aggregate_desc"]()}
        showPercentage={false}
        class="mb-8"
      />
    {/if}

    <!-- ===== 结果区 ===== -->
    {#if batchPhase === "done"}
      {#if resultQueries.length === 0 || totalCharts === 0}
        <EmptyState
          title={m["batch.no_results_title"]()}
          description={m["batch.no_results_desc"]()}
          icon={Search}
        />
      {:else}
        <!-- 下载 + 摘要 -->
        <div class="mb-6 flex flex-wrap items-center justify-between gap-4">
          <div>
            <p class="text-white-80">
              {m["batch.summary"]({ queries: resultQueries.length, charts: totalCharts })}
            </p>
            {#if tableSummary.error > 0}
              <p class="mt-1 text-[0.9rem] text-error/70">
                {m["batch.tables_failed"]({ count: tableSummary.error })}
              </p>
            {/if}
          </div>
          <Button variant="gradient-green" size="md" onclick={() => downloadJson()}>
            <Download class="size-4" aria-hidden="true" />
            {m["batch.download"]()}
          </Button>
        </div>

        <!-- 可折叠预览 -->
        <div class="space-y-2">
          {#each resultQueries as query (query)}
            {@const results = batchResults[query] ?? []}
            <div class="card-dark">
              <button
                type="button"
                onclick={() => (expandedQuery = expandedQuery === query ? null : query)}
                class="flex w-full cursor-pointer items-center justify-between gap-3 py-1 text-left"
              >
                <span class="flex min-w-0 flex-1 items-center gap-2 text-white">
                  <span class="shrink-0 text-[0.8rem] text-white-40">
                    {#if expandedQuery === query}
                      <ChevronDown class="size-3.5" aria-hidden="true" />
                    {:else}
                      <ChevronRight class="size-3.5" aria-hidden="true" />
                    {/if}
                  </span>
                  <span class="truncate font-mono text-[0.95rem]">{query}</span>
                </span>
                <span
                  class="shrink-0 rounded-glass-sm bg-white-10 px-2.5 py-1 text-[0.85rem] text-white-70"
                >
                  {m["batch.chart_count"]({ count: results.length })}
                </span>
              </button>
              {#if expandedQuery === query}
                <div class="mt-2">
                  {#each results as result (result.id)}
                    <BmsSearchResult {result} tableStates={session.states} onretry={retryTable} />
                  {/each}
                </div>
              {/if}
            </div>
          {/each}
        </div>
      {/if}
    {:else if batchPhase === "idle" && queryCount === 0}
      <EmptyState
        title={m["batch.idle_title"]()}
        description={m["batch.idle_desc"]()}
        icon={ClipboardList}
      />
    {/if}
  {/if}
{/snippet}
