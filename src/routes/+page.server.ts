import type { PageServerLoad } from "./$types";

import { getTimelineEntries } from "#lib/loaders/index.js";
import { m } from "#lib/paraglide/messages.js";

/** 首页 SSG 数据：内容中心的全量条目、区块标题与页面标题。 */
export const load: PageServerLoad = () => ({
  entries: getTimelineEntries(),
  sectionTitle: m["content.title"](),
  title: m["site.name"](),
});
