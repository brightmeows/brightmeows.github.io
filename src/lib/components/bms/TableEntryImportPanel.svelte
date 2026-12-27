<script lang="ts">
  import {
    entryHashes,
    entryLabel,
    filterEntryIndices,
    setIndices,
    splitNewEntries,
    shortenHash,
    toggleSelection,
    type EntryImportResult,
  } from "@brightmeows/bms/editor";
  import { pageCount, paginate } from "@brightmeows/bms/shared";
  import { onMount } from "svelte";

  import Checkbox from "#lib/components/ui/Checkbox.svelte";
  import LoadingProgress from "#lib/components/ui/LoadingProgress.svelte";
  import { btnGhost, inputEditorMono } from "#lib/constants/ui-classes.js";
  import { sourceKeyOf } from "#lib/data/chart-source-browser-state.js";
  import { createChartSourceBrowser } from "#lib/data/chart-source-browser.svelte.js";
  import { m } from "#lib/paraglide/messages.js";
  import { progressDetail } from "#lib/utils/infra/progress.js";

  /**
   * 跨表选择导入：从镜像或共享表里按标题/哈希挑条目追加到当前表。
   * 来源清单与数据都走客户端直连（R2 已放行），不做整表 fork。
   */
  interface Props {
    /** 当前表已有条目（判重）。 */
    entries: readonly Record<string, unknown>[];
    disabled?: boolean;
    /** 打开时展开面板；默认收起。 */
    defaultOpen?: boolean;
    onapply: (result: EntryImportResult) => void;
  }

  let { entries, disabled = false, defaultOpen = false, onapply }: Props = $props();

  const PAGE_SIZE = 50;

  const browser = createChartSourceBrowser({
    onReset: () => {
      selected = new Set();
      chartQuery = "";
      currentPage = 1;
    },
  });
  let chartQuery = $state("");
  let currentPage = $state(1);
  let selected = $state<Set<number>>(new Set());
  let keepLevel = $state(false);

  const filteredIndices = $derived(
    filterEntryIndices(browser.sourceEntries, { level: { kind: "all" }, query: chartQuery })
  );
  const pages = $derived(pageCount(filteredIndices.length, PAGE_SIZE));
  const safePage = $derived(Math.min(Math.max(1, currentPage), pages));
  const pageIndices = $derived(paginate(filteredIndices, safePage, PAGE_SIZE));
  const selectedCount = $derived(selected.size);
  const pageAllSelected = $derived(
    pageIndices.length > 0 && pageIndices.every((index) => selected.has(index))
  );
  const pageSomeSelected = $derived(
    !pageAllSelected && pageIndices.some((index) => selected.has(index))
  );
  onMount(() => {
    void browser.ensureSources();
  });

  function toggleSelected(index: number): void {
    selected = toggleSelection(selected, index);
  }

  function togglePageSelection(): void {
    selected = setIndices(selected, pageIndices, !pageAllSelected);
  }

  function selectAllFiltered(): void {
    selected = setIndices(selected, filteredIndices, true);
  }

  function clearSelection(): void {
    selected = new Set();
  }

  function applySelection(): void {
    if (selected.size === 0 || browser.selected === null) return;
    const ordered = [...selected].sort((a, b) => a - b);
    const picked: Record<string, unknown>[] = [];
    for (const index of ordered) {
      const source = browser.sourceEntries[index];
      if (source !== undefined) picked.push(source);
    }
    const { added, skipped } = splitNewEntries(entries, picked);
    const prepared = added.map((item) => {
      const copy = { ...item };
      if (!keepLevel) delete copy.level;
      return copy;
    });
    onapply({
      added: prepared,
      skipped,
      sourceLabel: browser.sourceName === "" ? browser.selected.id : browser.sourceName,
    });
    selected = new Set();
  }

  /** 整表补全：源表全部条目按哈希判重后一次追加，跳过重复。 */
  function applyFillAll(): void {
    if (browser.selected === null) return;
    const { added, skipped } = splitNewEntries(entries, browser.sourceEntries);
    const prepared = added.map((item) => {
      const copy = { ...item };
      if (!keepLevel) delete copy.level;
      return copy;
    });
    onapply({
      added: prepared,
      skipped,
      sourceLabel: browser.sourceName === "" ? browser.selected.id : browser.sourceName,
    });
  }

  function shortHash(entry: Record<string, unknown>): string {
    return shortenHash(entryHashes(entry)[0] ?? "");
  }
