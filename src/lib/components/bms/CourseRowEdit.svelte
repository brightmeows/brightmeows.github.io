<script lang="ts">
  import { formatConstraint, trophyEmoji } from "@brightmeows/bms/constants";
  import {
    COURSE_CONSTRAINTS,
    TROPHY_NAMES,
    courseChartRefsFromEntries,
    courseChartResolvedIn,
    courseHashIssue,
    splitNewCourseCharts,
    type CourseChartRef,
    type EditableCourse,
  } from "@brightmeows/bms/course";
  import { buildEntryHashSet, moveItem } from "@brightmeows/bms/editor";
  import FileUp from "@lucide/svelte/icons/file-up";
  import Plus from "@lucide/svelte/icons/plus";
  import Search from "@lucide/svelte/icons/search";
  import Trash2 from "@lucide/svelte/icons/trash-2";

  import CourseChartLookup from "./CourseChartLookup.svelte";
  import CourseChartPicker from "./CourseChartPicker.svelte";
  import CourseRow from "./CourseRow.svelte";
  import DragHandle from "./DragHandle.svelte";
  import RowActionMenu from "./RowActionMenu.svelte";

  import DetailsPanel from "#lib/components/ui/DetailsPanel.svelte";
  import ToggleButton from "#lib/components/ui/ToggleButton.svelte";
  import {
    badgeWarningSm,
    btnGhost,
    btnIconDanger,
    inputEditorMono,
  } from "#lib/constants/ui-classes.js";
  import type { EditorNotice } from "#lib/controllers/editor.js";
  import { m } from "#lib/paraglide/messages.js";
  import type { DeepReadonly } from "#lib/types/bms-view.js";
  import { isHashingAvailable, processBmsFiles } from "#lib/utils/infra/bms-drop.js";
  import { createDragList, type DragList } from "#lib/utils/ui/dnd-list.svelte.js";

  /**
   * 编辑态段位行：摘要、行头操作与展开后的全宽表单。
   * 受控组件：course 以深度只读视图传入仅供渲染，写入统一经 onedit 上抛，
   * 由 CoursePanel 执行并触发 onChange（漏标 dirty 在结构上不可能）。
   * 展开表单按名称、约束、奖杯、谱面、自定义分区，默认只开名称与谱面。
   */
  interface Props {
    /** 只读视图：渲染用；写入经 onedit 收口（见文件头注）。 */
    course: DeepReadonly<EditableCourse>;
    entries: Record<string, unknown>[];
    disabled: boolean;
    /** data.json 未就绪时谱面解析状态显示“无法判定”。 */
    dataReady?: boolean;
    expanded: boolean;
    canMoveUp: boolean;
    canMoveDown: boolean;
    /** 组内拖拽：列表实例（把手用其 handle，行元素附件工厂传 CourseRow）；未传不启用。 */
    dragList?: DragList | undefined;
    dragIndex?: number | undefined;
    /** 文件落点 key；页面遮罩据此把文件路由到本课程。 */
    dropKey?: string | undefined;
    /** 页面遮罩解析到的活动文件落点是否为本行。 */
    fileDropActive?: boolean | undefined;
    onToggle: () => void;
    onDelete: () => void;
    onMoveUp: () => void;
    onMoveDown: () => void;
    /** 条目拖入段位：追加到本课程。 */
    onDropChart?: ((chart: CourseChartRef) => void) | undefined;
    /** 写入收口：mutator 拿到可写 course 原地修改；label 为操作名，mergeKey 供同键输入合并。 */
    onedit: (mutate: (target: EditableCourse) => void, label?: string, mergeKey?: string) => void;
    /** 删除类撤销通知的出口（dock notice 区渲染撤销按钮）；缺省不通知。 */
    onNotice?: ((notice: EditorNotice) => void) | undefined;
  }

  let {
    course,
    entries,
    disabled,
    dataReady = true,
    expanded,
    canMoveUp,
    canMoveDown,
    dragList = undefined,
    dragIndex = -1,
    dropKey = undefined,
    fileDropActive = false,
    onToggle,
    onDelete,
    onMoveUp,
    onMoveDown,
    onDropChart = undefined,
    onedit,
    onNotice = undefined,
  }: Props = $props();

  let pickerOpen = $state(false);
  let fileInput = $state<HTMLInputElement | null>(null);
  let fileBusy = $state(false);
  let fileError = $state("");
  let lookupIndex = $state<number | null>(null);

  const rowDrag = $derived(
    dragList === undefined ? undefined : { dnd: dragList, index: dragIndex, disabled }
  );

  const chartDnd = createDragList({
    enabled: () => !disabled,
    onMove: (from, to) => {
      onedit((target) => {
        target.charts = moveItem(target.charts, from, to);
      }, m["editor.action.course_chart_move"]());
    },
  });

  function chartFallbackName(index: number): string {
    return m["editor.drag.chart_fallback"]({ position: String(index + 1) });
  }

  const knownHashes = $derived(buildEntryHashSet(entries));
  // mutator 形参统一命名 target（可写写入目标），避开与只读 prop course 的遮蔽
  // （no-shadow）；写入后由 onedit 的执行方无条件触发 onChange。

  function toggleConstraint(value: string): void {
    onedit((target) => {
      target.constraints = target.constraints.includes(value)
        ? target.constraints.filter((item) => item !== value)
        : [...target.constraints, value];
    }, m["editor.action.course_constraint"]());
  }

  function addTrophy(): void {
    onedit((target) => {
      target.trophies = [
        ...target.trophies,
        { name: "goldmedal", missrateText: "", scorerateText: "", extra: {} },
      ];
    }, m["editor.action.course_trophy_add"]());
  }

  function setTrophyName(index: number, name: string): void {
    onedit(
      (target) => {
        const trophy = target.trophies[index];
        if (trophy !== undefined) trophy.name = name;
      },
      m["editor.action.course_trophy_edit"](),
      `trophy:name:${index}`
    );
  }

  function setTrophyMissrate(index: number, missrateText: string): void {
    onedit(
      (target) => {
        const trophy = target.trophies[index];
        if (trophy !== undefined) trophy.missrateText = missrateText;
      },
      m["editor.action.course_trophy_edit"](),
      `trophy:missrate:${index}`
    );
  }

  function setTrophyScorerate(index: number, scorerateText: string): void {
    onedit(
      (target) => {
        const trophy = target.trophies[index];
        if (trophy !== undefined) trophy.scorerateText = scorerateText;
      },
      m["editor.action.course_trophy_edit"](),
      `trophy:scorate:${index}`
    );
  }

  function removeTrophy(index: number): void {
    const removed = course.trophies[index];
    if (removed === undefined) return;
    onedit(
      (target) => {
        target.trophies = target.trophies.filter((_, i) => i !== index);
      },
      m["editor.action.course_trophy_remove"]({ name: removed.name })
    );
    onNotice?.({
      kind: "ok",
      text: m["editor.undo.trophy_deleted"]({ name: removed.name }),
    });
  }

  function addChartRow(md5: string, sha256: string, levelText: string): void {
    onedit((target) => {
      target.charts = [...target.charts, { md5, sha256, levelText, extra: {} }];
    }, m["editor.action.course_chart_add"]());
  }

  function addChartRows(charts: CourseChartRef[]): void {
    onedit((target) => {
      target.charts = [...target.charts, ...charts.map((chart) => ({ ...chart, extra: {} }))];
    }, m["editor.action.course_chart_add"]());
  }

  async function readCourseFiles(files: File[]): Promise<void> {
    if (disabled || fileBusy || files.length === 0) return;
    if (!isHashingAvailable()) {
      fileError = m["editor.drop.unavailable"]();
      return;
    }
    fileBusy = true;
    fileError = "";
    try {
      const known = course.charts.map((chart) => ({ md5: chart.md5, sha256: chart.sha256 }));
      const result = await processBmsFiles(files, known);
      const refs = courseChartRefsFromEntries(result.added, result.hints, entries);
      const fresh = splitNewCourseCharts(course.charts, refs);
      if (fresh.added.length > 0) addChartRows(fresh.added);
      if (result.failed > 0) {
        fileError = m["editor.course.file.failed"]({ failed: result.failed });
      }
      onNotice?.({
        kind: fresh.added.length > 0 ? "ok" : "warn",
        text: m["editor.course.file.done"]({
          added: fresh.added.length,
          skipped: result.skipped + fresh.skipped,
          failed: result.failed,
        }),
      });
    } catch {
      fileError = m["editor.entry.file_failed"]();
    } finally {
      fileBusy = false;
    }
  }

  function addEmptyChart(): void {
    addChartRow("", "", "");
  }

  function setChartMd5(index: number, md5: string): void {
    onedit(
      (target) => {
        const chart = target.charts[index];
        if (chart !== undefined) chart.md5 = md5;
      },
      m["editor.action.course_chart_edit"](),
      `chart:md5:${index}`
    );
  }

  function setChartSha256(index: number, sha256: string): void {
    onedit(
      (target) => {
        const chart = target.charts[index];
        if (chart !== undefined) chart.sha256 = sha256;
      },
      m["editor.action.course_chart_edit"](),
      `chart:sha256:${index}`
    );
  }

  function setChartLevel(index: number, levelText: string): void {
    onedit(
      (target) => {
        const chart = target.charts[index];
        if (chart !== undefined) chart.levelText = levelText;
      },
      m["editor.action.course_chart_edit"](),
      `chart:level:${index}`
    );
  }

  function removeChart(index: number): void {
    onedit((target) => {
      target.charts = target.charts.filter((_, i) => i !== index);
    }, m["editor.action.course_chart_remove"]());
  }

  function moveChart(index: number, delta: number): void {
    onedit((target) => {
      target.charts = moveItem(target.charts, index, index + delta);
    }, m["editor.action.course_chart_move"]());
  }

  function openPicker(): void {
    pickerOpen = !pickerOpen;
  }
