<script lang="ts">
  import PostTimeline from "#lib/components/content/PostTimeline.svelte";
  import { CONTENT_TAB_HREFS, POST_CATEGORIES } from "#lib/constants/content.js";
  import { btnChip, btnChipOnAccent } from "#lib/constants/ui-classes.js";
  import { m } from "#lib/paraglide/messages.js";
  import type { ContentTab, TimelineEntry } from "#lib/types/post.js";
  import { selectTimelineEntries } from "#lib/utils/content/timeline.js";

  /**
   * 内容中心：分类页签栏加时间线。四个列表页签地址共用，页签渲染为链接
   * （地址随页签变，激活态来自路由，普通链接加 aria-current）；首页区块直接
   * 渲染本组件且关闭 links，页签在同一页面内切换内容区，按 ARIA tabs 实现：
   * tablist、tab、tabpanel 经 id 关联，方向键循环、Home 与 End 跳首尾；
   * 键盘监听挂在每枚页签上，tablist 自身不聚焦（焦点停靠点只在页签）。
   * 时间线始终展开，不认 order。
   */
  interface Props {
    /** 全量条目，组件内按激活页签过滤 */
    entries: TimelineEntry[];
    /** 当前地址对应的页签（links 模式下由路由给定） */
    active?: ContentTab | undefined;
    /** 页签渲染为链接；关闭时为本地 ARIA 页签，激活态从“全部”起 */
    links?: boolean;
  }

  let { entries, active = "all", links = false }: Props = $props();

  /** 首页面板的 id：页签经 aria-controls 指向它，它经 aria-labelledby 指回当前页签。 */
  const PANEL_ID = "content-hub-panel";

  let selected = $state<ContentTab>("all");

  const current = $derived(links ? active : selected);
  const tabs = $derived.by(() => [
    { id: "all" as const, label: m["content.all"]() },
    ...POST_CATEGORIES.map((category) => ({ id: category.id, label: category.label() })),
  ]);
  const visible = $derived(selectTimelineEntries(entries, current));

  function tabId(id: ContentTab): string {
    return `content-hub-tab-${id}`;
  }

  /** 方向键循环、Home 与 End 跳首尾：选中即切换内容，焦点跟着移到新页签。 */
  function onTabKeydown(event: KeyboardEvent & { currentTarget: HTMLButtonElement }): void {
    const index = tabs.findIndex((tab) => tab.id === selected);
    const count = tabs.length;
    let next: number;
    if (event.key === "ArrowRight") {
      next = (index + 1) % count;
    } else if (event.key === "ArrowLeft") {
      next = (index - 1 + count) % count;
    } else if (event.key === "Home") {
      next = 0;
    } else if (event.key === "End") {
      next = count - 1;
    } else {
      return;
    }
    event.preventDefault();
    const target = tabs[next];
    if (target === undefined) {
      return;
    }
    selected = target.id;
    const tabButtons =
      event.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>("[role='tab']");
    tabButtons?.[next]?.focus();
  }
</script>

{#snippet content()}
  {#if visible.length === 0}
    <div class="text-center text-white-70">{m["content.no_posts"]()}</div>
  {:else}
    <PostTimeline entries={visible} />
  {/if}
{/snippet}

{#if links}
  <div class="mb-5 flex flex-wrap gap-2">
    {#each tabs as tab (tab.id)}
      <a
        href={CONTENT_TAB_HREFS[tab.id]}
        class={tab.id === current ? btnChipOnAccent : btnChip}
        aria-current={tab.id === current ? "page" : undefined}
      >
        {tab.label}
      </a>
    {/each}
  </div>
  {@render content()}
{:else}
  <div class="mb-5 flex flex-wrap gap-2" role="tablist" aria-label={m["content.title"]()}>
    {#each tabs as tab (tab.id)}
      {const isSelected = $derived(tab.id === selected)}
      <button
        type="button"
        role="tab"
        id={tabId(tab.id)}
        class={isSelected ? btnChipOnAccent : btnChip}
        aria-selected={isSelected}
        aria-controls={PANEL_ID}
        tabindex={isSelected ? 0 : -1}
        onclick={() => {
          selected = tab.id;
        }}
        onkeydown={onTabKeydown}
      >
        {tab.label}
      </button>
    {/each}
  </div>
  <div id={PANEL_ID} role="tabpanel" aria-labelledby={tabId(selected)}>
    {@render content()}
  </div>
{/if}
