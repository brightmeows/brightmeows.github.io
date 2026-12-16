<script lang="ts">
  import ContentHub from "#lib/components/content/ContentHub.svelte";
  import PageHero from "#lib/components/layout/PageHero.svelte";
  import PageShell from "#lib/components/layout/PageShell.svelte";
  import type { ContentTab, TimelineEntry } from "#lib/types/post.js";

  /**
   * 内容中心页的壳：hero 加内容面板。/posts/ 与博客、杂记两个分类页签地址共用，
   * 页签栏渲染为链接；首页区块不走这里，它有自己的标题行并本地切换页签。
   */
  interface Props {
    heading: string;
    intro: string;
    meta: string;
    /** 全量条目，组件内按激活页签过滤 */
    entries: TimelineEntry[];
    /** 当前地址对应的页签 */
    active: ContentTab;
  }

  let { heading, intro, meta, entries, active }: Props = $props();
</script>

<PageShell hero={heroPane} panes={[contentPane]} />

{#snippet heroPane()}
  <PageHero titleText={heading} {intro} {meta}>
    {#snippet title()}{heading}{/snippet}
  </PageHero>
{/snippet}

{#snippet contentPane()}
  <ContentHub {entries} {active} links />
{/snippet}
