import type { PageServerLoad } from "./$types";

import { getTimelineEntries } from "#lib/loaders/index.js";
import { m } from "#lib/paraglide/messages.js";
import { selectTimelineEntries } from "#lib/utils/content/timeline.js";
import { formatTitle } from "#lib/utils/title.js";

/** 杂记页签 SSG 数据：全量时间线条目、本页签条数与页面标题。 */
export const load: PageServerLoad = () => {
  const entries = getTimelineEntries();

  return {
    entries,
    count: selectTimelineEntries(entries, "notes").length,
    title: formatTitle(m["content.category.notes"]()),
  };
};
