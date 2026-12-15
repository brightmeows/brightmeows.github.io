/**
 * 内容加载入口：POSTS_DIR 恒为 content/posts，经 process.cwd() 解析在 SSG
 * 构建上下文（单进程）中安全，引入 SSR 路由后会出问题。
 */
import { resolve } from "node:path";

import { scanPostsDirectory } from "./post-scanner";

import {
  POSTS_DIR,
  POST_CATEGORIES,
  READING_BOOKS,
  RESERVED_TOP_LEVEL_PATHS,
  type CategoryId,
} from "#lib/constants/content.js";
import { m } from "#lib/paraglide/messages.js";
import type { Post, TimelineEntry } from "#lib/types/post.js";
import { toTimelineEntries } from "#lib/utils/content/timeline.js";

let cached: Post[] | null = null;

function getAllPosts(): Post[] {
  cached ??= scanPostsDirectory(
    resolve(process.cwd(), POSTS_DIR),
    POST_CATEGORIES,
    RESERVED_TOP_LEVEL_PATHS
  );
  return cached;
}

/**
 * 指定分类的文章清单。
 * @param category - 分类 id
 * @returns 该分类的文章
 */
export function getPostsByCategory(category: CategoryId): Post[] {
  return getAllPosts().filter((post) => post.category === category);
}

/**
 * 内容中心条目：reading 按书折叠、其余逐篇，首页与四个列表页签共用。
 * 条目每次现算，不缓存：章数文案随当前 flavor 的 locale 生成。
 * @returns 未按页签过滤的时间线条目
 */
export function getTimelineEntries(): TimelineEntry[] {
  return toTimelineEntries(getAllPosts(), {
    bookTitles: READING_BOOKS,
    describeBook: (chapterCount) => m["content.reading.chapter_count"]({ count: chapterCount }),
  });
}
