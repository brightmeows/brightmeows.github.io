import type { PageServerLoad } from "./$types";

import { READING_BOOKS } from "#lib/constants/content.js";
import { getPostsByCategory } from "#lib/loaders/index.js";
import { toTimelineEntry } from "#lib/utils/content/timeline.js";
import { formatTitle } from "#lib/utils/title.js";

/** 书目录页 SSG 数据：compendium 子目录下的章节逐章一条，保持扫描器的 order 顺序。 */
export const load: PageServerLoad = () => {
  const posts = getPostsByCategory("reading").filter((post) => post.slug.startsWith("compendium/"));

  return {
    entries: posts.map(toTimelineEntry),
    title: formatTitle(READING_BOOKS.compendium),
  };
};
