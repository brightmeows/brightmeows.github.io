<script lang="ts">
  import "katex/dist/katex.min.css";
  import { onDestroy, onMount } from "svelte";
  import type { Snippet } from "svelte";
  /**
   * Markdown 正文渲染容器：katex CSS 本地 import（不依赖 katex 内部 class 命名，
   * [&_.katex] 系选择器在 0.18 内部 class 前缀化后已验证不受影响）；标题锚点
   * innerHTML 的 path 数据取自 lucide 并注明来源。
   */

  import { m } from "#lib/paraglide/messages.js";
  import { slugifyHeadingText } from "#lib/utils/infra/slugify.js";

  interface Props {
    className?: string;
    children: Snippet;
  }

  let { className = "", children }: Props = $props();

  let container: HTMLDivElement | null = $state(null);
  let observer: MutationObserver | null = null;
  let scheduled = false;

  function ensureHeadingAnchors(): void {
    if (!container) return;

    const headings = Array.from(container.querySelectorAll("h1,h2,h3,h4,h5,h6"));
    const usedIds: Record<string, number> = {};

    for (const heading of headings) {
      const existingAnchor = heading.querySelector(":scope > a.heading-anchor");
      if (existingAnchor) continue;

      const rawText = (heading.textContent ?? "").trim();
      const baseId = heading.id?.trim() || slugifyHeadingText(rawText);

      const currentCount = usedIds[baseId] ?? 0;
      usedIds[baseId] = currentCount + 1;
      const id = heading.id?.trim()
        ? heading.id.trim()
        : currentCount === 0
          ? baseId
          : `${baseId}-${currentCount + 1}`;

      heading.id = id;

      const anchor = document.createElement("a");
      anchor.className =
        "heading-anchor absolute -left-7 top-[0.2em] inline-flex size-5 items-center justify-center rounded text-white-40 opacity-0 transition hover:text-white-80 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white-30";
      anchor.setAttribute("href", `#${id}`);
      anchor.setAttribute("aria-label", m["toc.anchor_jump"]());
      // innerHTML 场景放不了组件：path 数据取自 lucide link-2（v1.70.0）。
      anchor.innerHTML =
        '<svg viewBox="0 0 24 24" class="size-4" fill="none" xmlns="http://www.w3.org/2000/svg"><path d="M9 17H7A5 5 0 0 1 7 7h2" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M15 7h2a5 5 0 1 1 0 10h-2" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><line x1="8" x2="16" y1="12" y2="12" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

      heading.insertBefore(anchor, heading.firstChild);
    }
  }

  /** 外链插图懒加载：译文长文含数十张原图，避免首屏一次性拉取。 */
  function lazyLoadImages(): void {
    if (!container) return;
    for (const img of container.querySelectorAll("img")) {
      img.loading = "lazy";
      img.decoding = "async";
    }
  }

  /** 正文表格包滚动容器：语义表格保持 display:table，横向溢出由容器承载。 */
  function wrapTables(): void {
    if (!container) return;
    for (const table of container.querySelectorAll("table")) {
      const parent = table.parentElement;
      if (parent?.classList.contains("md-table-wrapper")) continue;
      const wrapper = document.createElement("div");
      wrapper.className = "md-table-wrapper";
      wrapper.setAttribute("role", "region");
      wrapper.setAttribute("tabindex", "0");
      wrapper.setAttribute("aria-label", m["common.table_scroll_region"]());
      table.replaceWith(wrapper);
      wrapper.appendChild(table);
    }
  }

  /** GFM 任务列表 checkbox 补可访问名：读屏用户听到列表项文本而非裸控件。 */
  function enhanceTaskLists(): void {
    if (!container) return;
    for (const item of container.querySelectorAll("li.task-list-item")) {
      const checkbox = item.querySelector(":scope > input[type=checkbox]");
      if (!checkbox || checkbox.hasAttribute("aria-label")) continue;
      const text = (item.textContent ?? "").trim();
      if (text) checkbox.setAttribute("aria-label", text);
    }
  }

  /** 数据表行头化：tbody 每行首个 td 升为 th scope=row，读屏可按行头导航。 */
  function addRowHeaders(): void {
    if (!container) return;
    for (const row of container.querySelectorAll("table tbody tr")) {
      const first = row.querySelector(":scope > td");
      if (!first) continue;
      const th = document.createElement("th");
      th.setAttribute("scope", "row");
      th.className = first.className;
      th.replaceChildren(...first.childNodes);
      first.replaceWith(th);
    }
  }

  function scheduleEnsureHeadingAnchors(): void {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(() => {
      scheduled = false;
      ensureHeadingAnchors();
      wrapTables();
      addRowHeaders();
      enhanceTaskLists();
      lazyLoadImages();

      if (location.hash.length > 1) {
        const id = decodeURIComponent(location.hash.slice(1));
        const el = document.getElementById(id);
        el?.scrollIntoView({ block: "start" });
      }
    });
  }

  onMount(() => {
    scheduleEnsureHeadingAnchors();

    if (!container) return;

    observer = new MutationObserver(() => scheduleEnsureHeadingAnchors());
    observer.observe(container, { childList: true, subtree: true });
  });

  onDestroy(() => {
    observer?.disconnect();
    observer = null;
  });
