<script lang="ts">
  import ChevronDown from "@lucide/svelte/icons/chevron-down";

  import EntriesPanel from "#lib/components/bms/EntriesPanel.svelte";
  import { badgeCountSm } from "#lib/constants/ui-classes.js";
  import type { EntriesPanelModel } from "#lib/data/table-page-model.svelte.js";
  import { m } from "#lib/paraglide/messages.js";

  /**
   * 谱面卡：条目面板的查看/编辑双包装（编辑锚点 div、查看 details 折叠与
   * 计数徽章）。接线走 EntriesPanelModel 窄面（#416 先例原样复用）；
   * 隐藏等级与未指派筛选状态属主仍是页面（跨模式切换保留），经 bind 透传。
   * 暂存浮条与拖拽路由留页面：浮条的 DOM 位次与层叠是行为冻结的一部分
   * （见 BmsTablePage 头注），跨卡动作也不属单卡。
   */
  interface Props {
    editing: boolean;
    /** 查看态折叠开合；编辑态恒渲染，挂载过滤在页面。 */
    open: boolean;
    onToggle: (open: boolean) => void;
    model: EntriesPanelModel;
    /** 查看态摘要徽章计数；data 未就绪时页面传 undefined，徽章不渲染。 */
    count?: number | undefined;
    onAddDrawerOpenChange: (open: boolean) => void;
    hiddenLevels?: Set<string>;
    hideUnassigned?: boolean;
  }

  let {
    editing,
    open,
    onToggle,
    model,
    count = undefined,
    onAddDrawerOpenChange,
    hiddenLevels = $bindable(new Set<string>()),
    hideUnassigned = $bindable(false),
  }: Props = $props();

  function handleToggle(event: Event): void {
    if (event.currentTarget instanceof HTMLDetailsElement) onToggle(event.currentTarget.open);
  }
</script>

{#snippet content()}
  <EntriesPanel {editing} {model} {onAddDrawerOpenChange} bind:hiddenLevels bind:hideUnassigned />
{/snippet}

{#if editing}
  <div id="charts-list" class="scroll-mt-20">
    {@render content()}
  </div>
{:else}
  <details id="charts-list" class="scroll-mt-20" {open} ontoggle={handleToggle}>
    <summary
      class="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-glass-sm py-2 text-[1.05rem] font-semibold text-white [&::-webkit-details-marker]:hidden"
    >
      <ChevronDown
        class="size-4 shrink-0 text-white-50 transition-transform {open ? 'rotate-180' : ''}"
        aria-hidden="true"
      />
      {m["editor.entries.section"]()}
      {#if count !== undefined}
        <span class={badgeCountSm}>{count}</span>
      {/if}
    </summary>
    <div class="pt-4">
      {@render content()}
    </div>
  </details>
{/if}
