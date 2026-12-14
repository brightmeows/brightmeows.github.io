<script lang="ts">
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import type { Snippet } from "svelte";

  import TableOverviewPanel from "#lib/components/bms/TableOverviewPanel.svelte";
  import type { EditorNotice } from "#lib/controllers/editor.js";
  import type { TableModel } from "#lib/data/table-page-model.svelte.js";
  import { m } from "#lib/paraglide/messages.js";

  /**
   * 头部卡：概览面板的查看/编辑双包装。编辑态是锚点 div（页面按 ?show= 过滤
   * 挂载），查看态是 details 折叠；面板接线收在卡内，模型走窄面（bind 经模型
   * getter/setter 落账）。等级参考状态属主仍是页面组件（目录生成消费），经
   * bind 透传，见 src/AGENTS.md 的数据与边界节。
   */
  interface Props {
    editing: boolean;
    /** 查看态折叠开合；编辑态恒渲染，挂载过滤在页面。 */
    open: boolean;
    onToggle: (open: boolean) => void;
    model: HeaderCardModel;
    /** 头部 JSON 地址；有值时概览内挂等级参考折叠区。 */
    headerUrl?: string | undefined;
    /** 编辑态头部卡的管理扩展槽（改 id、删除）；副本模式由页面置空传入。 */
    management?: Snippet | undefined;
    levelRefHasData?: boolean;
    levelRefLoadState?: "idle" | "loading" | "done" | "not-found" | "error";
  }

  let {
    editing,
    open,
    onToggle,
    model,
    headerUrl = undefined,
    management = undefined,
    levelRefHasData = $bindable(false),
    levelRefLoadState = $bindable("idle"),
  }: Props = $props();

  /** 头部卡窄面：概览面板依赖成员的显式清单，bind 经模型 getter/setter 落账。 */
  type HeaderCardModel = Pick<
    TableModel,
    | "name"
    | "symbol"
    | "tag"
    | "headerMode"
    | "levels"
    | "extraHeader"
    | "busy"
    | "dataReady"
    | "notice"
    | "markDirty"
  >;

  function handleToggle(event: Event): void {
    if (event.currentTarget instanceof HTMLDetailsElement) onToggle(event.currentTarget.open);
  }
</script>

{#snippet content()}
  <TableOverviewPanel
    {editing}
    bind:name={model.name}
    bind:symbol={model.symbol}
    bind:tag={model.tag}
    bind:headerMode={model.headerMode}
    bind:levels={model.levels}
    extraHeader={model.extraHeader}
    disabled={editing ? model.busy || !model.dataReady : false}
    {headerUrl}
    bind:levelRefHasData
    bind:levelRefLoadState
    {management}
    onChange={model.markDirty}
    onNotice={(value: EditorNotice) => (model.notice = value)}
  />
{/snippet}

{#if editing}
  <div id="overview" class="scroll-mt-20">
    {@render content()}
  </div>
{:else}
  <details id="overview" class="scroll-mt-20" {open} ontoggle={handleToggle}>
    <summary
      class="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-glass-sm py-2 text-[1.05rem] font-semibold text-white [&::-webkit-details-marker]:hidden"
    >
      <ChevronDown
        class="size-4 shrink-0 text-white-50 transition-transform {open ? 'rotate-180' : ''}"
        aria-hidden="true"
      />
      {m["editor.frame.header"]()}
    </summary>
    <div class="pt-4">
      {@render content()}
    </div>
  </details>
{/if}
