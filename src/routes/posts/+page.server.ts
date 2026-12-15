import type { PageServerLoad } from "./$types";

import { getTimelineEntries } from "#lib/loaders/index.js";
import { m } from "#lib/paraglide/messages.js";
import { formatTitle } from "#lib/utils/title.js";

/** 内容中心“全部”页签 SSG 数据：全量时间线条目与页面标题。 */
export const load: PageServerLoad = () => ({
  entries: getTimelineEntries(),
  title: formatTitle(m["content.title"]()),
});
