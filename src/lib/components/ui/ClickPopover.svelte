<script lang="ts">
  import type { Snippet } from "svelte";

  import { popoverLayer } from "#lib/components/ui/popover-layer.js";
  import { menuPosition } from "#lib/utils/ui/menu-position.js";

  /**
   * 点击型浮动菜单原语：触发钮加 popover-glass 弹层，封装视口钳制定位、
   * 外点/Esc/滚动关闭与 top-layer 提升（经 popoverLayer，backdrop-filter
   * 不被玻璃祖先截断）。作普通弹层按钮组用：未实现方向键契约就不占 menu
   * 角色；Esc 与菜单项激活后焦点归还触发钮；弹层自身可滚动时内部滚动不
   * 关闭。菜单项布局与选中行为由 content snippet 承担，close 供其点击后
   * 收起。悬停型下拉不走这里（dropdown-panel 原语）。
   * hoverIntent 启用悬停意图协议：指针悬停 150ms 展开、移入面板保持、
   * 指针离开 250ms 收；pinOnClick 启用点击钉住：关闭态点击与悬停展开态
   * 的首次点击都转为钉住，钉住态下滚动不再自动关闭（外点与 Esc 仍是显
   * 式关闭）。两者独立，目录浮动件两项全开；其余调用处不传即纯点击。
   * prerender 启用预渲染形态：弹层常驻 DOM（原生 popover 属性默认隐藏，
   * SSG 首页子链接保持可爬），开合经 popoverLayer 的 visible 参数驱动。
   * SSR 侧直接输出 popover 属性：UA 的 display:none 从静态 HTML 就生效，
   * 无 JS 访客不会看到裸露的弹层；客户端 action 接管 show/hide。
   * dismissSelf 经 bind:this 暴露给宿主，供同页多实例互斥（一个展开即收另一个）。
   * 触发钮只是复合控件的一段时（如文字链接 + 箭头钮的顶栏同款布局），
   * 悬停区需要覆盖整颗控件：宿主把 pointerenter/leave 转发给导出的
   * pointerEnter/pointerLeave（内部仍按 hoverIntent 与鼠标指针过滤）。
   */

  interface Props {
    /** 触发钮无障碍名，同时作 title。 */
    label: string;
    /** 触发钮类串（传 ui-classes 令牌：btnIcon、chartLinkIcon 等）。 */
    triggerClass: string;
    /** 弹层宽度估算（定位钳制用）。 */
    width: number;
    /**
     * 定位锚元素，缺省为触发钮自身。复合触发钮（如文字段 + 箭头段的
     * 顶栏同款按钮）传整颗容器，弹层与整颗按钮对齐而非箭头段。
     */
    anchorEl?: HTMLElement | undefined;
    /** 弹层竖向越界时的视口下缘预留。 */
    bottomReserve: number;
    /** 弹层对齐：right 为右缘对齐触发钮（行尾钮），left 为左缘对齐。 */
    align?: "left" | "right";
    /** 弹层附加类（宽度、内边距）。 */
    menuClass?: string;
    /**
     * 内层滚动容器类（max-h 与 overflow-auto）。[popover] 的 UA 重置在
     * layout.css 未分层写 overflow: visible，会压过外层的溢出工具类，滚动
     * 类必须挂到这层内层容器才生效；缺省不包内层。
     */
    scrollClass?: string;
    disabled?: boolean;
    /** 启用悬停意图协议（见头注）；仅响应鼠标指针，触屏与键盘不受影响。 */
    hoverIntent?: boolean;
    /** 启用点击钉住（见头注）。 */
    pinOnClick?: boolean;
    /** 弹层常驻 DOM 的预渲染形态（见头注）。 */
    prerender?: boolean;
    /** 弹层开合通知：宿主据此决定是否豁免自身的滚动收起逻辑。 */
    onOpenChange?: (open: boolean, pinned: boolean) => void;
    /** 触发钮内容（图标）。 */
    children: Snippet;
    /** 弹层内容；close 供菜单项点击后收起。 */
    content: Snippet<[{ close(): void }]>;
  }

  let {
    label,
    triggerClass,
    width,
    anchorEl = undefined,
    bottomReserve,
    align = "left",
    menuClass = "",
    scrollClass = "",
    disabled = false,
    hoverIntent = false,
    pinOnClick = false,
    prerender = false,
    onOpenChange,
    children,
    content,
  }: Props = $props();

  let trigger = $state<HTMLButtonElement | undefined>(undefined);
  let menuEl = $state<HTMLDivElement | undefined>(undefined);
  let open = $state(false);
  let posStyle = $state("");
  let pinned = $state(false);

  // 打开来源标记，纯状态机位（非响应式）：hover 态指针离开即收，pin 态
  // 滚动与指针移动都不再自动关闭。
  let openedBy: "hover" | "pin" | null = null;
  const HOVER_OPEN_DELAY = 150;
  const HOVER_CLOSE_DELAY = 250;
  let hoverOpenTimer: number | null = null;
  let hoverCloseTimer: number | null = null;

  function clearHoverTimers(): void {
    if (hoverOpenTimer !== null) {
      clearTimeout(hoverOpenTimer);
      hoverOpenTimer = null;
    }
    if (hoverCloseTimer !== null) {
      clearTimeout(hoverCloseTimer);
      hoverCloseTimer = null;
    }
  }

  /** 指针离开、滚动、外点等不打扰焦点的关闭路径。 */
  function dismiss(): void {
    clearHoverTimers();
    open = false;
    pinned = false;
    openedBy = null;
    onOpenChange?.(false, false);
  }

  /** 关闭并归还触发钮焦点：Esc 与菜单项激活走这里，外点与滚动不打扰焦点。 */
  function close(): void {
    dismiss();
    trigger?.focus();
  }

  /** 宿主互斥用：同页另一实例展开时收自己，不归还焦点。 */
  export function dismissSelf(): void {
    // 未展开也不能跳过：悬停意图定时器可能还挂着，不清掉会在稍后
    // 意外展开并经互斥回调顶掉宿主刚打开的另一实例。
    clearHoverTimers();
    if (open) dismiss();
  }

  /** 宿主悬停区转发入口：语义与触发钮自身的 pointerenter 一致。 */
  export function pointerEnter(event: PointerEvent): void {
    onTriggerPointerEnter(event);
  }

  /** 宿主悬停区转发入口：语义与触发钮自身的 pointerleave 一致。 */
  export function pointerLeave(event: PointerEvent): void {
    onTriggerPointerLeave(event);
  }

  function positionPanel(): void {
    const anchor = anchorEl ?? trigger;
    if (anchor === undefined) return;
    const rect = anchor.getBoundingClientRect();
    posStyle = menuPosition({
      anchor: { left: rect.left, right: rect.right, bottom: rect.bottom },
      width,
      align,
      bottomReserve,
      innerWidth: window.innerWidth,
      innerHeight: window.innerHeight,
    });
  }

  function openPanel(by: "hover" | "pin"): void {
    positionPanel();
    open = true;
    pinned = by === "pin";
    openedBy = by;
    onOpenChange?.(true, pinned);
  }

  function toggle(): void {
    clearHoverTimers();
    if (open) {
      // 悬停展开态的首次点击是钉住：把“指针离开即收”换成显式关闭。
      if (pinOnClick && openedBy === "hover") {
        openedBy = "pin";
        pinned = true;
        return;
      }
      dismiss();
      return;
    }
    openPanel("pin");
  }

  function onTriggerPointerEnter(event: PointerEvent): void {
    if (!hoverIntent || event.pointerType !== "mouse") return;
    clearHoverTimers();
    if (open) return;
    hoverOpenTimer = window.setTimeout(() => {
      hoverOpenTimer = null;
      openPanel("hover");
    }, HOVER_OPEN_DELAY);
  }

  function onTriggerPointerLeave(event: PointerEvent): void {
    if (!hoverIntent || event.pointerType !== "mouse") return;
    clearHoverTimers();
    if (!open || openedBy !== "hover") return;
    if (isInsideAnchor(event)) return;
    hoverCloseTimer = window.setTimeout(() => {
      hoverCloseTimer = null;
      if (open && openedBy === "hover") dismiss();
    }, HOVER_CLOSE_DELAY);
  }

  function onPanelPointerEnter(event: PointerEvent): void {
    if (event.pointerType !== "mouse") return;
    clearHoverTimers();
  }

  /** 控件内移动（锚元素范围）不算离开：悬停关闭只认真正离开容器。 */
  function isInsideAnchor(event: PointerEvent): boolean {
    const anchor = anchorEl ?? trigger;
    return (
      anchor !== undefined &&
      event.relatedTarget instanceof Node &&
      anchor.contains(event.relatedTarget)
    );
  }

  function onPanelPointerLeave(event: PointerEvent): void {
    if (event.pointerType !== "mouse" || !open || openedBy !== "hover") return;
    clearHoverTimers();
    if (isInsideAnchor(event)) return;
    hoverCloseTimer = window.setTimeout(() => {
      hoverCloseTimer = null;
      if (open && openedBy === "hover") dismiss();
    }, HOVER_CLOSE_DELAY);
  }

  $effect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent): void => {
      if (event.target instanceof Node) {
        if (menuEl?.contains(event.target) || trigger?.contains(event.target)) return;
      }
      dismiss();
    };
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key === "Escape") close();
    };
    const onScroll = (event: Event): void => {
      // 弹层自身可滚动（overflow-auto）时内部滚动不算页面滚动
      if (event.target instanceof Node && menuEl?.contains(event.target)) return;
      if (pinOnClick && openedBy === "pin") return;
      dismiss();
    };

    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("keydown", onKeyDown, true);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("keydown", onKeyDown, true);
      window.removeEventListener("scroll", onScroll, true);
    };
  });
</script>

<button
  class={triggerClass}
  type="button"
  bind:this={trigger}
  aria-label={label}
  aria-expanded={open}
  title={label}
  {disabled}
  onclick={toggle}
  onpointerenter={onTriggerPointerEnter}
  onpointerleave={onTriggerPointerLeave}
>
  {@render children()}
</button>

{#if open || prerender}
  <div
    class="popover-glass {menuClass}"
    style={posStyle}
    popover={prerender ? "manual" : undefined}
    bind:this={menuEl}
    {@attach popoverLayer(prerender ? open : undefined)}
    role="presentation"
    onpointerenter={onPanelPointerEnter}
    onpointerleave={onPanelPointerLeave}
  >
    {#if scrollClass}
      <div class={scrollClass}>{@render content({ close })}</div>
    {:else}
      {@render content({ close })}
    {/if}
  </div>
{/if}
