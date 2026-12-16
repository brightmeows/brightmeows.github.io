import type { ContentTab, Post, TimelineEntry } from "#lib/types/post.js";
/**
 * 时间线的纯变换：reading 按书折叠、文章到条目的映射、按页签过滤并按日期
 * 降序、按日分组。内容中心跨日期不认 order：置顶与章节序是分类内的概念，放进
 * 按日时间线会让日期倒挂；order 排序仍由 compareByOrderThenDate 服务章间导航，
 * 同日先后沿用输入顺序（扫描器把带 order 的排在前面）。
 */
import { EPOCH_DATE } from "#lib/utils/infra/date.js";
import { lookup } from "#lib/utils/infra/object.js";

/** 书条目映射前的中间形状，章数留给调用方生成文案。 */
export interface ReadingBook {
  bookId: string;
  title: string;
  /** 书内最新章节的日期 */
  date: string;
  chapterCount: number;
}

/** toTimelineEntries 的书侧输入：书名表与章数文案。 */
export interface TimelineEntryOptions {
  /** 书 id 到书名 */
  bookTitles: Readonly<Record<string, string>>;
  /** 书条目的副文本，由调用方按 locale 生成 */
  describeBook: (chapterCount: number) => string;
}

/** 一天内的条目，按呈现顺序排列。 */
export interface TimelineDay {
  date: string;
  entries: TimelineEntry[];
}

/**
 * 单篇文章映射为条目；缺日期回退到 EPOCH_DATE，与扫描器的回退一致。
 * @param post - 文章
 * @returns 时间线条目
 */
export function toTimelineEntry(post: Post): TimelineEntry {
  return {
    date: post.date ?? EPOCH_DATE,
    title: post.title,
    href: post.url,
    category: post.category,
  };
}

/** 书 id：章节 slug 的首段（`<book>/<chapter>`），单段 slug 以整段为书 id。 */
function bookIdOf(post: Post): string {
  return post.slug.split("/")[0] ?? post.slug;
}

/**
 * reading 分类按书折叠：书 id 取 slug 首段，日期取书内最新章节，保持首次出现顺序。
 * @param posts - reading 分类的文章
 * @param bookTitles - 书 id 到书名
 * @returns 每本书一条
 */
export function groupReadingBooks(
  posts: readonly Post[],
  bookTitles: Readonly<Record<string, string>>
): ReadingBook[] {
  const groups = new Map<string, Post[]>();
  for (const post of posts) {
    const bookId = bookIdOf(post);
    const chapters = groups.get(bookId) ?? [];
    chapters.push(post);
    groups.set(bookId, chapters);
  }

  return [...groups.entries()].map(([bookId, chapters]) => ({
    bookId,
    title: lookup(bookTitles, bookId) ?? bookId,
    date: latestChapterDate(chapters) ?? EPOCH_DATE,
    chapterCount: chapters.length,
  }));
}

/**
 * 全量时间线条目：reading 按书折叠成一条，其余分类逐篇一条。条目保持输入顺序，
 * 书条目落在该书第一个章节的位置，同日先后因此对书与文章一视同仁；排序交给
 * selectTimelineEntries。
 * @param posts - 全部文章
 * @param options - 书名表与章数文案
 * @returns 未排序的时间线条目
 */
export function toTimelineEntries(
  posts: readonly Post[],
  options: TimelineEntryOptions
): TimelineEntry[] {
  const reading = posts.filter((post) => post.category === "reading");
  const bookEntries = new Map<string, TimelineEntry>();
  for (const book of groupReadingBooks(reading, options.bookTitles)) {
    bookEntries.set(book.bookId, {
      date: book.date,
      title: book.title,
      href: `/reading/${book.bookId}/`,
      category: "reading",
      note: options.describeBook(book.chapterCount),
    });
  }

  const entries: TimelineEntry[] = [];
  for (const post of posts) {
    if (post.category !== "reading") {
      entries.push(toTimelineEntry(post));
      continue;
    }
    const bookId = bookIdOf(post);
    const book = bookEntries.get(bookId);
    if (book !== undefined) {
      entries.push(book);
      bookEntries.delete(bookId);
    }
  }

  return entries;
}

/**
 * 按日期降序的稳定排序，同日期保持输入顺序；回退到 EPOCH_DATE 的条目排最后。
 * @param entries - 时间线条目
 * @returns 排序后的新数组
 */
export function sortByDateDescending(entries: readonly TimelineEntry[]): TimelineEntry[] {
  return [...entries].sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
}

/**
 * 页签内容：“all”取全量，其余只取该分类；一律按日期降序，同日期保持输入顺序。
 * @param entries - 全量时间线条目
 * @param tab - 激活页签
 * @returns 该页签下按呈现顺序排好的条目
 */
export function selectTimelineEntries(
  entries: readonly TimelineEntry[],
  tab: ContentTab
): TimelineEntry[] {
  const selected = tab === "all" ? entries : entries.filter((entry) => entry.category === tab);
  return sortByDateDescending(selected);
}

/**
 * 按日期切成连续段：只在相邻条目日期变化处切组，不重排。内容中心的输入已按
 * 日期降序，同日条目必相邻，效果就是按日分组；章目录按章序传入，日期不单调时
 * 同一日期会出现多个组头，这是数据的真实反映，跨条目归并会把章序打乱。
 * @param entries - 已按呈现顺序排好的条目
 * @returns 每个连续日期段的条目
 */
export function groupByDate(entries: readonly TimelineEntry[]): TimelineDay[] {
  const days: TimelineDay[] = [];
  for (const entry of entries) {
    const last = days.at(-1);
    if (last !== undefined && last.date === entry.date) {
      last.entries.push(entry);
    } else {
      days.push({ date: entry.date, entries: [entry] });
    }
  }

  return days;
}

/**
 * 书内最新的章节日期。从实际章节取初值，不拿 EPOCH_DATE 当下界：
 * 章节日期全部早于回退值时，回退值不能冒充最新章节。缺日期的章节不参与比较。
 * @param chapters - 同一本书的章节
 * @returns 最新章节日期，全部缺日期时为 undefined
 */
function latestChapterDate(chapters: readonly Post[]): string | undefined {
  let latest: string | undefined;
  for (const chapter of chapters) {
    const date = chapter.date;
    if (date !== undefined && (latest === undefined || date > latest)) {
      latest = date;
    }
  }
  return latest;
}
