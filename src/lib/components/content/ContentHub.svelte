<script lang="ts">
  import PostTimeline from "#lib/components/content/PostTimeline.svelte";
  import { CONTENT_TAB_HREFS, POST_CATEGORIES } from "#lib/constants/content.js";
  import { btnChip, btnChipOnAccent } from "#lib/constants/ui-classes.js";
  import { m } from "#lib/paraglide/messages.js";
  import type { ContentTab, TimelineEntry } from "#lib/types/post.js";
  import { selectTimelineEntries } from "#lib/utils/content/timeline.js";

  /**
   * 内容中心：分类页签栏加时间线。四个列表页签地址共用，页签渲染为链接
   * （地址随页签变，激活态来自路由）；首页区块直接渲染本组件且关闭 links，
   * 页签退化为本地按钮（激活态是组件内状态）。时间线始终展开，不认 order。
   */
  interface Props {
    /** 全量条目，组件内按激活页签过滤 */
    entries: TimelineEntry[];
    /** 当前地址对应的页签（links 模式下由路由给定） */
    active?: ContentTab | undefined;
    /** 页签渲染为链接；关闭时为本地按钮，激活态从“全部”起 */
    links?: boolean;
  }

  let { entries, active = "all", links = false }: Props = $props();

  let selected = $state<ContentTab>("all");

  const current = $derived(links ? active : selected);
  const tabs = $derived.by(() => [
    { id: "all" as const, label: m["content.all"]() },
    ...POST_CATEGORIES.map((category) => ({ id: category.id, label: category.label() })),
  ]);
  const visible = $derived(selectTimelineEntries(entries, current));
</script>

<div class="mb-5 flex flex-wrap gap-2">
  {#each tabs as tab (tab.id)}
    {@const isActive = tab.id === current}
    {#if links}
      <a
        href={CONTENT_TAB_HREFS[tab.id]}
        class={isActive ? btnChipOnAccent : btnChip}
        aria-current={isActive ? "page" : undefined}
      >
        {tab.label}
      </a>
    {:else}
      <button
        type="button"
        class={isActive ? btnChipOnAccent : btnChip}
        aria-pressed={isActive}
        onclick={() => {
          selected = tab.id;
        }}
      >
        {tab.label}
      </button>
    {/if}
  {/each}
</div>

{#if visible.length === 0}
  <div class="text-center text-white-70">{m["content.no_posts"]()}</div>
{:else}
  <PostTimeline entries={visible} />
{/if}
