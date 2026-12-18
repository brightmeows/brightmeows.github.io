<script lang="ts">
  import CoursePanel from "#lib/components/bms/CoursePanel.svelte";
  import type { EditorNotice } from "#lib/controllers/editor.js";
  import type { TableModel } from "#lib/data/table-page-model.svelte.js";

  /**
   * 段位卡：段位面板的锚点包装。分区显隐与计数由页面按钮行承担，查看态与
   * 编辑态共用同一包装。接线走模型窄面；拖拽落点键（dropTargetKey）属主
   * 仍是页面（与全页拖拽遮罩共用同一状态，见 BmsTablePage 头注），经 prop 下行。
   */
  interface Props {
    editing: boolean;
    model: CourseCardModel;
    /** 段位行拖拽落点键（页面级拖拽路由写入）。 */
    dropTargetKey?: string | null | undefined;
  }

  let { editing, model, dropTargetKey = null }: Props = $props();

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

<div id="course-list" class="scroll-mt-20">
  {@render content()}
</div>
