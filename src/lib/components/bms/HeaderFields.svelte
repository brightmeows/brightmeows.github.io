<script lang="ts">
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import ChevronRight from "@lucide/svelte/icons/chevron-right";

  import HeaderField from "./HeaderField.svelte";
  import LevelOrderEditor from "./LevelOrderEditor.svelte";
  import LevelRefTable from "./LevelRefTable.svelte";

  import InlineEmpty from "#lib/components/ui/InlineEmpty.svelte";
  import { btnDisclosure } from "#lib/constants/ui-classes.js";
  import type { EditorNotice } from "#lib/controllers/editor.js";
  import { m } from "#lib/paraglide/messages.js";

  /**
   * 头部字段区：两态共用同一套字段单元（HeaderField 查看 readonly input 去边框
   * 底色，与编辑输入仍是同一个 input 元素）。查看态压成三行：四个字段两行
   * 行内标签值，第三行是等级顺序、其他头部字段与等级参考三个行内折叠开关，
   * 展开内容落在下方；编辑态保持表单与竖排折叠面板。三块折叠区共用同一批
   * 原生 details（view 态 summary 隐形、由第三行按钮经 bind:open 驱动，两态
   * 切换不重挂载等级参考）。等级顺序查看态胶囊流、编辑态 LevelOrderEditor
   * 行列表，形态差异是刻意选择：信息等价，编辑态的增删排序按钮没有查看态
   * 对应物。extra 自定义字段两态都只读展示，编辑器不提供 header 自定义字段的编辑。
   */
  interface Props {
    editing: boolean;
    name: string;
    symbol: string;
    tag: string;
    mode: string;
    levels: string[];
    extraJson: string;
    /** 头部 JSON 地址；有值时第三块折叠区挂等级参考。 */
    headerUrl?: string | undefined;
    levelRefHasData?: boolean;
    levelRefLoadState?: "idle" | "loading" | "done" | "not-found" | "error";
    disabled?: boolean;
    onchange?: (() => void) | undefined;
    /** 动作事务入口（等级顺序编辑的更改记录）。 */
    runAction?:
      | ((label: string, run: () => void, options?: { key?: string | undefined }) => void)
      | undefined;
    /** 删除类撤销通知的出口（dock notice 区渲染撤销按钮）；缺省不通知。 */
    onNotice?: ((notice: EditorNotice) => void) | undefined;
  }

  let {
    editing,
    name = $bindable(""),
    symbol = $bindable(""),
    tag = $bindable(""),
    mode = $bindable(""),
    levels = $bindable([]),
    extraJson,
    headerUrl = undefined,
    levelRefHasData = $bindable(false),
    levelRefLoadState = $bindable("idle"),
    disabled = false,
    onchange,
    runAction = undefined,
    onNotice = undefined,
  }: Props = $props();

  const showLevelRef = $derived(
    headerUrl !== undefined && headerUrl !== "" && levelRefLoadState !== "not-found"
  );

  let levelsOpen = $state(false);
  let extraOpen = $state(false);
  let levelRefOpen = $state(false);

  // 模式切换重置三块折叠区：查看态与编辑态都从收起开始。
  $effect(() => {
    void editing;
    levelsOpen = false;
    extraOpen = false;
    levelRefOpen = false;
  });

  const editSummary =
    "flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-1 px-0 py-2.5 text-[0.95rem] text-white-85 transition-colors hover:text-white focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:outline-none [&::-webkit-details-marker]:hidden";
</script>

