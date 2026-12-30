<script lang="ts">
  import type { Snippet } from "svelte";

  import TableOverviewPanel from "#lib/components/bms/TableOverviewPanel.svelte";
  import type { EditorNotice } from "#lib/controllers/editor.js";
  import type { TableModel } from "#lib/data/table-page-model.svelte.js";

  /**
   * 头部卡：概览面板的锚点包装。分区显隐由页面按钮行与挂载过滤管理，查看态
   * 与编辑态共用同一包装；面板接线收在卡内，模型走窄面（bind 经模型
   * getter/setter 落账）。等级参考状态属主仍是页面组件（目录生成消费），经
   * bind 透传，见 src/AGENTS.md 的数据与边界节。
   */
  interface Props {
    editing: boolean;
    model: HeaderCardModel;
    /** 头部 JSON 地址；有值时概览内挂等级参考折叠区。 */
    headerUrl?: string | undefined;
    /** 编辑态头部卡的管理扩展槽（改 id、删除）；未提供时不渲染。 */
    management?: Snippet | undefined;
    levelRefHasData?: boolean;
    levelRefLoadState?: "idle" | "loading" | "done" | "not-found" | "error";
  }

  let {
    editing,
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
    | "action"
  >;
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
    runAction={model.action}
    onNotice={(value: EditorNotice) => (model.notice = value)}
  />
{/snippet}

<div id="overview" class="scroll-mt-20">
  {@render content()}
</div>
