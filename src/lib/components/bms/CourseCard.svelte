<script lang="ts">
  import ChevronDown from "@lucide/svelte/icons/chevron-down";

  import CoursePanel from "#lib/components/bms/CoursePanel.svelte";
  import { badgeCountSm } from "#lib/constants/ui-classes.js";
  import type { EditorNotice } from "#lib/controllers/editor.js";
  import type { TableModel } from "#lib/data/table-page-model.svelte.js";
  import { m } from "#lib/paraglide/messages.js";

  /**
   * 段位卡：段位面板的查看/编辑双包装（编辑锚点 div、查看 details 折叠与
   * 计数徽章）。接线走模型窄面；拖拽落点键（dropTargetKey）属主仍是页面
   * （与全页拖拽遮罩共用同一状态，见 BmsTablePage 头注），经 prop 下行。
   */
  interface Props {
    editing: boolean;
    /** 查看态折叠开合；编辑态恒渲染，挂载过滤在页面。 */
    open: boolean;
    onToggle: (open: boolean) => void;
    model: CourseCardModel;
    /** 查看态摘要徽章计数；data 未就绪时页面传 undefined，徽章不渲染。 */
    count?: number | undefined;
    /** 段位行拖拽落点键（页面级拖拽路由写入）。 */
    dropTargetKey?: string | null | undefined;
  }

  let { editing, open, onToggle, model, count = undefined, dropTargetKey = null }: Props = $props();

  /** 段位卡窄面：段位面板依赖成员的显式清单。 */
  type CourseCardModel = Pick<
    TableModel,
    | "courseGroups"
    | "courseModel"
    | "entries"
    | "symbol"
    | "dataReady"
    | "busy"
    | "notice"
    | "markDirty"
    | "captureForUndo"
  >;

  function handleToggle(event: Event): void {
    if (event.currentTarget instanceof HTMLDetailsElement) onToggle(event.currentTarget.open);
  }
</script>

{#snippet content()}
  <CoursePanel
    {editing}
    groups={model.courseGroups}
    bind:model={model.courseModel}
    entries={model.entries}
    symbol={model.symbol}
    dataReady={model.dataReady}
    nested={model.courseModel.shape === "nested"}
    disabled={editing ? model.busy || !model.dataReady : false}
    {dropTargetKey}
    onChange={model.markDirty}
    onBeforeChange={model.captureForUndo}
    onNotice={(value: EditorNotice) => (model.notice = value)}
  />
{/snippet}

{#if editing}
  <div id="course-list" class="scroll-mt-20">
    {@render content()}
  </div>
{:else}
  <details id="course-list" class="scroll-mt-20" {open} ontoggle={handleToggle}>
    <summary
      class="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-glass-sm py-2 text-[1.05rem] font-semibold text-white [&::-webkit-details-marker]:hidden"
    >
      <ChevronDown
        class="size-4 shrink-0 text-white-50 transition-transform {open ? 'rotate-180' : ''}"
        aria-hidden="true"
      />
      {m["editor.course.section"]()}
      {#if count !== undefined}
        <span class={badgeCountSm}>{count}</span>
      {/if}
    </summary>
    <div class="pt-4">
      {@render content()}
    </div>
  </details>
{/if}