<div class={editing ? "flex flex-col gap-4" : "flex flex-col gap-y-2"}>
  <div class="grid w-full sm:grid-cols-2 {editing ? 'gap-4' : 'gap-x-8 gap-y-2'}">
    <HeaderField
      label={m["editor.fields.name"]()}
      bind:value={name}
      {editing}
      required={true}
      {disabled}
      {onchange}
    />
    <HeaderField
      label={m["editor.fields.symbol"]()}
      bind:value={symbol}
      {editing}
      required={true}
      {disabled}
      {onchange}
    />
    <HeaderField
      label={m["editor.fields.tag"]()}
      bind:value={tag}
      {editing}
      {disabled}
      {onchange}
    />
    <HeaderField
      label={m["editor.fields.mode"]()}
      bind:value={mode}
      {editing}
      {disabled}
      {onchange}
    />
  </div>

  {#if !editing}
    <div class="flex flex-wrap items-center gap-x-4 gap-y-1">
      <button
        class={btnDisclosure}
        type="button"
        aria-expanded={levelsOpen}
        aria-controls="hf-panel-levels"
        onclick={() => (levelsOpen = !levelsOpen)}
      >
        <ChevronRight
          class="size-3.5 flex-none text-white-50 transition-transform {levelsOpen
            ? 'rotate-90'
            : ''}"
          aria-hidden="true"
        />
        {m["editor.fields.level_order"]()}
      </button>
      <button
        class={btnDisclosure}
        type="button"
        aria-expanded={extraOpen}
        aria-controls="hf-panel-extra"
        onclick={() => (extraOpen = !extraOpen)}
      >
        <ChevronRight
          class="size-3.5 flex-none text-white-50 transition-transform {extraOpen
            ? 'rotate-90'
            : ''}"
          aria-hidden="true"
        />
        {m["editor.fields.extra_title"]()}
      </button>
      {#if showLevelRef && headerUrl !== undefined}
        <button
          id="level-ref"
          class={btnDisclosure}
          type="button"
          aria-expanded={levelRefOpen}
          aria-controls="hf-panel-levelref"
          onclick={() => (levelRefOpen = !levelRefOpen)}
        >
          <ChevronRight
            class="size-3.5 flex-none text-white-50 transition-transform {levelRefOpen
              ? 'rotate-90'
              : ''}"
            aria-hidden="true"
          />
          {m["levelref.heading"]()}
        </button>
      {/if}
    </div>
  {/if}

  <details bind:open={levelsOpen} class={editing || levelsOpen ? "" : "hidden"}>
    <summary class={editing ? editSummary : "hidden"}>
      {#if editing}
        <h2 class="m-0 font-semibold">{m["editor.fields.level_order"]()}</h2>
        <span class="text-[0.85rem] text-white-50">{m["editor.level.order_hint"]()}</span>
        <ChevronDown
          class="ml-auto size-4 flex-none text-white-50 transition-transform {levelsOpen
            ? 'rotate-180'
            : ''}"
          aria-hidden="true"
        />
      {/if}
    </summary>
    <div
      id="hf-panel-levels"
      class={editing ? "border-t border-white-10 pt-3" : "border-t border-white-10 pt-2"}
    >
      {#if editing}
        <LevelOrderEditor bind:levels {disabled} {onchange} {runAction} {onNotice} />
      {:else if levels.length > 0}
        <div class="flex flex-wrap gap-2">
          {#each levels as level (level)}
            <span
              class="rounded-glass-sm border border-white-10 bg-white-5 px-2 py-0.5 text-[0.8rem] text-white-75"
            >
              {level}
            </span>
          {/each}
        </div>
      {:else}
        <InlineEmpty text={m["common.none"]()} />
      {/if}
    </div>
  </details>

  <details bind:open={extraOpen} class={editing || extraOpen ? "" : "hidden"}>
    <summary class={editing ? editSummary : "hidden"}>
      {#if editing}
        <h2 class="m-0 font-semibold">{m["editor.fields.extra_title"]()}</h2>
        <ChevronDown
          class="ml-auto size-4 flex-none text-white-50 transition-transform {extraOpen
            ? 'rotate-180'
            : ''}"
          aria-hidden="true"
        />
      {/if}
    </summary>
    <div
      id="hf-panel-extra"
      class={editing ? "border-t border-white-10 pt-3" : "border-t border-white-10 pt-2"}
    >
      {#if extraJson.trim() !== "" && extraJson.trim() !== "{}"}
        <pre
          class="max-h-64 overflow-auto font-mono text-[0.8rem] whitespace-pre-wrap text-white-70">{extraJson}</pre>
      {:else}
        <InlineEmpty text={m["common.none"]()} />
      {/if}
    </div>
  </details>

  {#if showLevelRef && headerUrl !== undefined}
    <details bind:open={levelRefOpen} class={editing || levelRefOpen ? "" : "hidden"}>
      <summary id={editing ? "level-ref" : undefined} class={editing ? editSummary : "hidden"}>
        {#if editing}
          <h2 class="m-0 font-semibold">{m["levelref.heading"]()}</h2>
          <ChevronDown
            class="ml-auto size-4 flex-none text-white-50 transition-transform {levelRefOpen
              ? 'rotate-180'
              : ''}"
            aria-hidden="true"
          />
        {/if}
      </summary>
      <div
        id="hf-panel-levelref"
        class={editing ? "border-t border-white-10 pt-3" : "border-t border-white-10 pt-2"}
      >
        <LevelRefTable
          {headerUrl}
          bind:hasData={levelRefHasData}
          bind:loadState={levelRefLoadState}
        />
      </div>
    </details>
  {/if}
</div>
