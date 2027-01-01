<script lang="ts">
  import ChevronUp from "@lucide/svelte/icons/chevron-up";
  import ListChecks from "@lucide/svelte/icons/list-checks";
  import Plus from "@lucide/svelte/icons/plus";
  import Trash2 from "@lucide/svelte/icons/trash-2";
  import X from "@lucide/svelte/icons/x";

  import { btnChip, btnDanger, btnGhost } from "#lib/constants/ui-classes.js";
  import { m } from "#lib/paraglide/messages.js";

  /**
   * 编辑态暂存胶囊：底部居中单行胶囊，点开后在胶囊上方弹出分组动作面板。
   * 面板按等级、段位、删除/清空分组；点选目标即执行，不再保留“先选目标再点应用”
   * 的两步操作。面板打开时外点或 Esc 收起；动作执行后自动收起。
   * 渲染在玻璃卡外：卡片的 backdrop-filter 会劫持 fixed 后代的包含块。
   */
  interface StagedCourseTarget {
    key: string;
    label: string;
    groupIndex: number;
    courseIndex: number;
  }

  interface Props {
    count: number;
    levels: string[];
    courseTargets: StagedCourseTarget[];
    disabled: boolean;
    onAssignLevel: (level: string) => void;
    onAddToCourse: (targetKey: string) => void;
    onDelete: () => void;
    onClear: () => void;
  }

  let {
    count,
    levels,
    courseTargets,
    disabled,
    onAssignLevel,
    onAddToCourse,
    onDelete,
    onClear,
  }: Props = $props();

  let panelOpen = $state(false);
  let rootEl = $state<HTMLElement | undefined>(undefined);
  let triggerEl = $state<HTMLButtonElement | undefined>(undefined);

  function closePanel(restoreFocus = false): void {
    panelOpen = false;
    if (restoreFocus) triggerEl?.focus();
  }

  function handleWindowPointerDown(event: PointerEvent): void {
    if (!panelOpen) return;
    if (rootEl instanceof HTMLElement && rootEl.contains(event.target as Node)) return;
    closePanel();
  }

  function handleWindowKeydown(event: KeyboardEvent): void {
    if (!panelOpen || event.key !== "Escape") return;
    event.preventDefault();
    closePanel(true);
  }

  function pickLevel(level: string): void {
    closePanel();
    onAssignLevel(level);
  }

  function pickCourse(targetKey: string): void {
    closePanel();
    onAddToCourse(targetKey);
  }

  function deleteSelected(): void {
    closePanel();
    onDelete();
  }

  function clearSelection(): void {
    closePanel();
    onClear();
  }
</script>

<svelte:window onpointerdown={handleWindowPointerDown} onkeydown={handleWindowKeydown} />

<div
  class="fixed bottom-4 left-1/2 z-999 w-max max-w-[calc(100vw-2rem)] -translate-x-1/2 max-sm:bottom-24"
>
  <div class="relative flex flex-col items-center" bind:this={rootEl}>
    {#if panelOpen}
      <div
        id="staged-actions-panel"
        class="glass-shadow-float absolute bottom-full left-1/2 z-10 mb-2 max-h-[60dvh] w-[22rem] max-w-[calc(100vw-1rem)] -translate-x-1/2 overflow-y-auto rounded-glass-lg bg-glass p-2 backdrop-blur"
        role="group"
        aria-label={m["editor.entries.batch_actions"]()}
      >
        <div class="p-1">
          <p class="mb-2 px-1 text-[0.8rem] text-white-50">
            {m["editor.entries.batch_choose"]()}
          </p>
          <div class="flex flex-wrap gap-1.5">
            {#each levels as level (level)}
              <button class={btnChip} type="button" {disabled} onclick={() => pickLevel(level)}>
                {level}
              </button>
            {/each}
            <button class={btnChip} type="button" {disabled} onclick={() => pickLevel("")}>
              {m["editor.entries.batch_clear"]()}
            </button>
          </div>
        </div>

        {#if courseTargets.length > 0}
          <div class="mt-2 border-t border-white-15 p-1 pt-2">
            <p class="mb-2 px-1 text-[0.8rem] text-white-50">
              {m["editor.entry.course_add_title"]()}
            </p>
            <div class="flex flex-col gap-1">
              {#each courseTargets as target (target.key)}
                <button
                  class="{btnGhost} w-full justify-start"
                  type="button"
                  {disabled}
                  onclick={() => pickCourse(target.key)}
                >
                  <Plus class="size-4 shrink-0" aria-hidden="true" />
                  <span class="min-w-0 truncate">{target.label}</span>
                </button>
              {/each}
            </div>
          </div>
        {/if}

        <div class="mt-2 flex flex-wrap gap-2 border-t border-white-15 p-1 pt-2">
          <button class={btnDanger} type="button" {disabled} onclick={deleteSelected}>
            <Trash2 class="size-4 shrink-0" aria-hidden="true" />
            {m["editor.entries.batch_delete"]()}
          </button>
          <button class={btnGhost} type="button" {disabled} onclick={clearSelection}>
            <X class="size-4 shrink-0" aria-hidden="true" />
            {m["editor.entries.clear_selection"]()}
          </button>
        </div>
      </div>
    {/if}

    <button
      bind:this={triggerEl}
      class="glass-shadow-float flex cursor-pointer items-center gap-2 rounded-full bg-glass px-4 py-2.5 backdrop-blur focus-visible:ring-2 focus-visible:ring-accent/40 focus-visible:outline-none"
      type="button"
      aria-expanded={panelOpen}
      aria-controls="staged-actions-panel"
      onclick={() => (panelOpen = !panelOpen)}
    >
      <ListChecks class="size-4 shrink-0 text-accent-light" aria-hidden="true" />
      <span class="font-semibold whitespace-nowrap text-white">
        {m["editor.entries.selected"]({ count })}
      </span>
      <span class="text-[0.85rem] whitespace-nowrap text-white-70">
        {m["editor.entries.batch_actions"]()}
      </span>
      <ChevronUp
        class="size-4 shrink-0 text-white-60 transition-transform duration-150 {panelOpen
          ? 'rotate-180'
          : ''}"
        aria-hidden="true"
      />
    </button>
  </div>
</div>
