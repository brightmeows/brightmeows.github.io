<script lang="ts">
  import TimelineRow from "#lib/components/content/TimelineRow.svelte";
  import type { TimelineEntry } from "#lib/types/post.js";
  import { groupByDate } from "#lib/utils/content/timeline.js";

  /**
   * 时间线：按日分组，日期单独一行做组头，同日条目共享；条目左侧是圆点加竖线，
   * 线从第一个圆点中心连到最后一个圆点中心（穿过中间的组头），首尾不外伸。
   * 始终展开，不做折叠。左列 20px 留给点线，行内容从 20px 起。
   * 线取 white-20，与 chip 描边同档，线和控件的视觉权重一致。
   * 组以索引为键：分组不重排输入，同一日期可以在不相邻的位置重复出现。
   * 两层 ol 都显式带 role="list"：list-none 下 Safari 不把它们暴露为列表。
   */
  interface Props {
    /** 已按呈现顺序排好的条目 */
    entries: TimelineEntry[];
    /** 是否显示分类徽章，默认显示 */
    showCategory?: boolean | undefined;
  }

  let { entries, showCategory = true }: Props = $props();

  const days = $derived(groupByDate(entries));
  const lastHref = $derived(entries.at(-1)?.href);
</script>

<ol role="list" class="m-0 list-none p-0">
  {#each days as day, dayIndex (dayIndex)}
    {const firstDay = $derived(dayIndex === 0)}
    <li class="p-0">
      <time
        datetime={day.date}
        class="relative block pl-5 font-mono text-[0.85rem] leading-5 text-white-60 {firstDay
          ? 'pt-2'
          : 'pt-4'}"
      >
        {#if !firstDay}
          <span class="absolute inset-y-0 left-[5px] w-px bg-white-20" aria-hidden="true"></span>
        {/if}
        {day.date}
      </time>
      <ol role="list" class="m-0 list-none p-0">
        {#each day.entries as entry, index (entry.href)}
          {const isFirst = $derived(firstDay && index === 0)}
          {const isLast = $derived(entry.href === lastHref)}
          <li class="relative p-0">
            {#if !isFirst || !isLast}
              <span
                class="absolute left-[5px] w-px bg-white-20 {isFirst
                  ? 'top-5 bottom-0'
                  : isLast
                    ? 'top-0 h-5'
                    : 'inset-y-0'}"
                aria-hidden="true"
              ></span>
            {/if}
            <span
              class="absolute top-4 left-[1.5px] size-2 rounded-full bg-accent"
              aria-hidden="true"
            ></span>
            <TimelineRow {entry} {showCategory} />
          </li>
        {/each}
      </ol>
    </li>
  {/each}
</ol>
