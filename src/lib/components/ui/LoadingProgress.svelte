<script lang="ts">
  import { m } from "#lib/paraglide/messages.js";

  interface Props {
    /** 进度 0-100（确定模式）。不确定模式时无需传此值 */
    progress?: number;
    /** 当前步骤文字 */
    message: string;
    /** 可选详情，如 "1.2MB / 2.1MB" */
    detail?: string;
    /** 标题 */
    title?: string;
    /** 变体 */
    variant?: "determinate" | "indeterminate" | "compact";
    /** 是否显示百分比徽章 */
    showPercentage?: boolean;
    /** 自定义类名 */
    class?: string;
  }

  let {
    progress = 0,
    message,
    detail,
    title = m["common.loading_data"](),
    variant = "determinate",
    showPercentage = true,
    class: className = "",
  }: Props = $props();

  let isIndeterminate = $derived(variant === "indeterminate" || progress < 0);
  let displayPercent = $derived(
    isIndeterminate ? 0 : Math.min(100, Math.max(0, Math.round(progress)))
  );
  let ariaValueText = $derived(
    isIndeterminate ? (detail ? `${message} ${detail}` : message) : undefined
  );
</script>

<style>
  .shimmer-bar {
    background: linear-gradient(
      90deg,
      var(--color-success) 0%,
      var(--color-accent) 50%,
      var(--color-success) 100%
    );
    background-size: 200% 100%;
    animation: shimmer 2s ease-in-out infinite;
  }

  @keyframes shimmer {
    0% {
      background-position: 200% 0;
    }
    100% {
      background-position: -200% 0;
    }
  }
</style>

{#if variant === "compact"}
  <div class="flex items-center gap-3 {className}">
    <div
      class="h-2 flex-1 overflow-hidden rounded-glass-sm bg-white-10"
      role="progressbar"
      aria-label={message}
      aria-valuemin="0"
      aria-valuemax="100"
      aria-valuenow={isIndeterminate ? undefined : displayPercent}
      aria-valuetext={ariaValueText}
    >
      <div
        class="h-full rounded-glass-sm {isIndeterminate ? 'shimmer-bar' : 'progress-fill'}"
        style="width:{isIndeterminate ? 100 : displayPercent}%"
      ></div>
    </div>
    <span class="text-[0.85rem] text-white-70">{message}</span>
    {#if detail}
      <span class="text-[0.8rem] text-white-50">{detail}</span>
    {/if}
  </div>
{:else}
  <div class="rounded-glass-md border-white-10 bg-black-20 p-8 {className}">
    <div class="mb-6 flex items-center justify-between">
      <h3 class="m-0 text-[1.5rem] text-white">{title}</h3>
      {#if showPercentage && !isIndeterminate}
        <div class="rounded-glass-xl bg-accent/20 px-4 py-2 text-[1.2rem] font-bold text-accent">
          {displayPercent}%
        </div>
      {/if}
    </div>

    <div
      class="progress-track mb-6 h-3"
      role="progressbar"
      aria-label={message}
      aria-valuemin="0"
      aria-valuemax="100"
      aria-valuenow={isIndeterminate ? undefined : displayPercent}
      aria-valuetext={ariaValueText}
    >
      {#if isIndeterminate}
        <div class="shimmer-bar h-full w-full rounded-glass-sm"></div>
      {:else}
        <div class="progress-fill" style="width:{displayPercent}%"></div>
      {/if}
    </div>

    <div class="flex flex-col gap-2">
      <span class="text-[0.9rem] text-white-60">{m["progress.current_step"]()}:</span>
      <span class="font-medium text-white">{message}</span>
      {#if detail}
        <span class="text-[0.85rem] text-white-50">{detail}</span>
      {/if}
    </div>
  </div>
{/if}
