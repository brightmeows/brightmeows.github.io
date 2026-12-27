<script lang="ts">
  import type { MirrorTableItem } from "@brightmeows/mirror/types";
  import { fly } from "svelte/transition";

  import Checkbox from "#lib/components/ui/Checkbox.svelte";
  import { jsonPreview } from "#lib/components/ui/JsonPreview.svelte";
  import { btnGradientBlue, btnGradientOrange } from "#lib/constants/ui-classes.js";
  import { m } from "#lib/paraglide/messages.js";
  import type { JsonPreviewHandle } from "#lib/types/ui.js";
  import { formatJsonPreview } from "#lib/utils/infra/json.js";
  import { clipboardFieldFeedback } from "#lib/utils/ui/clipboard.svelte.js";
  import { panelFly } from "#lib/utils/ui/transitions.js";

  interface Props {
    tables?: MirrorTableItem[];
    selectedMap?: Record<string, boolean>;
    mirrorPreview?: JsonPreviewHandle | undefined;
    /** 显示顺序 URL 列表，用于 JSON 输出排序 */
    displayOrderUrls?: string[];
  }

  let {
    tables = [],
    selectedMap = $bindable({}),
    mirrorPreview,
    displayOrderUrls = [],
  }: Props = $props();

  let totalCount = $derived(tables.length);
  // 点击直拷的反馈：两个按钮各占一个字段，拷完短暂换成“已复制！”徽章
  const cb = clipboardFieldFeedback();
  let selectedCount = $derived(Object.values(selectedMap).filter(Boolean).length);
  let allSelected = $derived(selectedCount === totalCount && totalCount > 0);
  let someSelected = $derived(selectedCount > 0 && selectedCount < totalCount);

  function handleSelectAll(checked: boolean): void {
    const next: Record<string, boolean> = {};
    for (const t of tables) {
      next[t.url] = checked;
    }
    selectedMap = next;
  }

  /** 按 displayOrderUrls 排序的选中镜像 URL 列表 */
  let selectedMirrorArray = $derived(
    Object.entries(selectedMap)
      .filter(([, v]) => !!v)
      .map(([url]) => url)
      .sort((a, b) => {
        const idxA = displayOrderUrls.indexOf(a);
        const idxB = displayOrderUrls.indexOf(b);
        // 均在 displayOrderUrls 中 → 按展示顺序
        if (idxA !== -1 && idxB !== -1) return idxA - idxB;
        // 一个在展示列表中 → 优先
        if (idxA !== -1) return -1;
        if (idxB !== -1) return 1;
        // 均不在 → 保持原顺序
        return 0;
      })
      .map((url) => new URL(url, window.location.origin).toString())
  );

  let urlToOrigin = $derived.by(() => {
    const urlMap: Record<string, string> = {};
    for (const t of tables) {
      if (!t.url) continue;
      const mirrorAbs = new URL(t.url, window.location.origin).toString();
      const rawOri = String(t.url_from ?? "").trim();
      const oriAbs = rawOri.length > 0 ? new URL(rawOri, window.location.origin).toString() : "";
      urlMap[mirrorAbs] = oriAbs;
    }
    return urlMap;
  });

  let selectedOriginArray = $derived(
    selectedMirrorArray.map((u) => urlToOrigin[u] ?? "").filter((v) => v.length > 0)
  );
</script>

{#if selectedCount > 0}
  <div
    class="fixed bottom-4 left-1/2 z-999 max-w-[calc(100vw-2rem)] translate-x-[-50%] overflow-x-auto"
    in:fly={panelFly().in}
    out:fly={panelFly().out}
  >
    <div
      class="glass-shadow-float flex w-max flex-nowrap items-center gap-4 rounded-glass-md bg-glass p-3 px-4 backdrop-blur"
    >
      <Checkbox
        ariaLabel={m["common.select_all_aria"]()}
        checked={allSelected}
        indeterminate={someSelected}
        onchange={(v: boolean) => handleSelectAll(v)}
      />
      <div class="font-semibold whitespace-nowrap text-white">
        {m["common.selected_count"]({ selected: selectedCount, total: totalCount })}
      </div>
      <div class="flex flex-nowrap items-center gap-3">
        {#if cb.copiedField === "mirror"}
          <span class="badge-copied">{m["common.copied_bang"]()}</span>
        {:else if cb.failedField === "mirror"}
          <span class="text-error">{m["common.copy_failed"]()}</span>
        {:else}
          <button
            class={btnGradientBlue}
            type="button"
            onclick={() => void cb.copy("mirror", formatJsonPreview(selectedMirrorArray))}
            {@attach jsonPreview({
              preview: mirrorPreview,
              trigger: "hover",
              options: {
                value: selectedMirrorArray,
                label: m["selected.mirror_json"](),
                maxHeightRem: 12,
              },
            })}
          >
            {m["selected.mirror_json"]()}
          </button>
        {/if}
        {#if cb.copiedField === "origin"}
          <span class="badge-copied">{m["common.copied_bang"]()}</span>
        {:else if cb.failedField === "origin"}
          <span class="text-error">{m["common.copy_failed"]()}</span>
        {:else}
          <button
            class={btnGradientOrange}
            type="button"
            onclick={() => void cb.copy("origin", formatJsonPreview(selectedOriginArray))}
            {@attach jsonPreview({
              preview: mirrorPreview,
              trigger: "hover",
              options: {
                value: selectedOriginArray,
                label: m["selected.origin_json"](),
                maxHeightRem: 12,
              },
            })}
          >
            {m["selected.origin_json"]()}
          </button>
        {/if}
      </div>
    </div>
  </div>
{/if}
