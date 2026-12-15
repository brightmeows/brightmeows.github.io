import type { Component } from "svelte";

import type { CategoryId } from "#lib/constants/content.js";

/**
 * Markdown frontmatter 的镜像，字段均可缺省
 */
export interface PostFrontmatter {
  title?: string;
  date?: string;
  order?: number;
  slug?: string;
  description?: string;
  /** robots meta 内容（如 noindex, follow）；缺省不输出该标签。 */
  robots?: string;
  tags?: string[];
}

export interface PostMetadata extends PostFrontmatter {
  title: string;
}

export interface Post {
  category: CategoryId;
  slug: string;
  title: string;
  order?: number | undefined;
  date?: string | undefined;
  firstSentence: string;
  url: string;
}

/** 内容中心页签：“all”是三类混排，其余为单个分类。 */
export type ContentTab = "all" | CategoryId;

/**
 * 时间线条目：内容中心与章目录页共用的一行。reading 分类在内容中心按书折叠成
 * 一条，章目录页则逐章一条。
 */
export interface TimelineEntry {
  /** ISO 日期（YYYY-MM-DD），同时是按日分组的键 */
  date: string;
  title: string;
  /** 站内绝对路径 */
  href: string;
  category: CategoryId;
  /** 标题后的副文本，书条目用它标出章数 */
  note?: string | undefined;
}

/** SvelTeX 处理后的 Markdown 模块形状（动态 import 与 import.meta.glob 的目标类型）。 */
export interface PostModule {
  default: Component;
  metadata?: Partial<PostMetadata>;
}
