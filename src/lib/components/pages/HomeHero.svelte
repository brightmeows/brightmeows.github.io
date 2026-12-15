<script lang="ts">
  import ChevronDown from "@lucide/svelte/icons/chevron-down";
  import LayoutGrid from "@lucide/svelte/icons/layout-grid";
  import User from "@lucide/svelte/icons/user";
  import type { Component } from "svelte";

  import PageHero from "#lib/components/layout/PageHero.svelte";
  import ClickPopover from "#lib/components/ui/ClickPopover.svelte";
  import MenuItem from "#lib/components/ui/MenuItem.svelte";
  import { bmsPersonalNav, bmsServicesNav, type NavItem } from "#lib/constants/nav.js";
  import { SOCIAL_LINKS } from "#lib/constants/social.js";
  import { btnGhostLg, btnGradientLg, btnIcon } from "#lib/constants/ui-classes.js";
  import { m } from "#lib/paraglide/messages.js";
  import type { ClickPopoverHandle } from "#lib/types/ui.js";

  interface HeroMenu {
    /** 下拉按钮文字（调用时按当前 locale 求值）。 */
    label: () => string;
    icon: Component;
    /** 菜单项：组落点页作首项，后接子页。 */
    items: NavItem[];
    /** 渐变主按钮档（全页唯一主按钮）；缺省幽灵档。 */
    primary?: boolean;
  }

  // 目录数据单一来源：直接收编 nav.ts 的顶栏下拉组（顺带补上原目录缺失的
  // 共享表入口）。服务组 children 首项已是组落点 /bms 概览；个人组落点
  // /bms/table 不在 children，前插「表总览」作菜单首项（顶栏保持文字直跳
  // 落点，不受影响）。
  const serviceMenu: HeroMenu = {
    label: bmsServicesNav.label,
    icon: LayoutGrid,
    items: bmsServicesNav.children,
    primary: true,
  };
  const personalMenuDef: HeroMenu = {
    label: bmsPersonalNav.label,
    icon: User,
    items: [
      { href: bmsPersonalNav.href, label: () => m["nav.table"]() },
      ...bmsPersonalNav.children,
    ],
  };

  // 两实例互斥：一个展开即收另一个（悬停意图定时器有 150/250ms 差，
  // 不互斥会出现双面板短暂同开）。
  let servicePopover: ClickPopoverHandle | undefined = $state();
  let personalPopover: ClickPopoverHandle | undefined = $state();
</script>

{#snippet directoryPane()}
  <div class="mx-auto flex w-full max-w-[820px] flex-col items-center gap-5">
    <div class="flex flex-wrap items-center justify-center gap-4">
      <ClickPopover
        label={serviceMenu.label()}
        triggerClass={btnGradientLg}
        width={224}
        align="left"
        bottomReserve={24}
        menuClass="w-56 p-1"
        hoverIntent
        pinOnClick
        prerender
        bind:this={servicePopover}
        onOpenChange={(open) => {
          if (open) personalPopover?.dismissSelf();
        }}
      >
        <serviceMenu.icon class="size-5 shrink-0" aria-hidden="true" />
        {serviceMenu.label()}
        <ChevronDown class="size-4 shrink-0 opacity-70" aria-hidden="true" />
        {#snippet content({ close })}
          {#each serviceMenu.items as item (item.href)}
            <MenuItem size="md" href={item.href} onclick={close}>{item.label()}</MenuItem>
          {/each}
        {/snippet}
      </ClickPopover>
      <ClickPopover
        label={personalMenuDef.label()}
        triggerClass={btnGhostLg}
        width={224}
        align="left"
        bottomReserve={24}
        menuClass="w-56 p-1"
        hoverIntent
        pinOnClick
        prerender
        bind:this={personalPopover}
        onOpenChange={(open) => {
          if (open) servicePopover?.dismissSelf();
        }}
      >
        <personalMenuDef.icon class="size-5 shrink-0" aria-hidden="true" />
        {personalMenuDef.label()}
        <ChevronDown class="size-4 shrink-0 opacity-70" aria-hidden="true" />
        {#snippet content({ close })}
          {#each personalMenuDef.items as item (item.href)}
            <MenuItem size="md" href={item.href} onclick={close}>{item.label()}</MenuItem>
          {/each}
        {/snippet}
      </ClickPopover>
    </div>
    <nav class="flex items-center justify-center gap-1" aria-label={m["home.guide.external"]()}>
      {#each SOCIAL_LINKS as link (link.href)}
        <a
          class={btnIcon}
          href={link.href}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={link.label}
          title={link.label}
        >
          <link.icon class="size-5" aria-hidden="true" />
        </a>
      {/each}
    </nav>
  </div>
{/snippet}

<PageHero titleText={m["site.name"]()} intro={m["home.intro"]()} extra={directoryPane}>
  {#snippet title()}{m["site.name"]()}{/snippet}
</PageHero>