</script>

<style lang="postcss">
  @reference "../../../routes/layout.css";

  /* markdown 表格滚动容器：语义表格保持 display:table，横向溢出由容器承载；
   * 包装 div 由脚本在渲染后插入，不进 Svelte 作用域 */
  .markdown-content :global(.md-table-wrapper) {
    @apply mb-4 overflow-x-auto rounded-glass-sm focus-visible:ring-2 focus-visible:ring-accent/60;
  }
</style>

<div
  bind:this={container}
  class={[
    "markdown-content mx-auto max-w-4xl pr-7 pl-7 leading-relaxed text-white-90",
    "[&_h1]:relative [&_h1]:mt-10 [&_h1]:mb-4 [&_h1]:scroll-mt-24 [&_h1]:text-[clamp(2rem,3vw,2.5rem)] [&_h1]:leading-tight [&_h1]:font-extrabold [&_h1]:text-white [&_h1]:drop-shadow-[0_2px_4px_rgba(0,0,0,0.5)]",
    "[&_h2]:relative [&_h2]:mt-8 [&_h2]:mb-3 [&_h2]:scroll-mt-24 [&_h2]:text-[clamp(1.5rem,2.4vw,1.9rem)] [&_h2]:leading-snug [&_h2]:font-bold [&_h2]:text-white [&_h2]:drop-shadow-[0_2px_4px_rgba(0,0,0,0.35)]",
    "[&_h3]:relative [&_h3]:mt-5 [&_h3]:mb-2 [&_h3]:scroll-mt-24 [&_h3]:text-2xl [&_h3]:font-bold [&_h3]:text-white",
    "[&_h4]:relative [&_h4]:mt-5 [&_h4]:mb-2 [&_h4]:scroll-mt-24 [&_h4]:text-xl [&_h4]:font-semibold [&_h4]:text-white",
    "[&_h5]:relative [&_h5]:mt-4 [&_h5]:mb-2 [&_h5]:scroll-mt-24 [&_h5]:text-lg [&_h5]:font-semibold [&_h5]:text-white",
    "[&_h6]:relative [&_h6]:mt-4 [&_h6]:mb-2 [&_h6]:scroll-mt-24 [&_h6]:text-base [&_h6]:font-semibold [&_h6]:text-white-90",
    "[&_p]:mb-4 [&_p]:leading-relaxed [&_p]:text-white-90",
    "[&_a]:text-sky-300 [&_a]:underline [&_a]:decoration-white-20 [&_a]:underline-offset-4 [&_a:hover]:text-sky-200",
    "[&_code]:rounded [&_code]:bg-white-10 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[0.9em]",
    "[&_pre]:mb-4 [&_pre]:overflow-auto [&_pre]:rounded-glass-sm [&_pre]:border [&_pre]:border-white-10 [&_pre]:bg-black-30 [&_pre]:p-4",
    "[&_pre_code]:bg-transparent [&_pre_code]:p-0",
    "[&_blockquote]:my-4 [&_blockquote]:border-l-4 [&_blockquote]:border-sky-300/50 [&_blockquote]:pl-4 [&_blockquote]:text-white-80 [&_blockquote]:italic",
    "[&_ol]:mb-4 [&_ol]:pl-6 [&_ul]:mb-4 [&_ul]:pl-6",
    "[&_li]:mb-2 [&_li]:text-white-90",
    "[&_table]:w-full [&_table]:border-collapse [&_table]:rounded-glass-sm [&_table]:bg-white-5",
    "[&_th]:border [&_th]:border-white-10 [&_th]:bg-sky-300/20 [&_th]:px-3 [&_th]:py-3 [&_th]:text-left [&_th]:font-bold [&_th]:text-white",
    "[&_td]:border [&_td]:border-white-10 [&_td]:px-3 [&_td]:py-3 [&_td]:text-left",
    "[&_tbody_th]:bg-transparent [&_tbody_th]:text-left [&_tbody_th]:font-normal",
    "[&_.katex]:text-[1.1em]",
    "[&_.katex-display]:overflow-x-auto [&_.katex-display]:overflow-y-hidden [&_.katex-display]:py-4",
    "[&_.info]:my-4 [&_.info]:rounded [&_.info]:border-l-4 [&_.info]:border-sky-300 [&_.info]:bg-white-5 [&_.info]:p-4",
    "[&_.warning]:my-4 [&_.warning]:rounded [&_.warning]:border-l-4 [&_.warning]:border-orange-400 [&_.warning]:bg-white-5 [&_.warning]:p-4",
    "[&_.tip]:my-4 [&_.tip]:rounded [&_.tip]:border-l-4 [&_.tip]:border-emerald-400 [&_.tip]:bg-white-5 [&_.tip]:p-4",
    "[&_h1:hover_.heading-anchor]:opacity-100 [&_h2:hover_.heading-anchor]:opacity-100 [&_h3:hover_.heading-anchor]:opacity-100 [&_h4:hover_.heading-anchor]:opacity-100 [&_h5:hover_.heading-anchor]:opacity-100 [&_h6:hover_.heading-anchor]:opacity-100",
    className,
  ]
    .filter(Boolean)
    .join(" ")}
>
  {@render children()}
</div>
