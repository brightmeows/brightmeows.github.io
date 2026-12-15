<script lang="ts">
  /**
   * 品牌图标：单色渲染 Simple Icons（CC0）的官方品牌 path（viewBox
   * 24x24，fill currentColor，颜色随宿主文字色）。与 lucide 的分工：
   * 仅承载社交品牌标识这类 stroke 线性画法覆盖不了的品牌资产，UI 动作
   * 图标仍一律 lucide 组件（check:icons 口径）。path 数据来自
   * social.ts，本组件不自持品牌数据。
   */
  let { path, class: className = "" }: { path: string; class?: string } = $props();
</script>

<svg
  class={className}
  viewBox="0 0 24 24"
  xmlns="http://www.w3.org/2000/svg"
  fill="currentColor"
  aria-hidden="true"
>
  <path d={path} />
</svg>
