import { describe, expect, it } from "vitest";

import {
  groupByDate,
  groupReadingBooks,
  selectTimelineEntries,
  sortByDateDescending,
  toTimelineEntries,
} from "./timeline";

import type { Post, TimelineEntry } from "#lib/types/post.js";
import { EPOCH_DATE } from "#lib/utils/infra/date.js";

function makePost(overrides: Partial<Post> & Pick<Post, "category" | "slug">): Post {
  return {
    category: overrides.category,
    slug: overrides.slug,
    title: overrides.title ?? overrides.slug,
    order: overrides.order,
    date: overrides.date,
    firstSentence: "",
    url: overrides.url ?? `/${overrides.category}/${overrides.slug}/`,
  };
}

function makeEntry(overrides: Partial<TimelineEntry> & Pick<TimelineEntry, "href">): TimelineEntry {
  return {
    date: overrides.date ?? "2026-01-01",
    title: overrides.title ?? overrides.href,
    href: overrides.href,
    category: overrides.category ?? "blog",
    note: overrides.note,
  };
}

const options = {
  bookTitles: { compendium: "Maths-CS-AI Compendium" },
  describeBook: (count: number) => `${count} 章`,
};

describe("toTimelineEntries", () => {
  it("reading 按书折叠成一条，日期取书内最新章节", () => {
    const entries = toTimelineEntries(
      [
        makePost({ category: "reading", slug: "compendium/01-vectors", date: "2026-11-05" }),
        makePost({ category: "reading", slug: "compendium/02-matrices", date: "2026-11-20" }),
        makePost({ category: "reading", slug: "other/00-intro", date: "2025-01-01" }),
      ],
      options
    );

    expect(entries).toEqual([
      expect.objectContaining({
        title: "Maths-CS-AI Compendium",
        date: "2026-11-20",
        href: "/reading/compendium/",
        category: "reading",
        note: "2 章",
      }),
      expect.objectContaining({ title: "other", href: "/reading/other/", note: "1 章" }),
    ]);
  });

  it("其余分类逐篇一条，缺日期回退到 EPOCH_DATE，顺序保持输入顺序", () => {
    const entries = toTimelineEntries(
      [
        makePost({ category: "notes", slug: "b", date: "2026-10-15" }),
        makePost({ category: "blog", slug: "a" }),
      ],
      options
    );

    expect(entries.map((entry) => entry.href)).toEqual(["/notes/b/", "/blog/a/"]);
    expect(entries[1]?.date).toBe(EPOCH_DATE);
  });

  it("书条目落在该书第一个章节的位置，同日先后对书与文章一视同仁", () => {
    const bookFirst = toTimelineEntries(
      [
        makePost({ category: "reading", slug: "compendium/01", date: "2026-11-05", order: 1 }),
        makePost({ category: "blog", slug: "a", date: "2026-11-05", order: 2 }),
        makePost({ category: "reading", slug: "compendium/02", date: "2026-11-05", order: 3 }),
      ],
      options
    );
    const postFirst = toTimelineEntries(
      [
        makePost({ category: "blog", slug: "a", date: "2026-11-05", order: 1 }),
        makePost({ category: "reading", slug: "compendium/01", date: "2026-11-05", order: 2 }),
      ],
      options
    );

    expect(selectTimelineEntries(bookFirst, "all").map((entry) => entry.href)).toEqual([
      "/reading/compendium/",
      "/blog/a/",
    ]);
    expect(selectTimelineEntries(postFirst, "all").map((entry) => entry.href)).toEqual([
      "/blog/a/",
      "/reading/compendium/",
    ]);
  });
});

