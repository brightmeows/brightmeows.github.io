<script lang="ts">
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import Eye from "@lucide/svelte/icons/eye";
  import Pencil from "@lucide/svelte/icons/pencil";
  import Redo2 from "@lucide/svelte/icons/redo-2";
  import RotateCcw from "@lucide/svelte/icons/rotate-ccw";
  import Save from "@lucide/svelte/icons/save";
  import SlidersHorizontal from "@lucide/svelte/icons/sliders-horizontal";
  import Undo2 from "@lucide/svelte/icons/undo-2";
  import type { Snippet } from "svelte";
  import { onMount, untrack } from "svelte";
  import { fly } from "svelte/transition";

  import ToggleButton from "#lib/components/ui/ToggleButton.svelte";
  import { btnGhostMd, btnPrimary } from "#lib/constants/ui-classes.js";
  import {
    applyDockScroll,
    createDockScrollState,
    markDockMenuOpened,
    parseDockHintState,
    planDockHintOnEdit,
    toggleDockExpansion,
    type DockExpansion,
    type DockHintKind,
    type DockMode,
  } from "#lib/controllers/table-dock.js";
  import type { TableModel } from "#lib/data/table-page-model.svelte.js";
  import { m } from "#lib/paraglide/messages.js";
  /**
   * 右下角 dock：难度表页主要面向难度表使用者，导出、格式参考、另存/创建副本与
   * 导入等开发者相关功能统一收在这里。模式主按钮（编辑此表/本地编辑/预览）在
   * 页面 hero 动作行，只对有写资格的表渲染；无写资格的表纯只读，hero 与面板都
   * 不渲染主按钮，也没有副本入口。dock 收起态不常驻主按钮——查看态收起只剩
   * “菜单”按钮，编辑态收起是只读“编辑中”胶囊、dirty 时的保存按钮与“菜单”按钮；
   * 展开面板对可编辑查看态同样显示主按钮（操作聚合）并收表操作（静态标题下直接
   * 展示导出下载、格式参考与副本入口，副本排末尾不折叠）、导入全三 tab（折叠段）。
   * 保存常驻菜单外，状态胶囊只读，菜单按钮负责展开；面板
   * 展开时按下面板外任意处即收起（外点收起），不干扰滚动状态机。
   * 右下角另有回到顶部浮动件（BackToTopButton，z 低于本 dock）：本 dock 展开时
   * 面板盖住它是刻意的避让设计；收起态下它抬高在本 dock 上方。
   * 收展由 controllers/table-dock 状态机驱动（两态默认收起，不再自动展开；
   * 模式切换重置初值；下滑累积自动收起，上滑不展开面板——收起态
   * 上滑累积到阈值让菜单按钮摇一下提示存在，带 NUDGE_COOLDOWN_MS 冷却；
   * 模式切换后每会话首次进入编辑态时在菜单按钮播放一次大范围扩散光环与气泡，
   * 打开过菜单后本会话不再播完整提示，未打开时后续进入只播轻量短脉冲；
   * 键盘焦点在 dock 内冻结，busy 与待恢复草稿豁免滚动收起；距页底不强制展开）。
   * notice 已迁出到页面顶部 toast，待恢复草稿已迁出到 hero 下方横幅。
   * 编辑态仅额外动态加载导入器渲染进导入段。
   */
  import { panelFly } from "#lib/utils/ui/transitions.js";

  /**
   * 难度表页底部操作 dock：
   * - 常驻右下角：查看态收起只剩“菜单”按钮（SlidersHorizontal 图标加
   *   文字；信号色点挂在按钮上），编辑态收起是只读“编辑中”胶囊（色点
   *   加短词：黄=未保存、
   *   橙=警告、红=错误、绿=完成、浅蓝=待恢复草稿，悬停 title 保留完整
   *   notice 文本）、dirty 时的保存按钮与“菜单”按钮。展开态是 340px
   *   玻璃面板（窄屏回退全宽），面板头为模式状态标识，下方纵排承载
   *   预览、保存、放弃与自动保存时刻；可编辑的
   *   查看态在主按钮下内联进入编辑说明，纯只读查看态不渲染主按钮；表操作
   *   以静态标题直接展示（副本/另存入口排末尾），导入区收进折叠段（默认收起，
   *   空表自动展开一次，手动收起后本会话不再自动），导入段展开时面板加宽
   *   到 480px；管理员对他人共享表的删除槽在菜单底部；
   * - 保存常驻收起态与面板内，不埋进菜单；状态胶囊只读，菜单按钮负责
   *   展开；
   * - 收展由 controllers/table-dock 的状态机驱动：两态初值都收起、模式切换重置；
   *   下滑累积自动收起（阈值同顶栏，busy 与待恢复草稿豁免）；
   *   上滑不展开面板，收起态上滑累积到阈值摇一下菜单按钮（冷却节流）；
   *   键盘焦点冻结；不再在页底强制展开，避免面板遮住行内操作；
   * - 状态与操作自标题区迁入（2026-11），标题区只留身份信息与分区导航。
   *   2026-11 收起态拆分：查看态主操作一步直达编辑，不再经由“查看中”
   *   胶囊两跳，“查看中”只在展开面板头保留。
   */
  interface Props {
    /** 页面共享的内存模型门面（busy、dirty、notice、草稿与保存操作）。 */
    model: TableModel;
    /** 当前模式；变化时 dock 重置为该模式的默认收展态。 */
    mode: DockMode;
    /** 创建态（共享表首次保存前）：无“查看模式”按钮。 */
    createMode: boolean;
    /** 查看态是否渲染主按钮；无写资格的表纯只读，不渲染主按钮与进入编辑说明。 */
    showPrimary: boolean;
    /** “编辑此表”按钮下方的内联说明文案。 */
    editHint: string;
    /** 表操作段内容（导出、格式参考、可编辑表的副本入口）；缺省隐藏该段。 */
    tableActions?: Snippet | undefined;
    /** 导入折叠段内容（编辑态动态加载后传入）；缺省隐藏该段。 */
    importSection?: Snippet | undefined;
    /** 菜单里的管理员操作槽（他人共享表的删除）；缺省隐藏。 */
    adminActions?: Snippet | undefined;
    /** 模式切换回调：页面实现切换后的滚回页首。 */
    onSetMode: (next: DockMode) => void;
    /** 查看态主按钮文案、禁用态与回调（编辑此表或本地编辑；仅 showPrimary 时渲染）。 */
    primaryLabel: string;
    primaryDisabled: boolean;
    primaryTitle?: string | undefined;
    onPrimary: () => void;
  }

  let {
    model,
    mode,
    createMode,
    showPrimary,
    editHint,
    tableActions = undefined,
    importSection = undefined,
    adminActions = undefined,
    onSetMode,
    primaryLabel,
    primaryDisabled,
    primaryTitle = undefined,
    onPrimary,
  }: Props = $props();

  /** 本会话引导提示状态在 sessionStorage 的存储键。 */
  const DOCK_HINT_STORAGE_KEY = "bms.table.dock.hint";

  let editing = $derived(mode === "edit");

  /** 面板头与编辑态收起胶囊共用的模式状态词。 */
  let stateWord = $derived(
    editing ? m["editor.dock.state_editing"]() : m["editor.dock.state_viewing"]()
  );

  // ---- 收展状态：滚动累积无需触发渲染，放普通变量；expansion 单独响应式 ----
  // svelte-ignore state_referenced_locally —— 初值取挂载时的模式；模式变化由下方 effect 重置
  let scrollState = createDockScrollState();
  let expansion = $state<DockExpansion>(scrollState.expansion);
  let keyboardFocus = $state(false);
  let lastScrollY = 0;
  /** 收起态上滑提示的冷却计时：冷却期内不累积也不触发。 */
  // -Infinity：performance.now() 自页面 timeOrigin 起算，初值 0 会让加载后
  // 头两秒 now - 0 < 冷却恒真，吞掉第一次提示
  let lastNudgeAt = -Infinity;
  /** 提示冷却时长；覆盖动画时长，连续滚动至多以该频率摇动一次。 */
  const NUDGE_COOLDOWN_MS = 2000;
  /** 菜单按钮摇动动画的播放开关：nudge 计数变化置位，animationend 复位。 */
  let nudging = $state(false);
  /** 引导提示档位：full 播放扩散光环与气泡，pulse 只播放轻量短脉冲。 */
  let hintKind = $state<DockHintKind>("none");
  /** 触发提示时表是否为空（用于空表强调导入文案）；取进入编辑瞬间的快照。 */
  let hintEmpty = $state(false);
  let hintTimer: number | null = null;
  /** 上一次观察到的模式，用于识别进入编辑态的边沿；普通变量避免重入响应式循环。 */
  let lastHintMode: DockMode | null = null;
  /** 展开面板根元素：外点收起用它判断按下目标是否在面板内。 */
  // svelte-ignore non_reactive_update —— bind:this 的元素引用无需触发渲染，事件回调实时读取
  let panelRoot: HTMLElement | null = null;

  // ---- 折叠段：导入 ----
  let importOpen = $state(false);
  /** 用户手动收起导入段后，本会话不再自动展开。 */
  let importDismissed = $state(false);

  // 模式变化重置初值（挂载时同样执行一次，与初始化等价）
  $effect(() => {
    void mode;
    scrollState = createDockScrollState();
    expansion = scrollState.expansion;
    importOpen = false;
    importDismissed = false;
  });

  // 空表（新建/未导入）自动展开导入段一次，引导第一步操作
  $effect(() => {
    if (mode !== "edit" || importDismissed) return;
    if (model.dataLoadState === "loaded" && model.entries.length === 0) importOpen = true;
  });

  function toggleImport(): void {
    importOpen = !importOpen;
    if (!importOpen) importDismissed = true;
  }

  function readHintState(): ReturnType<typeof parseDockHintState> {
    try {
      return parseDockHintState(
        typeof sessionStorage === "undefined" ? null : sessionStorage.getItem(DOCK_HINT_STORAGE_KEY)
      );
    } catch {
      return parseDockHintState(null);
    }
  }

  function writeHintState(next: ReturnType<typeof parseDockHintState>): void {
    try {
      sessionStorage.setItem(DOCK_HINT_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // 隐私模式下 sessionStorage 不可用时仅本页提示；刷新后按新会话处理。
    }
  }

  function clearHint(): void {
    if (hintTimer !== null) {
      window.clearTimeout(hintTimer);
      hintTimer = null;
    }
    hintKind = "none";
  }

  function showHint(kind: DockHintKind): void {
    if (kind === "none") return;
    clearHint();
    hintKind = kind;
    hintTimer = window.setTimeout(
      () => {
        hintTimer = null;
        hintKind = "none";
      },
      kind === "full" ? 3800 : 1500
    );
  }

  // 进入编辑态的边沿触发一次提示：首次完整、未开菜单时后续只短脉冲、开过菜单不提示。
  $effect(() => {
    if (mode === "edit") {
      if (lastHintMode === "edit") {
        lastHintMode = mode;
        return;
      }
      lastHintMode = mode;
      const plan = planDockHintOnEdit(readHintState());
      writeHintState(plan.next);
      if (plan.kind === "none") return;
      hintEmpty = untrack(() => model.dataLoadState === "loaded" && model.entries.length === 0);
      showHint(plan.kind);
      return;
    }
    lastHintMode = mode;
    clearHint();
  });

  function scrollGuards() {
    return {
      busy: model.busy,
      draftPending: model.pendingDraft !== null,
      // 提示冷却自上次触发起算；冷却期内收起态上滑不累积也不触发。
      nudgeBlocked: performance.now() - lastNudgeAt < NUDGE_COOLDOWN_MS,
      keyboardFocus,
    };
  }

  function handleScroll(): void {
    const current = window.scrollY;
    const delta = current - lastScrollY;
    lastScrollY = current;
    const previousNudge = scrollState.nudge;
    scrollState = applyDockScroll(scrollState, delta, scrollGuards());
    if (scrollState.nudge !== previousNudge) {
      lastNudgeAt = performance.now();
      nudging = true;
    }
    expansion = scrollState.expansion;
  }

  function toggleExpansion(): void {
    scrollState = toggleDockExpansion(scrollState);
    expansion = scrollState.expansion;
    if (expansion === "expanded") {
      writeHintState(markDockMenuOpened(readHintState()));
      clearHint();
    }
  }

  /** 外点收起：面板展开时按下面板外任意处即收起，不干扰滚动状态机与键盘冻结。 */
  function handlePointerDown(event: PointerEvent): void {
    if (expansion !== "expanded") return;
    if (panelRoot instanceof HTMLElement && panelRoot.contains(event.target as Node)) return;
    toggleExpansion();
  }

  function handleFocusIn(event: FocusEvent): void {
    keyboardFocus = event.target instanceof HTMLElement && event.target.matches(":focus-visible");
  }

  function handleFocusOut(event: FocusEvent): void {
    const next = event.relatedTarget;
    const root = event.currentTarget;
    keyboardFocus =
      next instanceof HTMLElement &&
      next.matches(":focus-visible") &&
      root instanceof HTMLElement &&
      root.contains(next);
  }

  onMount(() => {
    lastScrollY = window.scrollY;
    window.addEventListener("scroll", handleScroll, { passive: true });
    document.addEventListener("pointerdown", handlePointerDown);
    return () => {
      window.removeEventListener("scroll", handleScroll);
      document.removeEventListener("pointerdown", handlePointerDown);
      if (hintTimer !== null) window.clearTimeout(hintTimer);
    };
  });

  // 状态信号（收起胶囊与面板头共用）：色点加短词成对，点仅作词的项目符号，
  // 多状态并存时全部显示；黄=未保存、橙=警告、红=错误、绿=完成、浅蓝=草稿
  let dockSignals = $derived.by(() => {
    const signals: { word: string; dot: string; text: string; title: string }[] = [];
    if (model.dirty) {
      signals.push({
        word: m["editor.dock.state_unsaved"](),
        dot: "bg-amber-300",
        text: "text-amber-300",
        title: m["editor.dock.unsaved_badge"](),
      });
    }
    if (model.notice !== null) {
      if (model.notice.kind === "error") {
        signals.push({
          word: m["editor.dock.notice_error"](),
          dot: "bg-error",
          text: "text-error",
          title: model.notice.text,
        });
      } else if (model.notice.kind === "warn") {
        signals.push({
          word: m["editor.dock.notice_warn"](),
          dot: "bg-warning",
          text: "text-warning-light",
          title: model.notice.text,
        });
      } else {
        signals.push({
          word: m["editor.dock.notice_ok"](),
          dot: "bg-success",
          text: "text-success",
          title: model.notice.text,
        });
      }
    }
    if (model.pendingDraft !== null) {
      signals.push({
        word: m["editor.dock.draft_pending"](),
        dot: "bg-accent-light",
        text: "text-accent-light",
        title: m["editor.draft.found_title"](),
      });
    }
    return signals;
  });
</script>

<style>
  /* 收起态上滑触发的菜单按钮提示：一次轻摇，触发频率由滚动状态机的冷却控制；reduced-motion 下跳过动画（animationend 不再触发，nudging 保持 true 无副作用，冷却照常节流）。 */
  @keyframes dock-menu-nudge {
    0%,
    100% {
      transform: rotate(0deg);
    }
    20% {
      transform: rotate(-7deg);
    }
    45% {
      transform: rotate(6deg);
    }
    70% {
      transform: rotate(-3deg);
    }
  }

  .dock-menu-nudge {
    animation: dock-menu-nudge 0.6s ease-in-out;
  }

  /* 首次进入编辑态的大范围引导：三圈错峰扩散的光环与菜单按钮轻脉冲。 */
  .dock-hint-ring {
    position: absolute;
    inset: 0;
    pointer-events: none;
    border: 2px solid var(--color-accent);
    border-radius: 9999px;
    opacity: 0;
    animation: dock-hint-ring 2.2s ease-out 3;
  }

  .dock-hint-ring-2 {
    animation-delay: 0.35s;
  }

  .dock-hint-ring-3 {
    animation-delay: 0.7s;
  }

  @keyframes dock-hint-ring {
    0% {
      opacity: 0.65;
      transform: scale(1);
    }
    70% {
      opacity: 0;
      transform: scale(3.4);
    }
    100% {
      opacity: 0;
      transform: scale(3.4);
    }
  }

  .dock-menu-pulse {
    animation: dock-menu-pulse 1.2s ease-in-out;
  }

  @keyframes dock-menu-pulse {
    0%,
    100% {
      transform: scale(1);
    }
    50% {
      transform: scale(1.05);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .dock-menu-nudge {
      animation: none;
    }

    .dock-hint-ring {
      display: none;
    }

    .dock-menu-pulse {
      animation: none;
    }
  }
</style>

{#if expansion === "expanded"}
  <div
    class="pointer-events-none fixed right-0 bottom-0 z-999 flex justify-end px-4 pb-4 max-sm:left-0 max-sm:justify-center max-sm:px-0"
    style="padding-bottom: calc(env(safe-area-inset-bottom, 0px) + 1rem)"
    in:fly={panelFly().in}
    out:fly={panelFly().out}
  >
    <div
      class="glass-shadow-float pointer-events-auto max-h-full w-[340px] max-w-full overflow-y-auto rounded-glass-lg bg-glass p-3 backdrop-blur transition-[width] duration-200 max-sm:w-full {importOpen
        ? 'sm:w-[480px]'
        : 'sm:w-[340px]'}"
      style="max-height: calc(100dvh - 2rem - env(safe-area-inset-bottom, 0px))"
      bind:this={panelRoot}
      onfocusin={handleFocusIn}
      onfocusout={handleFocusOut}
    >
      <div class="flex items-center justify-between gap-2 border-b border-white-15 pb-2">
        <div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
          {#if editing}
            <Pencil class="size-4 shrink-0 text-white-80" aria-hidden="true" />
          {:else}
            <Eye class="size-4 shrink-0 text-white-80" aria-hidden="true" />
          {/if}
          <span class="text-[0.85rem] text-white-85">{stateWord}</span>
          {#each dockSignals as signal (signal.title)}
            <span class="flex items-center gap-1 text-[0.8rem] {signal.text}" title={signal.title}>
              <span class="size-2 shrink-0 rounded-full {signal.dot}"></span>
              {signal.word}
            </span>
          {/each}
        </div>
        <button
          class="p-1 text-white-60 transition-colors duration-150 hover:text-white"
          type="button"
          aria-label={m["editor.dock.collapse"]()}
          title={m["editor.dock.collapse"]()}
          onclick={toggleExpansion}
        >
          <ChevronDown class="size-4" aria-hidden="true" />
        </button>
      </div>

      <div class="mt-3 flex flex-col items-stretch gap-2">
        {#if editing}
          {#if !createMode}
            <button class="{btnGhostMd} w-full" type="button" onclick={() => onSetMode("view")}>
              <Eye class="size-4 shrink-0" aria-hidden="true" />
              {m["editor.dock.preview"]()}
            </button>
          {/if}
          {#if model.canSave}
            <button
              class="{btnPrimary} w-full"
              type="button"
              disabled={model.busy || model.saving}
              onclick={() => void model.save()}
            >
              <Save class="size-4 shrink-0" aria-hidden="true" />
              {model.saveLabel}
            </button>
          {/if}
        {:else}
          {#if showPrimary}
            <button
              class="{btnPrimary} w-full"
              type="button"
              disabled={primaryDisabled}
              title={primaryTitle}
              onclick={onPrimary}
            >
              <Pencil class="size-4 shrink-0" aria-hidden="true" />
              {primaryLabel}
            </button>
            <p class="text-center text-[0.8rem] text-white-50">{editHint}</p>
          {/if}
        {/if}

        {#if model.dirty}
          {#if !editing && model.canSave}
            <button
              class="{btnPrimary} w-full"
              type="button"
              disabled={model.busy || model.saving}
              onclick={() => void model.save()}
            >
              <Save class="size-4 shrink-0" aria-hidden="true" />
              {model.saveLabel}
            </button>
          {/if}
          <button
            class="{btnGhostMd} w-full"
            type="button"
            disabled={model.busy || model.saving}
            onclick={() => void model.discardEdits()}
          >
            <RotateCcw class="size-4 shrink-0" aria-hidden="true" />
            {m["editor.discard.unsaved"]()}
          </button>
          <div class="flex gap-2">
            <button
              class="{btnGhostMd} flex-1"
              type="button"
              disabled={!model.canUndo || model.saving}
              onclick={() => model.undo()}
            >
              <Undo2 class="size-4 shrink-0" aria-hidden="true" />
              {m["editor.undo.undo"]()}
            </button>
            <button
              class="{btnGhostMd} flex-1"
              type="button"
              disabled={!model.canRedo || model.saving}
              onclick={() => model.redo()}
            >
              <Redo2 class="size-4 shrink-0" aria-hidden="true" />
              {m["editor.undo.redo"]()}
            </button>
          </div>
        {/if}
      </div>

      {#if tableActions}
        <div class="mt-3 border-t border-white-15 pt-2">
          <div class="px-1 pb-2 text-[0.85rem] text-white-50">
            {m["editor.dock.table_actions"]()}
          </div>
          <div class="flex flex-col items-stretch gap-2">
            {@render tableActions()}
          </div>
        </div>
      {/if}

      {#if importSection}
        <div class="mt-3 border-t border-white-15 pt-2">
          <ToggleButton
            expanded={importOpen}
            label={m["editor.import.section"]()}
            onToggle={toggleImport}
          />
          {#if importOpen}
            <div class="mt-2">
              {@render importSection()}
            </div>
          {/if}
        </div>
      {/if}

      {#if adminActions}
        <div class="mt-3 border-t border-white-15 pt-2">
          <div class="px-1 pb-2 text-[0.85rem] text-white-50">
            {m["editor.permission.admin_manage"]()}
          </div>
          <div class="flex flex-col items-stretch gap-2">
            {@render adminActions()}
          </div>
        </div>
      {/if}

      {#if editing && model.draftStatusText !== ""}
        <p class="mt-2 text-center text-[0.85rem] text-white-50">{model.draftStatusText}</p>
      {/if}
    </div>
  </div>
{:else}
  <div
    class="fixed right-4 z-999 flex items-center gap-2"
    style="bottom: calc(env(safe-area-inset-bottom, 0px) + 1rem)"
    onfocusin={handleFocusIn}
    onfocusout={handleFocusOut}
    in:fly={panelFly().in}
    out:fly={panelFly().out}
  >
    {#if editing}
      <div
        class="glass-shadow-float flex items-center gap-2 rounded-full bg-glass px-3.5 py-2 backdrop-blur"
        role="status"
      >
        <Pencil class="size-4 text-white-80" aria-hidden="true" />
        <span class="text-[0.85rem] whitespace-nowrap text-white-85">{stateWord}</span>
        {#each dockSignals as signal (signal.title)}
          <span
            class="flex items-center gap-1 text-[0.8rem] whitespace-nowrap {signal.text}"
            title={signal.title}
          >
            <span class="size-2 shrink-0 rounded-full {signal.dot}"></span>
            {signal.word}
          </span>
        {/each}
      </div>
      {#if model.dirty && model.canSave}
        <button
          class={btnPrimary}
          type="button"
          disabled={model.busy || model.saving}
          onclick={() => void model.save()}
        >
          <Save class="size-4 shrink-0" aria-hidden="true" />
          {model.saveLabel}
        </button>
      {/if}
    {:else}
      {#if model.dirty && model.canSave}
        <button
          class={btnGhostMd}
          type="button"
          disabled={model.busy || model.saving}
          onclick={() => void model.save()}
        >
          <Save class="size-4 shrink-0" aria-hidden="true" />
          {model.saveLabel}
        </button>
      {/if}
    {/if}
    <span class="relative inline-flex">
      {#if hintKind === "full"}
        <span class="dock-hint-ring dock-hint-ring-1" aria-hidden="true"></span>
        <span class="dock-hint-ring dock-hint-ring-2" aria-hidden="true"></span>
        <span class="dock-hint-ring dock-hint-ring-3" aria-hidden="true"></span>
        <span
          class="glass-shadow-float pointer-events-none absolute right-0 bottom-full mb-3 w-max max-w-[calc(100vw-2rem)] rounded-glass-md border border-white-15 bg-glass px-3 py-2 text-[0.85rem] leading-snug text-white backdrop-blur sm:max-w-xs"
          role="status"
        >
          {hintEmpty ? m["editor.dock.hint_import"]() : m["editor.dock.hint_menu"]()}
        </span>
      {/if}
      <button
        class="glass-shadow-float flex items-center gap-2 rounded-full bg-glass px-3 py-2.5 backdrop-blur {hintKind ===
        'pulse'
          ? 'dock-menu-pulse'
          : ''} {nudging ? 'dock-menu-nudge' : ''}"
        type="button"
        aria-label={m["editor.dock.menu"]()}
        title={m["editor.dock.menu"]()}
        onclick={toggleExpansion}
        onanimationend={() => (nudging = false)}
      >
        <SlidersHorizontal class="size-4 text-white-80" aria-hidden="true" />
        <span class="text-[0.85rem] whitespace-nowrap text-white-85">
          {m["editor.dock.menu"]()}
        </span>
        {#each dockSignals as signal (signal.title)}
          <span class="size-2 shrink-0 rounded-full {signal.dot}" title={signal.title}></span>
        {/each}
      </button>
    </span>
  </div>
{/if}
