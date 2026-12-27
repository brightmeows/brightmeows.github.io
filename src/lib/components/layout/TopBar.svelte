<script lang="ts">
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import List from "@lucide/svelte/icons/list";
  import Menu from "@lucide/svelte/icons/menu";
  import User from "@lucide/svelte/icons/user";
  import { onMount } from "svelte";
  import { cubicOut } from "svelte/easing";
  import { fly } from "svelte/transition";

  import LanguageMenu from "./LanguageMenu.svelte";
  import ThemeMenu from "./ThemeMenu.svelte";
  import TocPanel from "./TocPanel.svelte";
  import { consumeNavHoverSuppression, suppressNextNavHover } from "./topbar-nav-hover.js";

  import BrandIcon from "#lib/components/ui/BrandIcon.svelte";
  import Button from "#lib/components/ui/Button.svelte";
  import ClickPopover from "#lib/components/ui/ClickPopover.svelte";
  import { createPanelGroup } from "#lib/components/ui/dropdown-panel.svelte.js";
  import GlassPanel from "#lib/components/ui/GlassPanel.svelte";
  import { popoverLayer } from "#lib/components/ui/popover-layer.js";
  import { topLevelNav, type NavDropdown, type NavItem } from "#lib/constants/nav.js";
  import { SOCIAL_LINKS } from "#lib/constants/social.js";
  import {
    tocFabPinned,
    topbarIcon,
    topbarIconSolid,
    topbarMenuItem,
    topbarMenuItemSm,
  } from "#lib/constants/ui-classes.js";
  import { auth } from "#lib/data/store/auth-store.svelte.js";
  import { topbarVisibility } from "#lib/data/store/topbar-visibility.svelte.js";
  import { m } from "#lib/paraglide/messages.js";
  import type { TocItem, TopbarPanel } from "#lib/types/ui.js";
  import {
    computeAnchoredPanelPosition,
    type PanelAlign,
    type PanelPosition,
  } from "#lib/utils/ui/panel-position.js";
  import { SCROLL_REVEAL_THRESHOLDS, applyScrollReveal } from "#lib/utils/ui/scroll-accumulator.js";
  import { page } from "$app/state";

  /**
   * 顶栏布局与弹层协议：导航贴左，主题/语言/账户贴右，右胶囊只有这三件。
   * 目录浮动件挂在顶栏容器内：头像正下方，随顶栏一起隐藏与唤出，弹层走
   * ClickPopover 原语（外点/Escape/滚动关闭，面板内容与正文侧栏共用
   * TocPanel），只在当前页有标题时渲染（难度表查看态列三区、编辑态只列
   * 可见卡，数据由页面传入）；回到顶部在右下浮动件 BackToTopButton
   * （含 TableDock 避让），不再进顶栏。
   *
   * 显隐与弹层动画共用一套滚动信号：下滑隐藏、上滑显示用累积阈值
   * （utils/ui/scroll-accumulator），另有顶部悬停带与键盘焦点唤出（原“距文档底部
   * 自动显示”随回到顶部迁出撤销）；滚动即收弹层并隐藏顶栏。弹层悬停协议：
   * 意图延迟 HOVER_OPEN_DELAY/HOVER_CLOSE_DELAY，
   * 移入面板保持；悬停展开后首次点击钉住，二次点击或外点/Escape 才收；面板内
   * 链接点击即关。互斥状态与焦点恢复在 dropdown-panel 原语，悬停意图、钉住、
   * 定位与动画由本文件统一承载。根容器 pointer-events-none、胶囊自身
   * pointer-events-auto：点两胶囊之间的空白按外部点击关闭弹层。
   * 窄屏菜单为汉堡图标（菜单里分组标题也是链接）；Home 是回首页链接，悬停或
   * 键盘焦点展开资料卡，移动端 Menu 顶部承载同一资料区。显隐状态在
   * topbarVisibility store；全部过渡遵守减少动效偏好。
   */

  interface Props {
    tocItems?: TocItem[];
  }

  let { tocItems = [] }: Props = $props();

  // —— 滚动自动隐藏（阈值与节奏沿用原 BreadcrumbNav） ——
  // 隐藏位移取 -250%（约 120px）：目录浮动件 absolute 挂在本容器下方
  // 88px 深处且不占容器高度，-150%（72px）只够藏胶囊本身，会在视口上缘
  // 露出目录件下缘约 28px 的残边；按目录件底缘（视口内约 100px）加深。

  // 悬停意图：停够 150ms 才展开，离开后留 250ms 给指针移入面板。
  const HOVER_OPEN_DELAY = 150;
  const HOVER_CLOSE_DELAY = 250;

  const PANEL_IN_DURATION = 150;
  const PANEL_OUT_DURATION = 100;

  let lastScrollY = $state(0);
  let accumulatedDelta = $state(0);
  let reduceMotion = $state(false);

  // —— 弹层：Home 资料卡 / 导航下拉与菜单 / 用户菜单 / 主题 / 语言，
  // 互斥展开；交互原语在 dropdown-panel.svelte.ts（Escape 焦点恢复、外点
  // 关闭、互斥状态），滚动即收起与悬停意图是顶栏自身行为，在本文件里处理。 ——

  let root: HTMLDivElement | undefined;
  const panels = createPanelGroup(() => root);

  // —— 弹层定位：弹层经 popoverLayer 进 top layer，脱离 DOM 流后位置由触
  // 发按钮的视口坐标决定（换算在 utils/ui/panel-position，纯函数直测）。
  // 位置按面板 id 保存：收起动画期间弹层仍挂在 DOM 里，不能立刻清空位置，
  // 否则 out 过渡会跳回默认坐标。 ——
  let panelPositions = $state<Record<string, PanelPosition>>({});

  let hoverOpenTimer: number | null = null;
  let hoverCloseTimer: number | null = null;

  // 鼠标悬停已经展开面板后，第一次点击触发按钮应把它“钉住”而不是关掉；
  // 第二次点击才收起。触屏与键盘没有悬停前置，第一次点击就是展开。
  let panelOpenedBy: "hover" | "click" | null = null;

  // Escape 关闭后焦点会回到触发按钮；Home 是链接且聚焦即展开资料卡，用
  // 这个标记跳过回焦触发的那一次 focus，避免关闭后立刻重开。
  let suppressProfileFocus = false;

  const showToc = $derived(tocItems.length > 0);
  let tocPanelOpen = $state(false);
  let tocPanelPinned = $state(false);

  const panelIn = $derived(
    reduceMotion ? { duration: 0 } : { y: -4, duration: PANEL_IN_DURATION, easing: cubicOut }
  );
  const panelOut = $derived(
    reduceMotion ? { duration: 0 } : { y: -4, duration: PANEL_OUT_DURATION, easing: cubicOut }
  );

  function clearHoverTimers(): void {
    if (hoverOpenTimer !== null) {
      window.clearTimeout(hoverOpenTimer);
      hoverOpenTimer = null;
    }
    if (hoverCloseTimer !== null) {
      window.clearTimeout(hoverCloseTimer);
      hoverCloseTimer = null;
    }
  }

  function closePanels(): void {
    clearHoverTimers();
    panels.close();
    panelOpenedBy = null;
  }

  function positionPanel(id: string, anchor: HTMLElement, align: PanelAlign): void {
    panelPositions = {
      ...panelPositions,
      [id]: computeAnchoredPanelPosition(anchor.getBoundingClientRect(), window.innerWidth, align),
    };
  }

  function openPanel(id: string, align: PanelAlign, anchor: HTMLElement): void {
    clearHoverTimers();
    positionPanel(id, anchor, align);
    if (!panels.isOpen(id)) {
      panels.toggle(id);
      panelOpenedBy = "hover";
    }
  }

  function togglePanel(
    id: string,
    align: PanelAlign,
    event: Event,
    anchorOverride?: HTMLElement
  ): void {
    const anchor =
      anchorOverride ?? (event.currentTarget instanceof HTMLElement ? event.currentTarget : null);
    if (!anchor) return;
    clearHoverTimers();
    if (panels.isOpen(id) && panelOpenedBy === "hover") {
      panelOpenedBy = "click";
      positionPanel(id, anchor, align);
      return;
    }
    if (panels.isOpen(id)) {
      panels.close();
      panelOpenedBy = null;
      return;
    }
    positionPanel(id, anchor, align);
    panels.toggle(id);
    panelOpenedBy = "click";
  }

  function scheduleHoverOpen(id: string, align: PanelAlign, anchor: HTMLElement): void {
    clearHoverTimers();
    if (panels.isOpen(id)) return;
    hoverOpenTimer = window.setTimeout(() => {
      hoverOpenTimer = null;
      openPanel(id, align, anchor);
    }, HOVER_OPEN_DELAY);
  }

  // 关闭计时器不绑定具体面板：悬停展开的面板在指针离开后收起；点击钉住的
  // 面板保持打开，等再次点击、外点或 Escape。
  function scheduleHoverClose(): void {
    clearHoverTimers();
    hoverCloseTimer = window.setTimeout(() => {
      hoverCloseTimer = null;
      if (panelOpenedBy === "click") return;
      closePanels();
    }, HOVER_CLOSE_DELAY);
  }

  function triggerHoverHandlers(
    id: string,
    align: PanelAlign,
    getAnchor?: () => HTMLElement | undefined
  ) {
    return {
      onpointerenter: (event: PointerEvent): void => {
        if (event.pointerType !== "mouse") return;
        if (consumeNavHoverSuppression(id)) return;
        const anchor =
          getAnchor?.() ??
          (event.currentTarget instanceof HTMLElement ? event.currentTarget : null);
        if (anchor) scheduleHoverOpen(id, align, anchor);
      },
      onpointerleave: (event: PointerEvent): void => {
        if (event.pointerType === "mouse") scheduleHoverClose();
      },
    };
  }

  function panelHoverHandlers() {
    return {
      onpointerenter: (event: PointerEvent): void => {
        if (event.pointerType === "mouse") clearHoverTimers();
      },
      onpointerleave: (event: PointerEvent): void => {
        if (event.pointerType === "mouse") scheduleHoverClose();
      },
    };
  }

  function panelPositionStyle(id: string): string {
    const pos = panelPositions[id];
    if (!pos) return "";
    const horizontal = pos.left !== undefined ? `left:${pos.left}px` : `right:${pos.right}px`;
    return `top:${pos.top}px;${horizontal}`;
  }

  function hasKeyboardFocusWithin(): boolean {
    const active = document.activeElement;
    return (
      active instanceof HTMLElement &&
      root?.contains(active) === true &&
      active.matches(":focus-visible")
    );
  }

  function handleProfileFocusOut(event: FocusEvent): void {
    const wrapper = event.currentTarget;
    if (!(wrapper instanceof HTMLElement)) return;
    const next = event.relatedTarget;
    if (next instanceof Node && wrapper.contains(next)) return;
    closePanels();
  }

  function handleProfileFocus(event: FocusEvent): void {
    const link = event.currentTarget;
    if (!(link instanceof HTMLElement)) return;
    if (suppressProfileFocus) {
      suppressProfileFocus = false;
      return;
    }
    if (!link.matches(":focus-visible")) return;
    openPanel("profile", "left", link);
  }

  $effect(() => {
    let lastWidth = window.innerWidth;
    let lastHeight = window.innerHeight;
    const onResize = (): void => {
      if (window.innerWidth !== lastWidth) {
        lastWidth = window.innerWidth;
        closePanels();
      }
      if (window.innerHeight !== lastHeight) {
        lastHeight = window.innerHeight;
      }
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  });

  function handleScroll(): void {
    const currentScrollY = window.scrollY;
    const delta = currentScrollY - lastScrollY;
    lastScrollY = currentScrollY;

    // 目录弹层打开期间顶栏保持显示：面板锚定触发钮，按钮藏走弹层会悬空。
    if (tocPanelOpen) {
      accumulatedDelta = 0;
      return;
    }

    // 弹层展开或悬停计时中滚动即视为离开信号
    if (panels.openId !== null || hoverOpenTimer !== null || hoverCloseTimer !== null) {
      closePanels();
    }

    // 键盘焦点仍在顶栏内时保持可见，避免滚动把用户正在操作的链接移出视口。
    if (hasKeyboardFocusWithin()) {
      accumulatedDelta = 0;
      return;
    }

    const next = applyScrollReveal(
      { shown: topbarVisibility.visible, accumulated: accumulatedDelta },
      delta,
      SCROLL_REVEAL_THRESHOLDS
    );
    accumulatedDelta = next.accumulated;
    if (next.shown) topbarVisibility.show();
    else topbarVisibility.hide();
  }

  // Escape 在 capture 阶段先于面板组的关闭与回焦执行：清掉悬停定时器，
  // 并标记下一次 Home focus 是回焦而非用户 Tab。
  function handleEscapeCapture(event: KeyboardEvent): void {
    if (event.key !== "Escape") return;
    suppressProfileFocus = true;
    clearHoverTimers();
    window.setTimeout(() => {
      suppressProfileFocus = false;
    }, 0);
  }

  onMount(() => {
    lastScrollY = window.scrollY;

    const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
    reduceMotion = motionQuery.matches;
    const onMotionChange = (event: MediaQueryListEvent): void => {
      reduceMotion = event.matches;
    };
    motionQuery.addEventListener("change", onMotionChange);

    window.addEventListener("scroll", handleScroll, { passive: true });
    window.addEventListener("keydown", handleEscapeCapture, true);
    void auth.ensureLoaded();
    return () => {
      window.removeEventListener("scroll", handleScroll);
      window.removeEventListener("keydown", handleEscapeCapture, true);
      motionQuery.removeEventListener("change", onMotionChange);
      clearHoverTimers();
    };
  });

  async function doLogout(): Promise<void> {
    closePanels();
    await auth.logout();
  }

  // —— 数据 ——

  // 右胶囊叶子菜单(主题/语言)的机制切片:面板 id 预绑定后下发给组件,
  // 交互契约(悬停意图、钉住、定位、动画)仍由本文件统一承载。
  function menuPanel(id: string): TopbarPanel {
    return {
      isOpen: () => panels.isOpen(id),
      hover: triggerHoverHandlers(id, "right"),
      onToggle: (event: Event) => togglePanel(id, "right", event),
      positionStyle: () => panelPositionStyle(id),
      panelHover: panelHoverHandlers(),
      get in() {
        return panelIn;
      },
      get out() {
        return panelOut;
      },
      close: () => closePanels(),
    };
  }

  const themePanel = menuPanel("theme");
  const languagePanel = menuPanel("language");

  // 登录发起地址：同源 API，return_to 用站内路径回到发起页。
  let loginHref = $state("/api/auth/login");
  $effect(() => {
    loginHref = `/api/auth/login?return_to=${encodeURIComponent(page.url.pathname)}`;
  });

  // 头像加载失败按登录名记录，换账号后重新尝试。
  let avatarFailedFor = $state<string | null>(null);

  function githubAvatarUrl(login: string): string {
    return `https://github.com/${encodeURIComponent(login)}.png?size=80`;
  }

  function isActive(href: string): boolean {
    if (href === "/") return page.url.pathname === "/";
    return page.url.pathname === href || page.url.pathname.startsWith(`${href}/`);
  }

  // 只有“最长匹配前缀”所在的下拉才高亮：isActive 是前缀匹配，概览条目
  // （/bms）会吞掉整个子树，个人表条目是更长前缀（/bms/table/shared/meow-sp
  // 对 /bms/table/shared）、无法被自身更长的
  // 前缀条目命中，须按匹配长度归属，否则个人表页面下两个下拉同时高亮。
  function isActiveDropdown(item: NavDropdown): boolean {
    let owner: { id: string; len: number } | undefined;
    for (const entry of topLevelNav) {
      if (!("children" in entry)) continue;
      for (const child of entry.children) {
        if (isActive(child.href) && (owner === undefined || child.href.length > owner.len)) {
          owner = { id: entry.id, len: child.href.length };
        }
      }
    }
    return owner?.id === item.id;
  }

  const linkBase =
    "inline-flex cursor-pointer items-center gap-1.5 rounded-glass-sm px-3 py-2 text-sm no-underline transition-colors duration-150";
  const pillClass = "pointer-events-auto rounded-glass-lg p-1.5";
  // 目录浮动胶囊触发钮：玻璃家族圆角档、底色体系与光照令牌，悬停提亮
  // 取玻璃 light 档（顶栏胶囊内按钮的 hover:bg-white-10 是深色胶囊上的
  // 亮化写法，独立玻璃底用同体系令牌）。
  const tocFabBase =
    "flex cursor-pointer items-center gap-1.5 rounded-glass-lg border px-3 py-1.5 text-sm shadow-(--glass-lighting) backdrop-blur transition-colors duration-150";
  // 常态与钉住二选一拼接：玻璃底色同族类同时挂载时 utilities 覆盖序不可靠
  // （bg-glass 会压过 bg-glass-light），不叠加。钉住态用 accent 激活形态
  // （tocFabPinned，与筛选 chip 激活同族），比白底透明度阶梯醒目。
  const tocFabClass = (pinned: boolean): string =>
    pinned
      ? `${tocFabBase} ${tocFabPinned}`
      : `${tocFabBase} border-transparent bg-glass text-white-85 hover:bg-glass-light hover:text-white`;
  // 目录浮动件定位：absolute 挂在顶栏容器内，随顶栏 transform 一起隐藏
  // 与唤出。containing block 是 root 的 padding box（无 border，即视口
  // 全宽），right 取 18px 与头像右缘（视口 12px 页边距 + 胶囊 6px 内边
  // 距）对齐；top 为顶栏下缘（48px 胶囊高）再留 8px。弹层协议：悬停
  // 150ms 展开、移入面板保持、指针离开 250ms 收，点击钉住后滚动不自动
  // 关闭（外点与 Esc 收）；弹层打开期间顶栏豁免滚动隐藏（tocPanelOpen
  // 分支），按钮不会带着弹层一起藏走。
</script>

<!-- 下拉子页条目，宽屏各导航下拉共用 -->
{#snippet dropdownEntries(entries: NavItem[])}
  {#each entries as entry (entry.href)}
    <a href={entry.href} class={topbarMenuItem} onclick={() => closePanels()}>
      <entry.icon class="size-4 shrink-0 opacity-80" aria-hidden="true" />
      {entry.label()}
    </a>
  {/each}
{/snippet}

<!-- 人形图标：未登录入口与头像加载失败共用 -->
{#snippet personIcon()}
  <User class="size-5" aria-hidden="true" />
{/snippet}

<!-- 站长资料卡：桌面 Home 悬停卡与窄屏菜单资料区共用 -->
{#snippet profileContent(compact: boolean)}
  <section aria-labelledby="profile-card-title" class="text-center">
    <img
      class="mx-auto mb-3 rounded-full border-4 border-white-30 shadow-[0_0_20px_rgba(255,255,255,0.2)] transition-transform duration-300 ease-in-out hover:scale-105 hover:rotate-[5deg] {compact
        ? 'h-16 w-16'
        : 'h-24 w-24'}"
      src="/assets/avatar.webp"
      alt="Miyako Meow"
    />
    <h2
      id="profile-card-title"
      class="m-0 bg-[image:var(--gradient-brand)] bg-clip-text text-3xl text-transparent"
    >
      {m["topbar.account.nickname"]()}
    </h2>
    <p class="mt-1 mb-4 text-indigo-300">{m["topbar.account.motto"]()}</p>
    <p class="mb-5 text-sm leading-relaxed text-white-90">{m["topbar.account.bio"]()}</p>
    <div class="flex flex-wrap justify-center gap-3">
      {#each SOCIAL_LINKS as link (link.href)}
        <Button
          href={link.href}
          external
          size={compact ? "sm" : "md"}
          onclick={() => closePanels()}
        >
          <span class="inline-flex items-center gap-1.5">
            <BrandIcon path={link.brandPath} class="size-4 shrink-0" />
            {link.label}
          </span>
        </Button>
      {/each}
    </div>
  </section>
{/snippet}

<!-- 顶栏隐藏后唯一的上缘唤出带：12px 高、透明，鼠标进入或点击即显示顶栏。 -->
<button
  type="button"
  tabindex="-1"
  aria-hidden="true"
  class="fixed inset-x-0 top-0 z-1000 h-3 w-full cursor-default border-0 bg-transparent p-0"
  onpointerenter={(event) => {
    if (event.pointerType === "mouse") topbarVisibility.show();
  }}
  onclick={() => topbarVisibility.show()}
></button>

<div
  bind:this={root}
  class="pointer-events-none fixed inset-x-0 top-3 z-1000 px-3 transition-transform duration-150 ease-out motion-reduce:transition-none"
  style="transform: {topbarVisibility.visible ? 'none' : 'translateY(-250%)'}"
  onfocusin={() => topbarVisibility.show()}
>
  <div class="flex items-center justify-between gap-3">
    <!-- 目录浮动件：头像正下方，跟随顶栏隐藏与唤出（absolute 于 transform 容器内） -->
    {#if showToc}
      <div class="pointer-events-auto absolute top-[56px] right-[18px]">
        <ClickPopover
          label={m["toc.title"]()}
          triggerClass={tocFabClass(tocPanelPinned)}
          width={320}
          align="right"
          bottomReserve={16}
          menuClass="w-[min(20rem,calc(100vw-1.5rem))] p-4"
          hoverIntent
          pinOnClick
          onOpenChange={(next, pinnedState) => {
            tocPanelOpen = next;
            tocPanelPinned = pinnedState;
          }}
        >
          <span class="flex items-center gap-1.5">
            <List class="size-4" aria-hidden="true" />
            <span class="text-sm">{m["toc.title"]()}</span>
          </span>
          {#snippet content({ close })}
            <TocPanel items={tocItems} header={false} onNavigate={close} />
          {/snippet}
        </ClickPopover>
      </div>
    {/if}
    <!-- 左胶囊：桌面导航；窄屏只剩菜单入口 -->
    <GlassPanel class={pillClass} padding="none" rounded="none" overflow={false}>
      <nav aria-label={m["topbar.nav.aria"]()} class="hidden items-center md:flex">
        {#each topLevelNav as item, i (i)}
          {#if "children" in item}
            {const dropdownActive = $derived(isActiveDropdown(item))}
            <div class="relative">
              <div
                class="flex items-center rounded-glass-sm transition-colors duration-150 {dropdownActive
                  ? 'bg-white-15 text-white'
                  : 'text-white-85 hover:bg-white-10 hover:text-white'}"
                {...triggerHoverHandlers(item.id, "left")}
              >
                <a
                  href={item.href}
                  class="flex cursor-pointer items-center rounded-l-lg py-2 pr-1.5 pl-3 text-sm no-underline {dropdownActive
                    ? 'font-semibold'
                    : ''}"
                  aria-current={dropdownActive ? "true" : undefined}
                  onclick={(event) => {
                    if (event.detail > 0) suppressNextNavHover(item.id);
                    closePanels();
                  }}
                >
                  <item.icon class="size-4 shrink-0 opacity-80" aria-hidden="true" />
                  {item.label()}
                </a>
                <button
                  type="button"
                  class="flex cursor-pointer items-center rounded-r-lg py-2 pr-2 pl-1 text-current opacity-70 transition-opacity hover:opacity-100"
                  aria-label={m["topbar.nav.expand"]({ name: item.label() })}
                  aria-expanded={panels.isOpen(item.id)}
                  onclick={(event) => {
                    const wrapper = event.currentTarget.parentElement;
                    togglePanel(
                      item.id,
                      "left",
                      event,
                      wrapper instanceof HTMLElement ? wrapper : undefined
                    );
                  }}
                >
                  <ChevronDown class="size-3.5" aria-hidden="true" />
                </button>
              </div>

              {#if panels.isOpen(item.id)}
                <div
                  {@attach popoverLayer()}
                  role="presentation"
                  class="fixed w-56"
                  style={panelPositionStyle(item.id)}
                  {...panelHoverHandlers()}
                  in:fly={panelIn}
                  out:fly={panelOut}
                >
                  <GlassPanel class="rounded-glass-lg p-2" padding="none" rounded="none">
                    {@render dropdownEntries(item.children)}
                  </GlassPanel>
                </div>
              {/if}
            </div>
          {:else if item.href === "/"}
            <!-- 首页条目兼作站长资料卡触发器：点击照常回首页，悬停/键盘聚焦展开。 -->
            <div class="relative" onfocusout={handleProfileFocusOut}>
              <a
                href={item.href}
                class="{linkBase} {isActive(item.href)
                  ? 'bg-white-15 font-semibold text-white'
                  : 'text-white-85 hover:bg-white-10 hover:text-white'}"
                aria-current={isActive(item.href) ? "page" : undefined}
                aria-expanded={panels.isOpen("profile")}
                {...triggerHoverHandlers("profile", "left")}
                onfocus={handleProfileFocus}
                onclick={() => closePanels()}
              >
                <item.icon class="size-4 shrink-0 opacity-80" aria-hidden="true" />
                {item.label()}
              </a>

              {#if panels.isOpen("profile")}
                <div
                  {@attach popoverLayer()}
                  role="presentation"
                  class="fixed w-[min(320px,calc(100vw-1.5rem))]"
                  style={panelPositionStyle("profile")}
                  {...panelHoverHandlers()}
                  in:fly={panelIn}
                  out:fly={panelOut}
                >
                  <GlassPanel class="rounded-glass-lg p-5" padding="none" rounded="none">
                    {@render profileContent(false)}
                  </GlassPanel>
                </div>
              {/if}
            </div>
          {:else}
            <a
              href={item.href}
              class="{linkBase} {isActive(item.href)
                ? 'bg-white-15 font-semibold text-white'
                : 'text-white-85 hover:bg-white-10 hover:text-white'}"
              aria-current={isActive(item.href) ? "page" : undefined}
              onclick={() => closePanels()}
            >
              <item.icon class="size-4 shrink-0 opacity-80" aria-hidden="true" />
              {item.label()}
            </a>
          {/if}
        {/each}
      </nav>

      <!-- 菜单（窄屏唯一导航入口：顶部资料区，再列顶层链接与分组子页） -->
      <div class="relative md:hidden">
        <button
          type="button"
          class="flex size-9 cursor-pointer items-center justify-center rounded-full text-white-85 transition-colors hover:bg-white-10 hover:text-white"
          aria-label={m["topbar.nav.menu"]()}
          title={m["topbar.nav.menu"]()}
          aria-expanded={panels.isOpen("menu")}
          {...triggerHoverHandlers("menu", "left")}
          onclick={(event) => togglePanel("menu", "left", event)}
        >
          <Menu class="size-5" aria-hidden="true" />
        </button>

        {#if panels.isOpen("menu")}
          <div
            {@attach popoverLayer()}
            role="presentation"
            class="fixed w-[min(18rem,calc(100vw-1.5rem))]"
            style={panelPositionStyle("menu")}
            {...panelHoverHandlers()}
            in:fly={panelIn}
            out:fly={panelOut}
          >
            <GlassPanel class="rounded-glass-lg p-2" padding="none" rounded="none">
              <div class="max-h-[calc(100vh-6rem)] overflow-y-auto">
                <div class="px-2 pt-2 pb-1">{@render profileContent(true)}</div>
                <div class="mx-2 my-1 border-t border-white-15"></div>
                {#each topLevelNav as item, i (i)}
                  {#if !("children" in item)}
                    <a href={item.href} class={topbarMenuItem} onclick={() => closePanels()}>
                      <item.icon class="size-4 shrink-0 opacity-80" aria-hidden="true" />
                      {item.label()}
                    </a>
                  {/if}
                {/each}
                <div class="mx-2 my-1 border-t border-white-15"></div>
                {#each topLevelNav as item, i (i)}
                  {#if "children" in item}
                    <a href={item.href} class={topbarMenuItemSm} onclick={() => closePanels()}>
                      <item.icon
                        class="mr-1.5 inline size-3.5 shrink-0 align-[-2px] opacity-80"
                        aria-hidden="true"
                      />
                      {item.label()}
                    </a>
                    {@render dropdownEntries(item.children)}
                  {/if}
                {/each}
              </div>
            </GlassPanel>
          </div>
        {/if}
      </div>
    </GlassPanel>

    <!-- 右胶囊：主题、语言、账户（账户固定最右） -->
    <GlassPanel class={pillClass} padding="none" rounded="none" overflow={false}>
      <div class="flex items-center gap-1.5">
        <ThemeMenu panel={themePanel} />

        <LanguageMenu panel={languagePanel} />

        <div class="relative">
          {#if auth.status === "ready" && auth.user === null}
            <a
              href={loginHref}
              class={topbarIconSolid}
              aria-label={m["topbar.account.login"]()}
              title={m["topbar.account.login"]()}
            >
              {@render personIcon()}
            </a>
          {:else if auth.status === "ready" && auth.user !== null}
            {const user = $derived(auth.user)}
            <button
              type="button"
              class="{topbarIcon} border-2 border-transparent hover:border-white-40"
              aria-label={m["topbar.account.menu"]()}
              title={user.login}
              aria-expanded={panels.isOpen("user")}
              {...triggerHoverHandlers("user", "right")}
              onclick={(event) => togglePanel("user", "right", event)}
            >
              {#if avatarFailedFor === user.login}
                {@render personIcon()}
              {:else}
                <img
                  class="size-8 rounded-full border border-white-30 object-cover"
                  src={githubAvatarUrl(user.login)}
                  alt=""
                  width="32"
                  height="32"
                  decoding="async"
                  referrerpolicy="no-referrer"
                  onerror={() => (avatarFailedFor = user.login)}
                />
              {/if}
            </button>

            {#if panels.isOpen("user")}
              <div
                {@attach popoverLayer()}
                role="presentation"
                class="fixed w-56"
                style={panelPositionStyle("user")}
                {...panelHoverHandlers()}
                in:fly={panelIn}
                out:fly={panelOut}
              >
                <GlassPanel class="rounded-glass-lg p-2" padding="none" rounded="none">
                  <div class="px-3 py-2">
                    <div class="truncate text-sm font-medium text-white">{user.login}</div>
                  </div>
                  <button
                    type="button"
                    class="{topbarMenuItem} w-full"
                    onclick={() => void doLogout()}
                  >
                    {m["topbar.account.logout"]()}
                  </button>
                </GlassPanel>
              </div>
            {/if}
          {:else}
            <div class="size-9 animate-pulse rounded-full bg-white-10" aria-hidden="true"></div>
          {/if}
        </div>
      </div>
    </GlassPanel>
  </div>
</div>