describe("groupReadingBooks", () => {
  it("保持书首次出现的顺序，书名查不到时回退为书 id", () => {
    const books = groupReadingBooks(
      [
        makePost({ category: "reading", slug: "zeta/01", date: "2026-01-01" }),
        makePost({ category: "reading", slug: "compendium/01", date: "2026-02-01" }),
        makePost({ category: "reading", slug: "zeta/02", date: "2026-03-01" }),
      ],
      { compendium: "Compendium" }
    );

    expect(books).toEqual([
      { bookId: "zeta", title: "zeta", date: "2026-03-01", chapterCount: 2 },
      { bookId: "compendium", title: "Compendium", date: "2026-02-01", chapterCount: 1 },
    ]);
  });

  it("章节日期全部早于回退值时，取书内最新章节而不是回退值", () => {
    const books = groupReadingBooks(
      [
        makePost({ category: "reading", slug: "old/01", date: "1969-12-30" }),
        makePost({ category: "reading", slug: "old/02", date: "1969-12-31" }),
      ],
      {}
    );

    expect(books[0]?.date).toBe("1969-12-31");
  });

  it("章节全部缺日期时回退到 EPOCH_DATE", () => {
    const books = groupReadingBooks([makePost({ category: "reading", slug: "nodate/01" })], {});

    expect(books[0]?.date).toBe(EPOCH_DATE);
  });
});

describe("selectTimelineEntries", () => {
  const entries = [
    makeEntry({ href: "/blog/old/", date: "2025-12-25", category: "blog" }),
    makeEntry({ href: "/notes/new/", date: "2026-10-15", category: "notes" }),
    makeEntry({ href: "/notes/same-day-a/", date: "2026-10-15", category: "notes" }),
    makeEntry({ href: "/notes/same-day-b/", date: "2026-10-15", category: "notes" }),
  ];

  it("all 取全量并按日期降序，同日期保持输入顺序", () => {
    expect(selectTimelineEntries(entries, "all").map((entry) => entry.href)).toEqual([
      "/notes/new/",
      "/notes/same-day-a/",
      "/notes/same-day-b/",
      "/blog/old/",
    ]);
  });

  it("单分类页签只取该分类", () => {
    expect(selectTimelineEntries(entries, "blog").map((entry) => entry.href)).toEqual([
      "/blog/old/",
    ]);
    expect(selectTimelineEntries(entries, "reading")).toEqual([]);
  });
});

describe("sortByDateDescending", () => {
  it("不修改输入数组", () => {
    const entries = [
      makeEntry({ href: "/a/", date: "2026-01-01" }),
      makeEntry({ href: "/b/", date: "2026-02-01" }),
    ];

    sortByDateDescending(entries);

    expect(entries.map((entry) => entry.href)).toEqual(["/a/", "/b/"]);
  });
});

describe("groupByDate", () => {
  it("已按日期排序的输入切成连续段，同日相邻条目共享一组", () => {
    const days = groupByDate([
      makeEntry({ href: "/a/", date: "2026-10-15" }),
      makeEntry({ href: "/b/", date: "2026-10-15" }),
      makeEntry({ href: "/c/", date: "2026-09-01" }),
      makeEntry({ href: "/d/", date: "2026-09-01" }),
    ]);

    expect(days.map((day) => [day.date, day.entries.map((entry) => entry.href)])).toEqual([
      ["2026-10-15", ["/a/", "/b/"]],
      ["2026-09-01", ["/c/", "/d/"]],
    ]);
  });

  it("不跨条目归并：不相邻的同日条目各成一组，输入顺序不变（章目录保序）", () => {
    const days = groupByDate([
      makeEntry({ href: "/ch0/", date: "2026-11-05" }),
      makeEntry({ href: "/ch1/", date: "2026-11-12" }),
      makeEntry({ href: "/ch2/", date: "2026-11-05" }),
    ]);

    expect(days.map((day) => [day.date, day.entries.map((entry) => entry.href)])).toEqual([
      ["2026-11-05", ["/ch0/"]],
      ["2026-11-12", ["/ch1/"]],
      ["2026-11-05", ["/ch2/"]],
    ]);
  });
});
