<script lang="ts">
  import EntriesPanel from "#lib/components/bms/EntriesPanel.svelte";
  import type { EntriesPanelModel } from "#lib/data/table-page-model.svelte.js";

  /**
   * 谱面卡：条目面板的锚点包装。分区显隐与计数由页面按钮行承担，查看态与
   * 编辑态共用同一包装；接线走 EntriesPanelModel 窄面（#416 先例原样复用）；
   * 隐藏等级与未指派筛选状态属主仍是页面（跨模式切换保留），经 bind 透传。
   * 暂存浮条与拖拽路由留页面：浮条的 DOM 位次与层叠是行为冻结的一部分
   * （见 BmsTablePage 头注），跨卡动作也不属单卡。
   */
  interface Props {
    editing: boolean;
    model: EntriesPanelModel;
    onAddDrawerOpenChange: (open: boolean) => void;
    onEditDrawerOpenChange?: ((open: boolean) => void) | undefined;
    hiddenLevels?: Set<string>;
    hideUnassigned?: boolean;
  }

  let {
    editing,
    model,
    onAddDrawerOpenChange,
    onEditDrawerOpenChange = undefined,
    hiddenLevels = $bindable(new Set<string>()),
    hideUnassigned = $bindable(false),
  }: Props = $props();
</script>

{#snippet content()}
  <EntriesPanel
    {editing}
    {model}
    {onAddDrawerOpenChange}
    {onEditDrawerOpenChange}
    bind:hiddenLevels
    bind:hideUnassigned
  />
{/snippet}

<div id="charts-list" class="scroll-mt-20">
  {@render content()}
</div>
