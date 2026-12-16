import { m } from "#lib/paraglide/messages.js";
import type { ContentTab } from "#lib/types/post.js";

/** 内容根目录：`content/posts/<分类>/`。 */
export const POSTS_DIR = "content/posts";

/** 内容分类：目录名即分类 id，label 是导航与列表页标题共用的唯一文案。 */
export interface PostCategory<Id extends string = string> {
  id: Id;
  label: () => string;
}

/** 内容分类注册表。新增分类时在这里加一项，并在 content/posts 下建同名目录。 */
export const POST_CATEGORIES = [
  {
    id: "blog",
    label: () => m["content.category.blog"](),
  },
  {
    id: "notes",
    label: () => m["content.category.notes"](),
  },
  {
    id: "reading",
    label: () => m["content.category.reading"](),
  },
] as const satisfies readonly PostCategory[];

/** 注册表里的分类 id 联合类型。 */
export type CategoryId = (typeof POST_CATEGORIES)[number]["id"];

/**
 * 内容中心四枚页签的地址：“all”是 /posts/，三类列表页各自就是对应分类页签的
 * 地址（原地升格，旧链不失效）。新增分类时缺地址会在类型检查时报错。
 */
export const CONTENT_TAB_HREFS = {
  all: "/posts",
  blog: "/blog",
  notes: "/notes",
  reading: "/reading",
} as const satisfies Record<ContentTab, string>;

/** 阅读区的书表：分类内按 slug 首段分组，每组一本书。 */
export const READING_BOOKS = {
  compendium: "Maths-CS-AI Compendium",
} as const satisfies Record<string, string>;

/** 顶层保留路径：分类 id 不得占用，避免新分类覆盖既有路由。 */
export const RESERVED_TOP_LEVEL_PATHS = ["bms", "api", "assets", "_app"] as const;

/** 内容中心保留的分类 id：内置“全部”页签的 id 与地址，分类不得使用，否则撞 id 或撞路由。 */
export const RESERVED_CATEGORY_IDS = ["all", "posts"] as const;

/**
 * 按 id 取分类。
 * @param id - 注册表内的分类 id
 * @returns 对应分类
 */
export function getCategory(id: CategoryId): PostCategory<CategoryId> {
  const category = POST_CATEGORIES.find((item) => item.id === id);
  if (category === undefined) {
    throw new Error(`Unknown content category: ${id}`);
  }
  return category;
}