</script>

<CourseRow
  {expanded}
  {dropKey}
  {fileDropActive}
  onDropChart={disabled ? undefined : onDropChart}
  dragItem={rowDrag?.dnd.item}
  dragIndex={rowDrag?.index}
  dragDisabled={rowDrag?.disabled ?? true}
>
  {#snippet summary()}
    <div class="flex flex-wrap items-center gap-x-2 gap-y-1">
      <span class="text-[1rem] font-semibold text-white">
        {course.name || m["course.unnamed"]()}
      </span>
      {#each course.constraints as constraint (constraint)}
        <span class={badgeWarningSm}>
          {formatConstraint(constraint)}
        </span>
      {/each}
      {#if course.trophies.length > 0}
        <span class="flex flex-wrap items-center gap-1 text-[0.8rem] text-white-50">
          {#each course.trophies as trophy, index (index)}
            <span>{trophyEmoji(trophy.name)} {trophy.name}</span>
          {/each}
        </span>
      {/if}
      <span class="text-[0.8rem] text-white-40">
        {m["table.stats.chart_count"]({ count: course.charts.length })}
      </span>
    </div>
  {/snippet}

  {#snippet actions()}
    {#if rowDrag !== undefined}
      <DragHandle dnd={rowDrag.dnd} index={rowDrag.index} name={course.name} {disabled} />
    {/if}
    <ToggleButton
      size="xs"
      {expanded}
      label={expanded ? m["common.collapse"]() : m["common.edit"]()}
      {onToggle}
    />
    <RowActionMenu
      {disabled}
      items={[
        {
          label: m["editor.level.order_move_up"](),
          disabled: disabled || !canMoveUp,
          onselect: onMoveUp,
        },
        {
          label: m["editor.level.order_move_down"](),
          disabled: disabled || !canMoveDown,
          onselect: onMoveDown,
        },
        { label: m["editor.course.remove"](), danger: true, disabled, onselect: onDelete },
      ]}
    />
  {/snippet}

  {#snippet children()}
    <div class="flex flex-col gap-4">
      <label class="block">
        <span class="mb-1 block text-[0.8rem] text-white-60">{m["editor.course.name"]()}</span>
        <input
          class="{inputEditorMono} max-w-120"
          type="text"
          value={course.name}
          placeholder={m["editor.course.name_placeholder"]()}
          oninput={(event) =>
            onedit(
              (target) => {
                target.name = event.currentTarget.value;
              },
              m["editor.action.course_name"](),
              "name"
            )}
          {disabled}
        />
      </label>

      <DetailsPanel summary={m["editor.course.constraint"]()} variant="plain" sub={true}>
        <div class="flex flex-wrap gap-x-4 gap-y-1">
          {#each [...COURSE_CONSTRAINTS, ...course.constraints.filter((item) => !COURSE_CONSTRAINTS.includes(item))] as constraint (constraint)}
            <label class="flex cursor-pointer items-center gap-1.5 text-[0.85rem] text-white-75">
              <input
                type="checkbox"
                checked={course.constraints.includes(constraint)}
                {disabled}
                onchange={() => toggleConstraint(constraint)}
              />
              {formatConstraint(constraint)}
            </label>
          {/each}
        </div>
      </DetailsPanel>

      <DetailsPanel summary={m["editor.course.trophy"]()} variant="plain" sub={true}>
        {#snippet actions()}
          <button class={btnGhost} type="button" {disabled} onclick={addTrophy}>
            <Plus class="size-4 shrink-0" aria-hidden="true" />
            {m["editor.course.trophy_add"]()}
          </button>
        {/snippet}
        {#if course.trophies.length > 0}
          <div class="flex flex-col gap-2">
            {#each course.trophies as trophy, index (index)}
              <div class="flex flex-wrap items-center gap-2">
                <input
                  class="{inputEditorMono} max-w-44 flex-1"
                  type="text"
                  list="editor-trophy-names"
                  value={trophy.name}
                  placeholder={m["editor.course.trophy_name"]()}
                  oninput={(event) => setTrophyName(index, event.currentTarget.value)}
                  {disabled}
                />
                <input
                  class="{inputEditorMono} max-w-28"
                  type="text"
                  inputmode="decimal"
                  value={trophy.missrateText}
                  placeholder={m["editor.course.trophy_missrate"]()}
                  oninput={(event) => setTrophyMissrate(index, event.currentTarget.value)}
                  {disabled}
                />
                <input
                  class="{inputEditorMono} max-w-28"
                  type="text"
                  inputmode="decimal"
                  value={trophy.scorerateText}
                  placeholder={m["editor.course.trophy_scorate"]()}
                  oninput={(event) => setTrophyScorerate(index, event.currentTarget.value)}
                  {disabled}
                />
                <button
                  class={btnIconDanger}
                  type="button"
                  {disabled}
                  title={m["editor.course.trophy_remove"]()}
                  aria-label={m["editor.course.trophy_remove"]()}
                  onclick={() => removeTrophy(index)}
                >
                  <Trash2 class="size-4" aria-hidden="true" />
                </button>
              </div>
            {/each}
          </div>
        {:else}
          <p class="text-[0.85rem] text-white-50">{m["editor.course.trophy_empty"]()}</p>
        {/if}
      </DetailsPanel>

      <DetailsPanel
        summary={m["editor.course.charts"]()}
        hint={m["editor.course.charts_hint"]()}
        defaultOpen={true}
        variant="plain"
        sub={true}
      >
        {#snippet actions()}
          <div class="flex flex-wrap gap-2">
            <button class={btnGhost} type="button" {disabled} onclick={openPicker}>
              <Search class="size-4 shrink-0" aria-hidden="true" />
              {m["editor.course.chart.pick"]()}
            </button>
            <button class={btnGhost} type="button" {disabled} onclick={addEmptyChart}>
              <Plus class="size-4 shrink-0" aria-hidden="true" />
              {m["editor.course.chart.add"]()}
            </button>
            <button
              class={btnGhost}
              type="button"
              disabled={disabled || fileBusy}
              onclick={() => fileInput?.click()}
            >
              <FileUp class="size-4 shrink-0" aria-hidden="true" />
              {m["editor.entry.file_pick"]()}
            </button>
            <input
              class="hidden"
              type="file"
              multiple
              accept=".bms,.bme,.bml,.pms,.bmson"
              bind:this={fileInput}
              {disabled}
              onchange={(event) => {
                const files =
                  event.currentTarget.files === null ? [] : [...event.currentTarget.files];
                event.currentTarget.value = "";
                void readCourseFiles(files);
              }}
            />
          </div>
          {#if fileError !== ""}
            <p class="mt-1 text-[0.85rem] text-error">{fileError}</p>
          {/if}
        {/snippet}

        {#if pickerOpen}
          <div class="mb-2">
            <CourseChartPicker
              {entries}
              {disabled}
              onadd={addChartRows}
              onclose={() => (pickerOpen = false)}
            />
          </div>
        {/if}

        {#if course.charts.length > 0}
          <div class="flex flex-col gap-2">
            {#each course.charts as chart, index (chart)}
              {const issue = $derived(courseHashIssue(chart))}
              {const resolution = $derived(
                !dataReady
                  ? "unknown"
                  : courseChartResolvedIn(knownHashes, chart)
                    ? "resolved"
                    : "unresolved"
              )}
              <div {@attach chartDnd.item(() => ({ index, disabled }))} class="panel-inset-tight">
                <div class="flex flex-wrap items-center gap-2">
                  <DragHandle
                    dnd={chartDnd}
                    {index}
                    name={chart.md5 === "" ? chartFallbackName(index) : chart.md5}
                    {disabled}
                  />
                  <input
                    class="{inputEditorMono} min-w-52 flex-1 {issue === 'md5'
                      ? 'border-red-400/60'
                      : ''}"
                    type="text"
                    value={chart.md5}
                    placeholder={m["editor.course.chart.md5"]()}
                    oninput={(event) => setChartMd5(index, event.currentTarget.value)}
                    {disabled}
                  />
                  <input
                    class="{inputEditorMono} min-w-52 flex-[1.4] {issue === 'sha256'
                      ? 'border-red-400/60'
                      : ''}"
                    type="text"
                    value={chart.sha256}
                    placeholder={m["editor.course.chart.sha256"]()}
                    oninput={(event) => setChartSha256(index, event.currentTarget.value)}
                    {disabled}
                  />
                  <input
                    class="{inputEditorMono} max-w-24"
                    type="text"
                    value={chart.levelText}
                    placeholder={m["editor.course.chart.level"]()}
                    oninput={(event) => setChartLevel(index, event.currentTarget.value)}
                    {disabled}
                  />
                </div>
                <div class="mt-1.5 flex flex-wrap items-center gap-2">
                  <span
                    class="text-[0.8rem] {resolution === 'resolved'
                      ? 'text-success'
                      : resolution === 'unknown'
                        ? 'text-white-40'
                        : 'text-amber-300'}"
                  >
                    {resolution === "resolved"
                      ? m["editor.course.chart.resolved"]()
                      : resolution === "unknown"
                        ? m["editor.course.chart.unknown"]()
                        : m["editor.course.chart.unresolved"]()}
                  </span>
                  {#if issue === "missing"}
                    <span class="text-[0.8rem] text-error">
                      {m["editor.course.chart.identity"]()}
                    </span>
                  {:else if issue !== "ok"}
                    <span class="text-[0.8rem] text-error">
                      {m["editor.course.chart.hash_invalid"]({ field: issue })}
                    </span>
                  {/if}
                  <div class="ml-auto flex items-center gap-1">
                    <RowActionMenu
                      {disabled}
                      items={[
                        {
                          label: m["editor.level.order_move_up"](),
                          disabled,
                          onselect: () => moveChart(index, -1),
                        },
                        {
                          label: m["editor.level.order_move_down"](),
                          disabled,
                          onselect: () => moveChart(index, 1),
                        },
                        {
                          label: m["editor.course.lookup.action"](),
                          disabled,
                          onselect: () => {
                            lookupIndex = lookupIndex === index ? null : index;
                          },
                        },
                        {
                          label: m["editor.course.chart.remove"](),
                          danger: true,
                          disabled,
                          onselect: () => removeChart(index),
                        },
                      ]}
                    />
                  </div>
                </div>
              </div>
              {#if lookupIndex === index}
                <CourseChartLookup
                  chart={{ md5: chart.md5, sha256: chart.sha256 }}
                  {entries}
                  onclose={() => (lookupIndex = null)}
                />
              {/if}
            {/each}
          </div>
        {:else}
          <p class="text-[0.85rem] text-white-50">{m["editor.course.charts_empty"]()}</p>
        {/if}
      </DetailsPanel>

      {#if Object.keys(course.extra).length > 0}
        <details class="rounded-glass-sm border border-white-10 p-2">
          <summary class="cursor-pointer text-[0.8rem] text-white-50">
            {m["editor.course.extra"]()}
          </summary>
          <pre
            class="mt-1 max-h-40 overflow-auto font-mono text-[0.75rem] whitespace-pre-wrap text-white-60">{JSON.stringify(
              course.extra,
              null,
              2
            )}</pre>
        </details>
      {/if}
    </div>

    <datalist id="editor-trophy-names">
      {#each TROPHY_NAMES as name (name)}
        <option value={name}></option>
      {/each}
    </datalist>
  {/snippet}
</CourseRow>
