import type { PageServerLoad } from "./$types";

import { getPostsByCategory, getTimelineEntries } from "#lib/loaders/index.js";
import { m } from "#lib/paraglide/messages.js";
import { selectTimelineEntries } from "#lib/utils/content/timeline.js";
import { formatTitle } from "#lib/utils/title.js";

/** 阅读页签 SSG 数据：全量时间线条目、书与章的计数、页面标题。 */
export const load: PageServerLoad = () => {
  const entries = getTimelineEntries();

  return {
    entries,
    bookCount: selectTimelineEntries(entries, "reading").length,
    chapterCount: getPostsByCategory("reading").length,
    title: formatTitle(m["content.category.reading"]()),
  };
};