</script>

<details class="panel-inset" open={defaultOpen}>
  <summary class="panel-inset-label cursor-pointer">
    {m["editor.entry.import.section"]()}
  </summary>

  <div class="mt-3">
    {#if browser.selected === null}
      <p class="mb-2 text-[0.85rem] text-white-60">{m["editor.entry.import.source_hint"]()}</p>
      <input
        class="{inputEditorMono} max-w-96"
        type="text"
        bind:value={browser.query}
        placeholder={m["editor.entry.import.source_search"]()}
        {disabled}
      />
      {#if !browser.sourcesLoaded}
        <div class="mt-2">
          <LoadingProgress
            variant="compact"
            message={m["editor.entry.import.loading"]()}
            progress={browser.sourcesProgressView.determinate
              ? browser.sourcesProgressView.percent
              : -1}
            detail={progressDetail(browser.sourcesProgress.loaded, browser.sourcesProgress.total)}
          />
        </div>
      {:else if browser.sources.length === 0}
        <p class="mt-2 text-[0.85rem] text-white-50">{m["editor.entry.import.no_sources"]()}</p>
      {:else}
        <ul class="mt-2 max-h-64 overflow-auto">
          {#each browser.sourceMatches as source (source.kind + ":" + source.id)}
            <li class="border-b border-white-5 last:border-b-0">
              <button
                class="w-full cursor-pointer px-1 py-1.5 text-left text-[0.85rem] text-white-75 transition-colors duration-150 hover:bg-white-5 hover:text-white"
                type="button"
                {disabled}
                onclick={() => void browser.select(sourceKeyOf(source))}
              >
                {source.label}
              </button>
            </li>
          {/each}
        </ul>
      {/if}
    {:else}
      <div class="mb-2 flex flex-wrap items-center gap-2">
        <span class="text-[0.9rem] text-white-80">
          {m["editor.entry.import.source_label"]()}
          <span class="text-white-60">
            {browser.sourceName === "" ? (browser.selected?.id ?? "") : browser.sourceName}
          </span>
        </span>
        <span class="text-[0.85rem] text-white-50">
          {m["editor.entry.import.source_count"]({ count: browser.sourceEntries.length })}
        </span>
        <button class="{btnGhost} ml-auto" type="button" {disabled} onclick={() => browser.close()}>
          {m["common.cancel"]()}
        </button>
      </div>

      {#if browser.loading}
        <LoadingProgress
          variant="compact"
          message={m["editor.entry.import.loading"]()}
          progress={browser.dataProgressView.determinate ? browser.dataProgressView.percent : -1}
          detail={progressDetail(browser.dataProgress.loaded, browser.dataProgress.total)}
        />
      {:else if browser.dataError !== null}
        <p class="text-[0.85rem] text-error">
          {m["editor.entry.import.failed"]({ detail: browser.dataError })}
        </p>
      {:else}
        <div class="mb-2 flex flex-wrap items-center gap-2">
          <input
            class="{inputEditorMono} max-w-72 flex-1"
            type="text"
            bind:value={chartQuery}
            oninput={() => (currentPage = 1)}
            placeholder={m["editor.entry.import.search_charts"]()}
            {disabled}
          />
          <span class="text-[0.85rem] text-white-60">
            {m["editor.entries.selected"]({ count: selectedCount })}
          </span>
          <button class={btnGhost} type="button" {disabled} onclick={selectAllFiltered}>
            {m["editor.entries.select_filtered"]()}
          </button>
          <button
            class={btnGhost}
            type="button"
            disabled={disabled || browser.sourceEntries.length === 0}
            onclick={applyFillAll}
          >
            {m["editor.entry.import.fill_missing"]()}
          </button>
          <button class={btnGhost} type="button" {disabled} onclick={clearSelection}>
            {m["editor.entries.clear_selection"]()}
          </button>
          <label class="flex items-center gap-1.5 text-[0.85rem] text-white-70">
            <input type="checkbox" bind:checked={keepLevel} {disabled} />
            {m["editor.entry.import.keep_level"]()}
          </label>
          <button
            class={btnGhost}
            type="button"
            disabled={disabled || selectedCount === 0}
            onclick={applySelection}
          >
            {m["editor.entry.import.apply"]()}
          </button>
        </div>

        <!-- 键盘滚动入口是响应式表格指南的强制项，region 非交互属 a11y 规则误报 -->
        <!-- svelte-ignore a11y_no_noninteractive_tabindex -->
        <div
          class="table-wrapper"
          role="region"
          tabindex="0"
          aria-label={m["common.table_scroll_region"]()}
        >
          <table class="w-full min-w-100 table-fixed border-collapse">
            <caption class="sr-only">{m["table.caption.import"]()}</caption>
            <colgroup>
              <col class="w-10" />
              <col class="w-20" />
              <col />
              <col class="w-40" />
            </colgroup>
            <thead>
              <tr>
                <th class="table-th-glass px-2" scope="col">
                  <Checkbox
                    size="sm"
                    checked={pageAllSelected}
                    indeterminate={pageSomeSelected}
                    {disabled}
                    ariaLabel={m["editor.entries.select_page"]()}
                    onchange={togglePageSelection}
                  />
                </th>
                <th class="table-th-glass" scope="col">{m["editor.columns.level"]()}</th>
                <th class="table-th-glass" scope="col">{m["editor.columns.title"]()}</th>
                <th class="table-th-glass" scope="col">MD5 / SHA256</th>
              </tr>
            </thead>
            <tbody>
              {#each pageIndices as index (index)}
                {const entry = $derived(browser.sourceEntries[index] ?? {})}
                <tr class="hover:bg-white-5 last:[&>td]:border-b-0">
                  <td class="table-td-glass px-2">
                    <Checkbox
                      size="sm"
                      checked={selected.has(index)}
                      {disabled}
                      ariaLabel={m["editor.entries.select_row"]()}
                      onchange={() => toggleSelected(index)}
                    />
                  </td>
                  <td class="table-td-glass wrap-break-word text-white-80">
                    {typeof entry.level === "string" ? entry.level : ""}
                  </td>
                  <th
                    scope="row"
                    class="table-th-row-sticky table-td-glass min-w-50 text-left font-normal wrap-break-word"
                  >
                    <div class="text-white-90">
                      {entryLabel(entry) || m["editor.entry.unnamed"]()}
                    </div>
                    {#if typeof entry.artist === "string" && entry.artist !== ""}
                      <div class="text-[0.8rem] text-white-50">{entry.artist}</div>
                    {/if}
                  </th>
                  <td class="table-td-glass font-mono text-[0.8rem] wrap-break-word text-white-55">
                    {shortHash(entry)}
                  </td>
                </tr>
              {/each}
              {#if pageIndices.length === 0}
                <tr>
                  <td class="table-td-glass text-center text-white-50" colspan="4">
                    {m["editor.entries.empty_filtered"]()}
                  </td>
                </tr>
              {/if}
            </tbody>
          </table>
        </div>

        {#if pages > 1}
          <div class="mt-3 flex items-center justify-center gap-3 text-[0.9rem]">
            <button
              class={btnGhost}
              type="button"
              disabled={safePage <= 1}
              onclick={() => (currentPage = safePage - 1)}
            >
              {m["shared.page.prev"]()}
            </button>
            <span class="text-white-60">
              {m["shared.page.indicator"]({ page: safePage, pages })}
            </span>
            <button
              class={btnGhost}
              type="button"
              disabled={safePage >= pages}
              onclick={() => (currentPage = safePage + 1)}
            >
              {m["shared.page.next"]()}
            </button>
          </div>
        {/if}
      {/if}
    {/if}
  </div>
</details>
