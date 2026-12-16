<script lang="ts">
  import { getCategory } from "#lib/constants/content.js";
  import { badgeCountSm, linkInline } from "#lib/constants/ui-classes.js";
  import type { TimelineEntry } from "#lib/types/post.js";

  /**
   * 时间线的一行：整行是标题链接，右侧恒显分类徽章。标题用 accent 色与粗体
   * 承接原文章卡片的配色；左侧 20px 留给时间线的圆点与竖线，悬停底色从行内容起。
   * 徽章默认显示；整页同类的章目录页关掉，同一个词重复一屏没有区分作用。
   */
  interface Props {
    entry: TimelineEntry;
    /** 是否显示分类徽章 */
    showCategory?: boolean | undefined;
  }

  let { entry, showCategory = true }: Props = $props();
</script>

<a
  href={entry.href}
  class="{linkInline} ml-5 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-r-glass-sm py-2 pr-3 transition-colors duration-200 hover:bg-white-5"
>
  <span class="text-[1rem] leading-normal font-bold">{entry.title}</span>
  {#if entry.note}
    <span class="text-[0.85rem] font-normal text-white-60">{entry.note}</span>
  {/if}
  {#if showCategory}
    <span class="{badgeCountSm} text-white-70">{getCategory(entry.category).label()}</span>
  {/if}
</a>
