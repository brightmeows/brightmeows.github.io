<script lang="ts">
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import type { Component } from "svelte";

  import PageHero from "#lib/components/layout/PageHero.svelte";
  import BrandIcon from "#lib/components/ui/BrandIcon.svelte";
  import ClickPopover from "#lib/components/ui/ClickPopover.svelte";
  import MenuItem from "#lib/components/ui/MenuItem.svelte";
  import { bmsPersonalNav, bmsServicesNav, type NavItem } from "#lib/constants/nav.js";
  import { SOCIAL_LINKS } from "#lib/constants/social.js";
  import { btnGhostLg, btnGradientLg, btnIcon } from "#lib/constants/ui-classes.js";
  import { m } from "#lib/paraglide/messages.js";
  import type { ClickPopoverHandle } from "#lib/types/ui.js";

  interface HeroMenu {
    /** 按钮文字（调用时按当前 locale 求值）。 */
    label: () => string;
    icon: Component;
    /** 菜单项：与顶栏下拉同构（children 原样，落点由链接段直达）。 */
    items: NavItem[];
    /** 渐变主按钮档（全页唯一主按钮）；缺省幽灵档。 */
    primary?: boolean;
  }

  // 目录数据单一来源：直接收编 nav.ts 的顶栏下拉组（顺带补上原目录缺失的
  // 共享表入口）。交互为顶栏同款混合：文字段链接直达组落点，箭头段开菜单，
  // 菜单内容与顶栏完全一致（children 原样）。
  const serviceMenu: HeroMenu = {
    label: bmsServicesNav.label,
    icon: bmsServicesNav.icon,
    items: bmsServicesNav.children,
    primary: true,
  };
  const personalMenuDef: HeroMenu = {
    label: bmsPersonalNav.label,
    icon: bmsPersonalNav.icon,
    items: bmsPersonalNav.children,
  };

  // 两实例互斥：一个展开即收另一个（悬停意图定时器有 150/250ms 差，
  // 不互斥会出现双面板短暂同开）。句柄按 [服务, 个人] 下标存。
  let popovers: (ClickPopoverHandle | undefined)[] = $state([undefined, undefined]);
  let containers: (HTMLElement | undefined)[] = $state([undefined, undefined]);
  const otherIndex = (i: number): number => (i === 0 ? 1 : 0);

  // 按钮内两段的布局类：文字段（落点链接）与箭头段（菜单触发钮）。
  const heroMenuLink =
    "flex cursor-pointer items-center gap-2 rounded-l-glass-sm py-3 pr-2 pl-6 text-base text-inherit no-underline transition-colors duration-200";
  const heroMenuArrow =
    "flex cursor-pointer items-center rounded-r-glass-sm py-3 pr-5 pl-1.5 text-current opacity-70 transition-opacity duration-200 hover:opacity-100";
</script>

{#snippet directoryPane()}
  <div class="mx-auto flex w-full max-w-[820px] flex-col items-center gap-5">
    <div class="flex flex-wrap items-center justify-center gap-4">
      {#each [serviceMenu, personalMenuDef] as menu, i (menu.label())}
        <div
          class={menu.primary === true ? btnGradientLg : btnGhostLg}
          role="group"
          bind:this={containers[i]}
          onpointerenter={(event) => popovers[i]?.pointerEnter(event)}
          onpointerleave={(event) => popovers[i]?.pointerLeave(event)}
        >
          <a class={heroMenuLink} href={(i === 0 ? bmsServicesNav : bmsPersonalNav).href}>
            <menu.icon class="size-5 shrink-0" aria-hidden="true" />
            {menu.label()}
          </a>
          <ClickPopover
            label={m["topbar.nav.expand"]({ name: menu.label() })}
            triggerClass={heroMenuArrow}
            width={224}
            anchorEl={containers[i]}
            align="left"
            bottomReserve={24}
            menuClass="w-56 p-1"
            scrollClass="max-h-72 overflow-auto"
            hoverIntent
            pinOnClick
            prerender
            bind:this={popovers[i]}
            onOpenChange={(open) => {
              if (open) popovers[otherIndex(i)]?.dismissSelf();
            }}
          >
            <ChevronDown class="size-4 shrink-0" aria-hidden="true" />
            {#snippet content({ close })}
              {#each menu.items as item (item.href)}
                <MenuItem size="md" href={item.href} onclick={close}>
                  <item.icon class="size-4 shrink-0 opacity-80" aria-hidden="true" />
                  {item.label()}
                </MenuItem>
              {/each}
            {/snippet}
          </ClickPopover>
        </div>
      {/each}
    </div>
    <div class="flex items-center justify-center gap-2">
      <span class="text-[0.9rem] text-white-60">{m["home.guide.external"]()}</span>
      <nav class="flex items-center gap-1" aria-label={m["home.guide.external"]()}>
        {#each SOCIAL_LINKS as link (link.href)}
          <a
            class={btnIcon}
            href={link.href}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={link.label}
            title={link.label}
          >
            <BrandIcon path={link.brandPath} class="size-4" />
          </a>
        {/each}
      </nav>
    </div>
  </div>
{/snippet}

<PageHero titleText={m["site.name"]()} intro={m["home.intro"]()} extra={directoryPane}>
  {#snippet title()}{m["site.name"]()}{/snippet}
</PageHero>
