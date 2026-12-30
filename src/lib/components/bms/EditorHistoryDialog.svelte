<script lang="ts">
  import History from "@lucide/svelte/icons/history";
  import X from "@lucide/svelte/icons/x";
  import { onMount } from "svelte";

  import { btnIcon } from "#lib/constants/ui-classes.js";
  import type { HistoryEntryView } from "#lib/data/table-model-history.svelte.js";
  import { m } from "#lib/paraglide/messages.js";

  /**
   * 更改记录列表弹层（原生 <dialog> showModal 承载）：完整时间线为基线 →
   * 已应用操作（最后一步即当前态，高亮且不可点）→ 可重做操作（灰显可点）。
   * 点操作行恢复到“该操作完成后”的状态；基线行恢复真实基线内容（历史里的
   * 已应用步骤全部转入可重做区，不依赖撤销栈底），跳转后由调用方关闭。
   * 保存期间禁用所有恢复按钮，仍可浏览与关闭。列表行只读展示操作名与时刻，
   * 不嵌旧值新值。
   */
  interface Props {
    open: boolean;
    /** 已应用操作（时间正序，最后一项对应当前态）。 */
    undo: readonly HistoryEntryView[];
    /** 可重做操作（未来正序，首个为下一次重做）。 */
    redo: readonly HistoryEntryView[];
    /** 历史内容是否偏离基线（不含暂存勾选等界面状态）。 */
    dirty: boolean;
    /** 是否已有基线快照（未就绪或新建前可能没有）。 */
    hasBaseline: boolean;
    /** 保存中冻结恢复操作（与模型 historyAction 的保存闸门一致）。 */
    saving: boolean;
    onClose: () => void;
    /** 跳到完成 applied 个已应用操作的状态（基线行走 onRestoreBaseline）。 */
    onJump: (applied: number) => void;
    onRestoreBaseline: () => void;
  }

  let { open, undo, redo, dirty, hasBaseline, saving, onClose, onJump, onRestoreBaseline }: Props =
    $props();

  let dialogEl = $state<HTMLDialogElement | undefined>(undefined);
  let closedBySupported = true;

  const isEmpty = $derived(undo.length === 0 && redo.length === 0 && !dirty);
  /** 当前态是已应用末步或基线；栈空但有草稿内容时单独一行当前标记。 */
  const baselineCurrent = $derived(undo.length === 0 && !dirty);
  const baselineClickable = $derived(hasBaseline && !baselineCurrent);
  const showCurrentMarker = $derived(undo.length === 0 && dirty);

  const rowClass =
    "flex w-full items-center gap-2 rounded-glass-sm px-2 py-1.5 text-left text-[0.9rem] text-white-80 transition-colors duration-150 hover:bg-white-10 hover:text-white focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:outline-none disabled:opacity-50";
  const currentClass =
    "flex w-full items-center gap-2 rounded-glass-sm bg-white-10 px-2 py-1.5 text-left text-[0.9rem] text-white";
  const redoClass =
    "flex w-full items-center gap-2 rounded-glass-sm px-2 py-1.5 text-left text-[0.9rem] text-white-50 transition-colors duration-150 hover:bg-white-10 hover:text-white-75 focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:outline-none disabled:opacity-50";
  const badgeClass =
    "ml-auto shrink-0 rounded-glass-sm border border-white-15 px-1.5 py-0.5 text-[0.75rem] text-white-50";
  const timeClass = "shrink-0 text-[0.78rem] text-white-40 tabular-nums";

  function formatTime(at: number): string {
    return new Date(at).toLocaleTimeString();
  }

  function handleBaseline(): void {
    if (!baselineClickable || saving) return;
    onRestoreBaseline();
  }

  onMount(() => {
    closedBySupported = "closedBy" in HTMLDialogElement.prototype;
    dialogEl?.setAttribute("closedby", "any");
  });

  $effect(() => {
    const el = dialogEl;
    if (el === undefined) return;
    if (open && !el.open) {
      el.showModal();
      el.querySelector<HTMLButtonElement>("[data-close]")?.focus();
    } else if (!open && el.open) {
      el.close();
    }
  });

  /** Esc 与 closedby 外点关闭先发 cancel：拦下交状态层收口，保持单一开关源。 */
  function handleCancel(event: Event): void {
    event.preventDefault();
    onClose();
  }

  /** closedby 缺席浏览器的外点关闭：pointerdown 目标是 dialog 本体且在内容矩形外。 */
  function handleWindowPointerDown(event: PointerEvent): void {
    if (closedBySupported || !open) return;
    const el = dialogEl;
    if (el === undefined || event.target !== el) return;
    const rect = el.getBoundingClientRect();
    const inside =
      rect.left <= event.clientX &&
      event.clientX <= rect.left + rect.width &&
      rect.top <= event.clientY &&
      event.clientY <= rect.top + rect.height;
    if (!inside) onClose();
  }
