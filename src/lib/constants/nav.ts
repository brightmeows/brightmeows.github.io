/**
 * 站内导航数据的单一来源，由顶栏（TopBar）消费。
 *
 * label 为延迟求值的显示文本：locale 由根 layout load 注入，
 * 模块顶层不能求值消息，故保留为函数。
 *
 * 内容区 NavPane 卡片导航移除后，原 routes/ 下各层 nav.ts 在此收敛：
 * 顶层链接常驻长栏左侧，/bms 子树按“公共服务 / 个人表”拆成两个顶层
 * 下拉，不随页面变化。路径均为站内绝对路径，渲染时经 resolve() 处理 base。
 */

import BookOpen from "@lucide/svelte/icons/book-open";
import Compass from "@lucide/svelte/icons/compass";
import House from "@lucide/svelte/icons/house";
import Layers from "@lucide/svelte/icons/layers";
import LayoutGrid from "@lucide/svelte/icons/layout-grid";
import Library from "@lucide/svelte/icons/library";
import Newspaper from "@lucide/svelte/icons/newspaper";
import NotebookPen from "@lucide/svelte/icons/notebook-pen";
import Search from "@lucide/svelte/icons/search";
import Share2 from "@lucide/svelte/icons/share-2";
import Star from "@lucide/svelte/icons/star";
import Stars from "@lucide/svelte/icons/stars";
import Table2 from "@lucide/svelte/icons/table-2";
import User from "@lucide/svelte/icons/user";
import type { Component } from "svelte";

import { CONTENT_TAB_HREFS, POST_CATEGORIES } from "#lib/constants/content.js";
import { m } from "#lib/paraglide/messages.js";

export interface NavItem {
  /** 站内绝对路径 */
  href: string;
  /** 显示文本（调用时按当前 locale 求值） */
  label: () => string;
  /**
   * 功能图标：顶栏文字项、顶栏下拉菜单与首页 hero 目录共用，同一功能
   * 全站同图标，各功能互异（映射表见各条目）。
   */
  icon: Component;
}

/** 顶层下拉导航项：文字跳到分组落点，箭头展开子页菜单。 */
export interface NavDropdown {
  /** 弹层互斥标识（顶栏内唯一） */
  id: string;
  /** 下拉按钮显示文本（调用时按当前 locale 求值） */
  label: () => string;
  /** 组图标：顶栏文字项与首页 hero 按钮共用。 */
  icon: Component;
  /** 分组文字链接的落点 */
  href: string;
  /** 子页入口（当前在任一子页时按钮高亮） */
  children: NavItem[];
}

/** BMS 公共服务下拉：面向全部访客的 BMS 页面，首项为 /bms 概览。 */
export const bmsServicesNav: NavDropdown = {
  id: "bms-services",
  label: () => m["nav.bms_services"](),
  icon: LayoutGrid,
  href: "/bms",
  children: [
    { href: "/bms", icon: Compass, label: () => m["nav.overview"]() },
    { href: "/bms/table", icon: Table2, label: () => m["nav.table"]() },
    { href: "/bms/table/shared", icon: Share2, label: () => m["nav.shared"]() },
    { href: "/bms/table/mirror", icon: Layers, label: () => m["nav.mirror"]() },
    { href: "/bms/table/search", icon: Search, label: () => m["nav.search"]() },
  ],
};

/** BMS 个人表下拉：个人难度表（已迁入共享表体系，直链共享表地址）。 */
export const bmsPersonalNav: NavDropdown = {
  id: "bms-personal",
  label: () => m["nav.bms_personal"](),
  icon: User,
  href: "/bms/table",
  children: [
    { href: "/bms/table/shared/meow-sp", icon: Star, label: () => m["nav.self_sp"]() },
    { href: "/bms/table/shared/meow-dp", icon: Stars, label: () => m["nav.self_dp"]() },
  ],
};

/** 内容中心下拉：文字跳到“全部”，箭头展开全部与三类页签。 */
const contentNav: NavDropdown = {
  id: "content",
  label: () => m["content.title"](),
  icon: BookOpen,
  href: CONTENT_TAB_HREFS.all,
  children: [
    { href: CONTENT_TAB_HREFS.all, icon: BookOpen, label: () => m["content.all"]() },
    ...POST_CATEGORIES.map((category) => ({
      href: CONTENT_TAB_HREFS[category.id],
      icon: { blog: Newspaper, notes: NotebookPen, reading: Library }[category.id],
      label: category.label,
    })),
  ],
};

/** 长栏左侧的顶层导航项。 */
export const topLevelNav: (NavItem | NavDropdown)[] = [
  { href: "/", icon: House, label: () => m["nav.home"]() },
  bmsServicesNav,
  bmsPersonalNav,
  contentNav,
];