</script>

<style lang="postcss">
  @reference "../../../routes/layout.css";

  /* 样式壳，开关行为在组件：top layer、背景 inert、焦点圈闭由原生 dialog 承担 */
  .editor-history-dialog {
    @apply m-auto max-h-[min(70dvh,36rem)] w-[min(32rem,calc(100vw-2rem))] rounded-glass-lg bg-glass p-4 backdrop-blur;
  }

  .editor-history-dialog::backdrop {
    backdrop-filter: blur(4px);
    overflow: hidden;
    overscroll-behavior: contain;
  }

  .editor-history-dialog:modal {
    overscroll-behavior: contain;
  }
</style>

<svelte:window onpointerdown={handleWindowPointerDown} />

<dialog
  bind:this={dialogEl}
  class="editor-history-dialog glass-shadow-float"
  aria-labelledby="editor-history-title"
  oncancel={handleCancel}
>
  <div class="flex items-center gap-2">
    <History class="size-4 shrink-0 text-white-70" aria-hidden="true" />
    <h2 id="editor-history-title" class="m-0 flex-1 text-[1rem] font-semibold text-white-90">
      {m["editor.history.title"]()}
    </h2>
    <button
      class={btnIcon}
      type="button"
      data-close
      aria-label={m["common.close"]()}
      title={m["common.close"]()}
      onclick={onClose}
    >
      <X class="size-4" aria-hidden="true" />
    </button>
  </div>
  <div class="mt-3 max-h-[min(60dvh,30rem)] overflow-y-auto pr-1">
    {#if isEmpty}
      <p class="m-0 py-6 text-center text-[0.9rem] text-white-50">
        {m["editor.history.empty"]()}
      </p>
    {:else}
      <ul class="m-0 flex list-none flex-col gap-1 p-0">
        {#if hasBaseline}
          <li>
            {#if baselineCurrent}
              <div class={currentClass} aria-current="true">
                <span class="min-w-0 flex-1 break-words">{m["editor.history.baseline"]()}</span>
                <span class={badgeClass}>{m["editor.history.current"]()}</span>
              </div>
            {:else}
              <button class={rowClass} type="button" disabled={saving} onclick={handleBaseline}>
                <span class="min-w-0 flex-1 break-words">{m["editor.history.baseline"]()}</span>
              </button>
            {/if}
          </li>
        {/if}
        {#if showCurrentMarker}
          <li>
            <div class={currentClass} aria-current="true">
              <span class="min-w-0 flex-1 break-words">{m["editor.history.current"]()}</span>
            </div>
          </li>
        {/if}
        {#each undo as entry, index (index)}
          <li>
            {#if index === undo.length - 1}
              <div class={currentClass} aria-current="true">
                <span class="min-w-0 flex-1 break-words">{entry.label}</span>
                <span class={timeClass}>{formatTime(entry.at)}</span>
                <span class={badgeClass}>{m["editor.history.current"]()}</span>
              </div>
            {:else}
              <button
                class={rowClass}
                type="button"
                disabled={saving}
                onclick={() => onJump(index + 1)}
              >
                <span class="min-w-0 flex-1 break-words">{entry.label}</span>
                <span class={timeClass}>{formatTime(entry.at)}</span>
              </button>
            {/if}
          </li>
        {/each}
        {#each redo as entry, index (index)}
          <li>
            <button
              class={redoClass}
              type="button"
              disabled={saving}
              onclick={() => onJump(undo.length + index + 1)}
            >
              <span class="min-w-0 flex-1 break-words">{entry.label}</span>
              <span class={timeClass}>{formatTime(entry.at)}</span>
              <span class={badgeClass}>{m["editor.history.redo_state"]()}</span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
  </div>
</dialog>
